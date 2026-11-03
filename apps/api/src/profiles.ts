import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type Auth, type Session } from './auth.js';
import { type Config } from './config.js';
import { type Database, audit } from './db.js';
import { authorize, roleSchema } from './authorization.js';
import { ApiError } from './errors.js';
import { canonicalJson, digest } from './crypto.js';

const id = z.string().uuid();
const profileParams = z.object({ id });
const snapshotSchema = z.record(z.string(), z.unknown());
export function validateSnapshot(snapshot: Record<string, unknown>, maxBytes: number): string {
  const queue: Array<[unknown,number]> = [[snapshot,0]];
  while (queue.length) {
    const [value,depth] = queue.pop()!;
    if (depth > 64) throw new ApiError(400,'snapshot_too_deep');
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (['__proto__','constructor','prototype'].includes(key)) throw new ApiError(400,'unsafe_snapshot_key');
        if (child !== null && typeof child === 'object') queue.push([child,depth+1]);
      }
    }
  }
  const canonical = canonicalJson(snapshot);
  if (Buffer.byteLength(canonical) > maxBytes) throw new ApiError(413,'snapshot_too_large');
  return canonical;
}

export function registerProfiles(app: FastifyInstance, db: Database, auth: Auth, config: Config): void {
  // Reject unauthenticated/unauthorized writes before parsing a potentially large body.
  // One large JSON transfer per process bounds resident memory; small AAC/account requests remain independent.
  const heavyActors = new WeakMap<FastifyRequest,Session>();
  const heavyActive = new WeakSet<FastifyRequest>();
  let heavyCount = 0;
  const releaseHeavy = (request: FastifyRequest) => { if (heavyActive.delete(request)) heavyCount--; };
  const heavyOptions = (write: boolean, owner = false) => ({
    config: {rateLimit:{max:12,timeWindow:'1 minute'}},
    onRequest: async (request: FastifyRequest) => {
      const actor = await auth.actor(request,write);
      const {id:profileId}=profileParams.parse(request.params);
      await authorize(db,actor.account_id,profileId,owner?'manage':write?'write':'read');
      if (heavyCount>=1) throw new ApiError(429,'snapshot_busy');
      heavyCount++;heavyActive.add(request);heavyActors.set(request,actor);
    },
    onResponse: async (request: FastifyRequest) => {releaseHeavy(request);},
    onRequestAbort: async (request: FastifyRequest) => {releaseHeavy(request);},
    onTimeout: async (request: FastifyRequest) => {releaseHeavy(request);},
  });
  app.get('/api/profiles',async request => {
    const s = await auth.actor(request);
    const rows = await db.query(`SELECT p.id,p.name,p.owner_id AS "ownerId",p.created_at AS "createdAt",m.role,
      ps.revision FROM profiles p JOIN memberships m ON m.profile_id=p.id
      JOIN profile_snapshots ps ON ps.profile_id=p.id WHERE m.account_id=$1 ORDER BY p.created_at,p.id LIMIT 200`,[s.account_id]);
    return { profiles:rows.rows };
  });
  app.post('/api/profiles',async (request,reply) => {
    const s = await auth.actor(request,true);
    const body = z.object({name:z.string().trim().min(1).max(120)}).strict().parse(request.body);
    const profileId = randomUUID();
    await db.transaction(async tx => {
      const account = await tx.query('SELECT id FROM app_accounts WHERE id=$1 AND disabled_at IS NULL FOR UPDATE',[s.account_id]);
      if (!account.rowCount) throw new ApiError(403,'account_unavailable');
      const count = await tx.query('SELECT count(*)::int AS count FROM profiles WHERE owner_id=$1',[s.account_id]);
      if (count.rows[0].count >= 100) throw new ApiError(409,'profile_limit_reached');
      await tx.query('INSERT INTO profiles(id,owner_id,name) VALUES($1,$2,$3)',[profileId,s.account_id,body.name]);
      await tx.query('INSERT INTO memberships(profile_id,account_id,role) VALUES($1,$2,\'owner\')',[profileId,s.account_id]);
      await tx.query('INSERT INTO profile_snapshots(profile_id) VALUES($1)',[profileId]);
      await audit(tx,s.account_id,profileId,'profile.created',profileId);
    });
    return reply.code(201).send({id:profileId,name:body.name,role:'owner',revision:0});
  });
  app.get('/api/profiles/:id',async request => {
    const s = await auth.actor(request), {id:profileId} = profileParams.parse(request.params);
    await authorize(db,s.account_id,profileId,'read');
    const result = await db.query('SELECT id,name,owner_id AS "ownerId",created_at AS "createdAt",updated_at AS "updatedAt" FROM profiles WHERE id=$1',[profileId]);
    return result.rows[0];
  });
  app.patch('/api/profiles/:id',async request => {
    const s = await auth.actor(request,true), {id:profileId} = profileParams.parse(request.params);
    const body = z.object({name:z.string().trim().min(1).max(120)}).strict().parse(request.body);
    await db.transaction(async tx => { await authorize(tx,s.account_id,profileId,'manage',true);
      await tx.query('UPDATE profiles SET name=$2,updated_at=now() WHERE id=$1',[profileId,body.name]);
      await audit(tx,s.account_id,profileId,'profile.updated',profileId); });
    return {id:profileId,name:body.name};
  });
  app.delete('/api/profiles/:id',async (request,reply) => {
    const s = await auth.actor(request,true,true), {id:profileId} = profileParams.parse(request.params);
    await db.transaction(async tx => { await authorize(tx,s.account_id,profileId,'manage',true);
      await tx.query('DELETE FROM profiles WHERE id=$1',[profileId]); await audit(tx,s.account_id,profileId,'profile.deleted',profileId); });
    // After authorization metadata is removed, residual files are inaccessible even if filesystem cleanup fails.
    await rm(join(config.mediaDir,profileId),{recursive:true,force:true}).catch(() => {});
    return reply.code(204).send();
  });
  app.get('/api/profiles/:id/snapshot',heavyOptions(false),async request => {
    const s = heavyActors.get(request)!, {id:profileId} = profileParams.parse(request.params);
    const grant = await authorize(db,s.account_id,profileId,'read');
    const result = await db.query('SELECT revision,snapshot,updated_at AS "updatedAt" FROM profile_snapshots WHERE profile_id=$1',[profileId]);
    if (grant.role==='communicator') {
      const snapshot=result.rows[0]?.snapshot;
      if (snapshot && typeof snapshot==='object' && !Array.isArray(snapshot)) {
        delete snapshot.history;
        if (snapshot.raw?.tables && typeof snapshot.raw.tables==='object' && !Array.isArray(snapshot.raw.tables))
          for (const name of Object.keys(snapshot.raw.tables)) if (/HISTORY/i.test(name)) delete snapshot.raw.tables[name];
      }
    }
    return result.rows[0];
  });
  app.put('/api/profiles/:id/snapshot',{...heavyOptions(true),bodyLimit:config.snapshotMaxBytes+1024*1024},async request => {
    const s = heavyActors.get(request)!, {id:profileId} = profileParams.parse(request.params);
    const body = z.object({baseRevision:z.number().int().min(0).max(2147483646),mutationId:id,snapshot:snapshotSchema}).strict().parse(request.body);
    const canonical = validateSnapshot(body.snapshot,config.snapshotMaxBytes);
    const hash = digest(`${body.baseRevision}:${canonical}`);
    return db.transaction(async tx => {
      await authorize(tx,s.account_id,profileId,'write',true);
      const old = await tx.query('SELECT actor_id,payload_hash,revision FROM mutations WHERE profile_id=$1 AND mutation_id=$2',[profileId,body.mutationId]);
      if (old.rowCount) {
        if (old.rows[0].actor_id !== s.account_id || old.rows[0].payload_hash !== hash) throw new ApiError(409,'mutation_id_reused');
        return {revision:old.rows[0].revision,mutationId:body.mutationId,replayed:true};
      }
      const current = await tx.query('SELECT revision FROM profile_snapshots WHERE profile_id=$1 FOR UPDATE',[profileId]);
      if (current.rows[0].revision !== body.baseRevision) throw new ApiError(409,'revision_conflict',{revision:current.rows[0].revision});
      const settings = body.snapshot.settings;
      const manifest = settings && typeof settings === 'object' && !Array.isArray(settings)
        ? (settings as Record<string,unknown>).web_cloud_media : undefined;
      if (manifest !== undefined) {
        const mapping = z.record(z.string(),z.object({serverId:id,sha256:z.string().regex(/^[a-f0-9]{64}$/),
          mime:z.string().max(64),size:z.number().int().positive().max(8*1024*1024)}).strict()).parse(manifest);
        const entries = Object.values(mapping);
        if (entries.length>10000) throw new ApiError(400,'media_manifest_too_large');
        const rows = await tx.query('SELECT id,sha256,mime_type,byte_size FROM media WHERE profile_id=$1 AND id=ANY($2::uuid[])',
          [profileId,entries.map(item=>item.serverId)]);
        const known = new Map(rows.rows.map(row=>[row.id,row]));
        for (const item of entries) {
          const stored=known.get(item.serverId);
          if (!stored || stored.sha256!==item.sha256 || stored.mime_type!==item.mime || stored.byte_size!==item.size)
            throw new ApiError(400,'media_manifest_invalid');
        }
      }
      const revision = body.baseRevision+1;
      await tx.query('UPDATE profile_snapshots SET revision=$2,snapshot=$3::jsonb,updated_at=now() WHERE profile_id=$1',[profileId,revision,canonical]);
      await tx.query('INSERT INTO mutations(profile_id,mutation_id,actor_id,payload_hash,revision) VALUES($1,$2,$3,$4,$5)',[profileId,body.mutationId,s.account_id,hash,revision]);
      await audit(tx,s.account_id,profileId,'snapshot.updated',profileId);
      return {revision,mutationId:body.mutationId,replayed:false};
    });
  });
  app.get('/api/profiles/:id/members',async request => {
    const s = await auth.actor(request), {id:profileId} = profileParams.parse(request.params);
    await authorize(db,s.account_id,profileId,'manage');
    const result = await db.query(`SELECT m.account_id AS "accountId",m.role,a.display_name AS "displayName"
      FROM memberships m JOIN app_accounts a ON a.id=m.account_id WHERE m.profile_id=$1 ORDER BY m.created_at`,[profileId]);
    return {members:result.rows};
  });
  app.post('/api/profiles/:id/members',async request => {
    const s = await auth.actor(request,true,true), {id:profileId} = profileParams.parse(request.params);
    const body = z.object({accountId:id,role:roleSchema}).strict().parse(request.body);
    await db.transaction(async tx => {
      const profile = await authorize(tx,s.account_id,profileId,'manage',true);
      if (body.accountId === profile.owner_id && body.role !== 'owner') throw new ApiError(409,'primary_owner_required');
      const account = await tx.query('SELECT id FROM app_accounts WHERE id=$1 AND disabled_at IS NULL',[body.accountId]);
      if (!account.rowCount) throw new ApiError(400,'member_account_unavailable');
      await tx.query(`INSERT INTO memberships(profile_id,account_id,role) VALUES($1,$2,$3)
        ON CONFLICT(profile_id,account_id) DO UPDATE SET role=EXCLUDED.role`,[profileId,body.accountId,body.role]);
      await audit(tx,s.account_id,profileId,'membership.changed',body.accountId);
    });
    return {accountId:body.accountId,role:body.role};
  });
  app.delete('/api/profiles/:id/members/:accountId',async (request,reply) => {
    const s = await auth.actor(request,true,true), {id:profileId,accountId} = z.object({id,accountId:id}).parse(request.params);
    await db.transaction(async tx => {
      const profile = await authorize(tx,s.account_id,profileId,'manage',true);
      if (accountId === profile.owner_id) throw new ApiError(409,'primary_owner_required');
      await tx.query('DELETE FROM memberships WHERE profile_id=$1 AND account_id=$2',[profileId,accountId]);
      await audit(tx,s.account_id,profileId,'membership.removed',accountId);
    });
    return reply.code(204).send();
  });
  app.get('/api/profiles/:id/backups',async request => {
    const s = await auth.actor(request), {id:profileId} = profileParams.parse(request.params);
    await authorize(db,s.account_id,profileId,'manage');
    return {backups:(await db.query('SELECT id,label,revision,created_at AS "createdAt" FROM backups WHERE profile_id=$1 ORDER BY created_at DESC LIMIT 100',[profileId])).rows};
  });
  app.post('/api/profiles/:id/backups',async (request,reply) => {
    const s = await auth.actor(request,true), {id:profileId} = profileParams.parse(request.params);
    const body = z.object({label:z.string().trim().min(1).max(120)}).strict().parse(request.body);
    const backupId = randomUUID();
    const backup = await db.transaction(async tx => {
      await authorize(tx,s.account_id,profileId,'manage',true);
      const count = await tx.query('SELECT count(*)::int AS count FROM backups WHERE profile_id=$1',[profileId]);
      if (count.rows[0].count >= 100) throw new ApiError(409,'backup_limit_reached');
      const result = await tx.query(`INSERT INTO backups(id,profile_id,created_by,label,revision,snapshot)
        SELECT $1,profile_id,$3,$4,revision,snapshot FROM profile_snapshots WHERE profile_id=$2 RETURNING id,label,revision,created_at AS "createdAt"`,
        [backupId,profileId,s.account_id,body.label]);
      await audit(tx,s.account_id,profileId,'backup.created',backupId);
      return result.rows[0];
    });
    return reply.code(201).send(backup);
  });
  app.get('/api/profiles/:id/backups/:backupId',heavyOptions(false,true),async request => {
    const s = heavyActors.get(request)!, {id:profileId,backupId} = z.object({id,backupId:id}).parse(request.params);
    await authorize(db,s.account_id,profileId,'manage');
    const result = await db.query('SELECT id,label,revision,snapshot,created_at AS "createdAt" FROM backups WHERE id=$1 AND profile_id=$2',[backupId,profileId]);
    if (!result.rowCount) throw new ApiError(404,'backup_not_found');
    await audit(db,s.account_id,profileId,'backup.downloaded',backupId);
    return result.rows[0];
  });
  app.delete('/api/profiles/:id/backups/:backupId',async (request,reply) => {
    const s = await auth.actor(request,true), {id:profileId,backupId} = z.object({id,backupId:id}).parse(request.params);
    await db.transaction(async tx => { await authorize(tx,s.account_id,profileId,'manage',true);
      const deleted = await tx.query('DELETE FROM backups WHERE id=$1 AND profile_id=$2 RETURNING id',[backupId,profileId]);
      if (!deleted.rowCount) throw new ApiError(404,'backup_not_found');
      await audit(tx,s.account_id,profileId,'backup.deleted',backupId); });
    return reply.code(204).send();
  });
  app.get('/api/audit',async request => {
    const s = await auth.actor(request), {profileId} = z.object({profileId:id}).parse(request.query);
    await authorize(db,s.account_id,profileId,'audit');
    return {events:(await db.query(`SELECT id,actor_id AS "actorId",action,resource_id AS "resourceId",created_at AS "createdAt"
      FROM audit_events WHERE profile_id=$1 ORDER BY created_at DESC LIMIT 200`,[profileId])).rows};
  });
  app.get('/api/account',async request => {
    const s = await auth.actor(request);
    return {id:s.account_id,displayName:s.display_name};
  });
  app.delete('/api/account',async request => {
    const s = await auth.actor(request,true,true);
    await db.transaction(async tx => {
      await tx.query('SELECT id FROM app_accounts WHERE id=$1 FOR UPDATE',[s.account_id]);
      const owned = await tx.query('SELECT id FROM profiles WHERE owner_id=$1 LIMIT 1',[s.account_id]);
      if (owned.rowCount) throw new ApiError(409,'owned_profiles_require_resolution');
      await tx.query('UPDATE app_accounts SET disabled_at=now(),display_name=\'Deleted account\' WHERE id=$1',[s.account_id]);
      await tx.query('DELETE FROM memberships WHERE account_id=$1',[s.account_id]);
      await tx.query('DELETE FROM sessions WHERE account_id=$1',[s.account_id]);
      await audit(tx,s.account_id,null,'account.disabled');
    });
    return {deleted:true,identityProviderAccountDeleted:false};
  });
}
