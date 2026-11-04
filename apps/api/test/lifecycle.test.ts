import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Database} from '../src/db.js';
import {loadConfig} from '../src/config.js';
import {createApp} from '../src/app.js';
import {migrate} from '../src/migrate.js';
import {digest,encryptJson,randomToken} from '../src/crypto.js';
import {IdentityAdmin,runIdentityJobs,queueIdentityJob} from '../src/identity-admin.js';

test('real PostgreSQL lifecycle: scoped sessions, recipient consent, transfer, durable credential failure and disable',{skip:!process.env.TEST_DATABASE_URL},async()=>{
 if(process.env.TEST_MIGRATION_DATABASE_URL)await migrate(process.env.TEST_MIGRATION_DATABASE_URL);
 const mediaDir=await mkdtemp(join(tmpdir(),'avaz-lifecycle-'));
 const accounts=[randomUUID(),randomUUID(),randomUUID()];const keys=new Map(accounts.map(account=>[account,[{id:randomUUID(),type:'webauthn-passwordless',userLabel:'Synthetic first',createdDate:Date.now()},{id:randomUUID(),type:'webauthn-passwordless',userLabel:'Synthetic spare',createdDate:Date.now()}]]));
 let failSession=false,failAfterDelete=false,remoteDeletes=0,logouts=0,disabled=0;
 const provider=createServer((request,response)=>{response.setHeader('content-type','application/json');const url=new URL(request.url!,'http://local');
  if(url.pathname.endsWith('/token')){response.end(JSON.stringify({access_token:'synthetic-admin-token',expires_in:60}));return;}
  if(request.headers.authorization!=='Bearer synthetic-admin-token'){response.writeHead(401);response.end('{}');return;}
  if(url.pathname.includes('/sessions/')&&request.method==='DELETE'){response.writeHead(failSession?503:204);response.end();return;}
  const subject=url.pathname.match(/\/users\/([^/]+)/)?.[1];if(!subject||!keys.has(subject)){response.writeHead(404);response.end('{}');return;}
  if(url.pathname.endsWith('/credentials')&&request.method==='GET'){response.end(JSON.stringify(keys.get(subject)));return;}
  if(url.pathname.includes('/credentials/')&&request.method==='DELETE'){const id=url.pathname.split('/').at(-1);keys.set(subject,keys.get(subject)!.filter(key=>key.id!==id));remoteDeletes++;response.writeHead(failAfterDelete?503:204);response.end();return;}
  if(url.pathname.endsWith('/logout')){logouts++;response.writeHead(204);response.end();return;}
  if(request.method==='PUT'){disabled++;response.writeHead(204);response.end();return;}response.writeHead(404);response.end('{}');
 });await new Promise<void>(resolve=>provider.listen(0,'127.0.0.1',resolve));const address=provider.address();assert.ok(address&&typeof address==='object');
 const config=loadConfig({APP_ORIGIN:'http://localhost:8089',ALLOW_INSECURE_LOCAL:'true',DATABASE_URL:process.env.TEST_DATABASE_URL,OIDC_ISSUER:`http://127.0.0.1:${address.port}/realms/test`,OIDC_CLIENT_SECRET:'synthetic-client',SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64'),MEDIA_DIR:mediaDir,OIDC_ADMIN_CLIENT_ID:'synthetic-lifecycle',OIDC_ADMIN_CLIENT_SECRET:'synthetic-lifecycle-secret',KEYCLOAK_LIFECYCLE_POLICY_VERIFIED:'true'});
 const db=new Database(config.databaseUrl),app=await createApp(config,{db}),admin=new IdentityAdmin(config);const sessions=new Map<string,{token:string;csrf:string}>();const profiles:string[]=[];
 async function session(account:string){const token=randomToken(),csrf=randomToken();await db.query(`INSERT INTO sessions(token_hash,account_id,issuer,subject,oidc_sid,csrf_token,encrypted_tokens,auth_time,access_expires_at,expires_at) VALUES($1,$2,$3,$8,$4,$5,$6,$7,now()+interval '1 hour',now()+interval '1 hour')`,[digest(token),account,config.issuer,randomUUID(),csrf,encryptJson({access_token:'synthetic-user',token_type:'Bearer',expires_in:3600},config.encryptionKey!,digest(token)),Math.floor(Date.now()/1000),account]);sessions.set(account,{token,csrf});return{token,csrf};}
 const headers=(account:string)=>{const s=sessions.get(account)!;return{cookie:`avaz_local_session=${s.token}`,origin:config.appOrigin,'x-csrf-token':s.csrf};};
 const [a,b,c]=accounts as [string,string,string];
 const create=async(name:string)=>{const r=await app.inject({method:'POST',url:'/api/profiles',headers:headers(a),payload:{name}});assert.equal(r.statusCode,201);profiles.push(r.json().id);return r.json().id as string;};
 try{
  for(const account of accounts){await db.query('INSERT INTO app_accounts(id,issuer,subject,display_name) VALUES($1,$2,$4,$3)',[account,config.issuer,'Synthetic caregiver',account]);await session(account);}
  const me=(await app.inject({url:'/api/account',headers:headers(b)})).json();assert.match(me.sharingCode,/^AAC-[A-F0-9]{20}$/);
  const list=(await app.inject({url:'/api/account/sessions',headers:headers(a)})).json().sessions;assert.equal(list.length,1);assert.equal(list[0].current,true);assert.equal(list[0].token_hash,undefined);
  assert.equal((await app.inject({method:'DELETE',url:'/api/account/sessions/'+list[0].id,headers:headers(b)})).statusCode,404);
  assert.equal((await app.inject({method:'POST',url:'/api/account/sessions/revoke-others',headers:{cookie:headers(a).cookie}})).statusCode,403);
  const firstSession=sessions.get(a)!;await session(a);const revoked=await app.inject({method:'POST',url:'/api/account/sessions/revoke-others',headers:headers(a)});assert.equal(revoked.json().revoked,1);assert.equal((await db.query('SELECT 1 FROM sessions WHERE token_hash=$1',[digest(firstSession.token)])).rowCount,0);
  const profile=await create('Synthetic sharing');const inviteUrl=`/api/profiles/${profile}/invitations`;
  assert.equal((await app.inject({method:'POST',url:inviteUrl,headers:headers(b),payload:{recipientCode:me.sharingCode,role:'caregiver'}})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:inviteUrl,headers:headers(a),payload:{recipientCode:me.sharingCode,role:'owner'}})).statusCode,400);
  const invite=await app.inject({method:'POST',url:inviteUrl,headers:headers(a),payload:{recipientCode:me.sharingCode,role:'caregiver'}});assert.equal(invite.statusCode,201);const token=new URL(invite.json().invitationUrl).searchParams.get('invitation')!;
  assert.equal((await db.query('SELECT 1 FROM profile_invitations WHERE token_hash=$1',[token])).rowCount,0);
  assert.equal((await app.inject({method:'POST',url:'/api/account/invitations/accept',headers:headers(c),payload:{token}})).statusCode,404);
  const accepted=await Promise.all([1,2].map(()=>app.inject({method:'POST',url:'/api/account/invitations/accept',headers:headers(b),payload:{token}})));assert.deepEqual(accepted.map(r=>r.statusCode).sort(),[200,409]);
  assert.equal((await app.inject({method:'POST',url:inviteUrl,headers:headers(b),payload:{recipientCode:(await app.inject({url:'/api/account',headers:headers(c)})).json().sharingCode,role:'communicator'}})).statusCode,403);
  const profile2=await create('Synthetic expiry');const invite2=await app.inject({method:'POST',url:`/api/profiles/${profile2}/invitations`,headers:headers(a),payload:{recipientCode:me.sharingCode,role:'communicator'}});assert.equal(invite2.statusCode,201);await db.query('UPDATE profile_invitations SET expires_at=now()-interval \'1 second\' WHERE id=$1',[invite2.json().id]);
  assert.equal((await app.inject({method:'POST',url:`/api/account/invitations/${invite2.json().id}/accept`,headers:headers(b)})).statusCode,409);
  const offer=await app.inject({method:'POST',url:`/api/profiles/${profile}/ownership-transfer`,headers:headers(a),payload:{accountId:b}});assert.equal(offer.statusCode,201);
  assert.equal((await app.inject({method:'POST',url:`/api/account/transfers/${offer.json().id}/accept`,headers:headers(c)})).statusCode,404);
  await db.query('UPDATE sessions SET auth_time=auth_time-600 WHERE token_hash=$1',[digest(sessions.get(b)!.token)]);
  assert.equal((await app.inject({method:'POST',url:`/api/account/transfers/${offer.json().id}/accept`,headers:headers(b)})).statusCode,403);
  await db.query('UPDATE sessions SET auth_time=$2 WHERE token_hash=$1',[digest(sessions.get(b)!.token),Math.floor(Date.now()/1000)]);
  assert.equal((await app.inject({method:'POST',url:`/api/account/transfers/${offer.json().id}/accept`,headers:headers(b)})).statusCode,200);
  assert.equal((await db.query('SELECT owner_id FROM profiles WHERE id=$1',[profile])).rows[0].owner_id,b);assert.equal((await db.query('SELECT role FROM memberships WHERE profile_id=$1 AND account_id=$2',[profile,a])).rows[0].role,'caregiver');
  assert.equal((await app.inject({method:'POST',url:`/api/profiles/${profile}/ownership-transfer`,headers:headers(a),payload:{accountId:b}})).statusCode,403);
  assert.equal((await app.inject({method:'DELETE',url:'/api/account',headers:headers(b)})).statusCode,409);
  // Account serialization must not block actor FK inserts while revocation waits for a writer's session.
  const writerSession=sessions.get(a)!;await session(a);const writer=await db.pool!.connect();
  try{
    await writer.query('BEGIN');const pid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await writer.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE',[profile2]);
    await writer.query('SELECT token_hash FROM sessions WHERE token_hash=$1 FOR SHARE',[digest(writerSession.token)]);
    const pending=app.inject({method:'POST',url:'/api/account/sessions/revoke-others',headers:headers(a)}).then(r=>r);
    let waiting=false;for(let i=0;i<100;i++){waiting=!!(await db.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',[pid])).rowCount;if(waiting)break;await new Promise(r=>setTimeout(r,5));}
    assert.ok(waiting,'Revocation must wait for the writer session lock');
    await writer.query('INSERT INTO backups(id,profile_id,created_by,label,revision,snapshot) VALUES($1,$2,$3,$4,0,$5::jsonb)',[randomUUID(),profile2,a,'Synthetic concurrent backup','{}']);
    await writer.query('COMMIT');assert.equal((await pending).statusCode,200);
  }finally{await writer.query('ROLLBACK');writer.release();}
  // A destructive request must not survive revocation committed while awaiting its profile lock.
  const blockedProfile=await create('Synthetic revocation race');
  const blocker=await db.pool!.connect();
  try{
    await blocker.query('BEGIN');const pid=(await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    await blocker.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE',[blockedProfile]);
    const pending=app.inject({method:'DELETE',url:'/api/profiles/'+blockedProfile,headers:headers(a)}).then(r=>r);
    let waiting=false;for(let i=0;i<100;i++){waiting=!!(await db.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',[pid])).rowCount;if(waiting)break;await new Promise(r=>setTimeout(r,5));}
    assert.ok(waiting,'Delete must be blocked before revocation');
    await db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(sessions.get(a)!.token)]);
    await blocker.query('COMMIT');assert.equal((await pending).statusCode,401);
    assert.equal((await db.query('SELECT 1 FROM profiles WHERE id=$1',[blockedProfile])).rowCount,1);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
  await session(a);
  // A failed selective session job cannot strand the global login barrier after successful global logout.
  failSession=true;await db.transaction(tx=>queueIdentityJob(tx,{account_id:a,issuer:config.issuer!,subject:a},'session',randomUUID()));
  assert.equal((await app.inject({method:'POST',url:'/api/account/sessions/revoke-all',headers:headers(a)})).statusCode,200);
  await runIdentityJobs(db,admin);assert.equal((await db.query('SELECT identity_pending FROM app_accounts WHERE id=$1',[a])).rows[0].identity_pending,false);
  assert.ok((await db.query("SELECT 1 FROM identity_jobs WHERE account_id=$1 AND kind='session' AND completed_at IS NULL",[a])).rowCount);
  failSession=false;await db.query('UPDATE identity_jobs SET next_attempt_at=now() WHERE account_id=$1',[a]);await runIdentityJobs(db,admin);await session(a);
  const keyList=(await app.inject({url:'/api/account/passkeys',headers:headers(c)})).json();assert.equal(keyList.passkeys.length,2);assert.equal(keyList.canRemove,true);
  const add=await app.inject({method:'POST',url:'/api/account/passkeys/register',headers:headers(c)});assert.equal(add.statusCode,200);const action=await app.inject({url:add.json().url,headers:headers(c)});const location=new URL(action.headers.location!);assert.equal(location.searchParams.get('kc_action'),'webauthn-register-passwordless');assert.equal(location.searchParams.get('prompt'),'login');assert.equal(location.searchParams.get('max_age'),'0');
  failAfterDelete=true;const deletes=await Promise.all(keyList.passkeys.map((key:{id:string})=>app.inject({method:'DELETE',url:'/api/account/passkeys/'+key.id,headers:headers(c)})));assert.equal(deletes.filter(r=>r.statusCode===202).length,1);assert.equal(deletes.filter(r=>r.statusCode===401).length,1);assert.equal(remoteDeletes,0);assert.equal((await db.query('SELECT 1 FROM sessions WHERE account_id=$1',[c])).rowCount,0);
  await runIdentityJobs(db,admin);assert.equal(remoteDeletes,1);assert.equal(keys.get(c)!.length,1);assert.equal((await db.query('SELECT identity_pending FROM app_accounts WHERE id=$1',[c])).rows[0].identity_pending,true);
  failAfterDelete=false;await db.query('UPDATE identity_jobs SET next_attempt_at=now() WHERE account_id=$1',[c]);await runIdentityJobs(db,admin);assert.equal(remoteDeletes,1);assert.equal((await db.query('SELECT identity_pending FROM app_accounts WHERE id=$1',[c])).rows[0].identity_pending,false);assert.ok(logouts>=1);
  await session(c);assert.equal((await app.inject({method:'DELETE',url:'/api/account/passkeys/'+keys.get(c)![0]!.id,headers:headers(c)})).statusCode,409);
  const disable=await app.inject({method:'DELETE',url:'/api/account',headers:headers(c)});assert.equal(disable.statusCode,200);assert.equal(disable.json().identityProviderAccountDeleted,false);assert.equal((await app.inject({url:'/api/account',headers:headers(c)})).statusCode,401);await runIdentityJobs(db,admin);assert.equal(disabled,1);
 }finally{
  for(const profile of profiles)await db.query('DELETE FROM profiles WHERE id=$1',[profile]);await db.query('DELETE FROM identity_jobs WHERE account_id=ANY($1::uuid[])',[accounts]);await db.query('DELETE FROM app_accounts WHERE id=ANY($1::uuid[])',[accounts]);await app.close();await new Promise<void>(resolve=>provider.close(()=>resolve()));await rm(mediaDir,{recursive:true,force:true});
 }
});
