import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Database } from './db.js';
import { audit } from './db.js';
import type { Auth } from './auth.js';
import type { Config } from './config.js';
import { authorize } from './authorization.js';
import { ApiError } from './errors.js';
import { digest } from './crypto.js';

export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
function dimensions(width: number, height: number): void {
  if (width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 32_000_000)
    throw new ApiError(400,'image_dimensions_exceeded');
}
export function validateMedia(data: Buffer, claimedType: string): void {
  if (!data.length || data.length > MAX_MEDIA_BYTES) throw new ApiError(413,'media_too_large');
  let actual: string | undefined;
  if (data.length >= 33 && data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && data.toString('ascii',12,16)==='IHDR') {
    dimensions(data.readUInt32BE(16),data.readUInt32BE(20)); actual='image/png';
  } else if (data.length >= 14 && ['GIF87a','GIF89a'].includes(data.toString('ascii',0,6))) {
    dimensions(data.readUInt16LE(6),data.readUInt16LE(8)); actual='image/gif';
  } else if (data.length > 12 && data[0]===0xff && data[1]===0xd8 && data[2]===0xff) {
    let position=2;
    while (position+4<data.length) {
      if (data[position]!==0xff) break;
      while (data[position]===0xff) position++;
      const marker=data[position++]!;
      if (marker===0xd9 || marker===0xda) break;
      if (marker===0x01 || marker>=0xd0 && marker<=0xd7) continue;
      if (position+2>data.length) break;
      const length=data.readUInt16BE(position);
      if (length<2 || position+length>data.length) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && length>=8) {
        dimensions(data.readUInt16BE(position+5),data.readUInt16BE(position+3)); actual='image/jpeg'; break;
      }
      position+=length;
    }
  } else if (data.length>=30 && data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP' && data.readUInt32LE(4)+8===data.length) {
    const codec=data.toString('ascii',12,16);
    if (codec==='VP8X') dimensions(1+data.readUIntLE(24,3),1+data.readUIntLE(27,3));
    else if (codec==='VP8 ' && data[23]===0x9d && data[24]===0x01 && data[25]===0x2a)
      dimensions(data.readUInt16LE(26)&0x3fff,data.readUInt16LE(28)&0x3fff);
    else if (codec==='VP8L' && data[20]===0x2f) {
      const bits=data.readUInt32LE(21); dimensions(1+(bits&0x3fff),1+((bits>>>14)&0x3fff));
    } else throw new ApiError(400,'invalid_media_format');
    actual='image/webp';
  } else if (data.length>=44 && data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WAVE' && data.readUInt32LE(4)+8===data.length) {
    actual='audio/wav';
  } else if (data.length>=16 && (data.toString('ascii',0,3)==='ID3' || data[0]===0xff && (data[1]!&0xe0)===0xe0 && (data[1]!&0x06)!==0 && (data[2]!&0xf0)!==0xf0)) {
    actual='audio/mpeg';
  } else if (data.length>=32 && data.toString('ascii',0,4)==='OggS' && data[4]===0 && (data.subarray(0,512).includes(Buffer.from('OpusHead')) || data.subarray(0,512).includes(Buffer.from('vorbis')))) {
    actual='audio/ogg';
  } else if (data.length>=24 && data.toString('ascii',4,8)==='ftyp' && ['M4A ','M4B '].includes(data.toString('ascii',8,12))) {
    actual='audio/mp4';
  } else if (data.length>=32 && data.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])) && data.subarray(0,128).includes(Buffer.from('webm')) && data.subarray(0,4096).includes(Buffer.from('OpusHead'))) {
    actual='audio/webm';
  }
  if (!actual || actual!==claimedType) throw new ApiError(400,'invalid_media_format');
}
export function decodeBase64(value: string): Buffer {
  if (value.length > Math.ceil(MAX_MEDIA_BYTES/3)*4) throw new ApiError(413,'media_too_large');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new ApiError(400,'invalid_base64');
  const data=Buffer.from(value,'base64');
  if (data.toString('base64')!==value) throw new ApiError(400,'invalid_base64');
  return data;
}
export function registerMedia(app: FastifyInstance,db: Database,auth: Auth,config: Config): void {
  app.post('/api/media',{bodyLimit:12*1024*1024,config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async (request,reply) => {
    const s=await auth.actor(request,true);
    const {profileId}=z.object({profileId:z.string().uuid()}).parse(request.query);
    const body=z.object({mimeType:z.string().max(64),dataBase64:z.string().max(Math.ceil(MAX_MEDIA_BYTES/3)*4)}).strict().parse(request.body);
    const data=decodeBase64(body.dataBase64); validateMedia(data,body.mimeType);
    const mediaId=randomUUID(),storageKey=`${profileId}/${mediaId}`,destination=join(config.mediaDir,storageKey),temporary=`${destination}.partial`;
    try {
      await db.transaction(async tx => {
        await authorize(tx,s.account_id,profileId,'write',true);
        await auth.assertCurrent(tx,s);
        const usage=await tx.query('SELECT count(*)::int AS count,coalesce(sum(byte_size),0)::bigint AS bytes FROM media WHERE profile_id=$1',[profileId]);
        if (usage.rows[0].count>=10000 || Number(usage.rows[0].bytes)+data.length>1024*1024*1024) throw new ApiError(409,'media_quota_exceeded');
        await mkdir(join(config.mediaDir,profileId),{recursive:true,mode:0o700});
        await writeFile(temporary,data,{flag:'wx',mode:0o600}); await rename(temporary,destination);
        await tx.query('INSERT INTO media(id,profile_id,created_by,mime_type,byte_size,sha256,storage_key) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [mediaId,profileId,s.account_id,body.mimeType,data.length,digest(data),storageKey]);
        await audit(tx,s.account_id,profileId,'media.created',mediaId);
      });
    } catch (error) { await rm(temporary,{force:true}).catch(()=>{}); await rm(destination,{force:true}).catch(()=>{}); throw error; }
    return reply.code(201).send({id:mediaId,profileId,mimeType:body.mimeType,size:data.length,sha256:digest(data),url:`/api/media/${mediaId}`});
  });
  app.get('/api/media/:id',async (request,reply) => {
    const s=await auth.actor(request),{id}=z.object({id:z.string().uuid()}).parse(request.params);
    const result=await db.query('SELECT id,profile_id,mime_type,byte_size,storage_key FROM media WHERE id=$1',[id]);
    const media=result.rows[0]; if (!media) throw new ApiError(404,'media_not_found');
    await authorize(db,s.account_id,media.profile_id,'read');
    // Reconstruct from typed IDs, never an imported or client-supplied path.
    const path=join(config.mediaDir,String(media.profile_id),String(media.id));
    const info=await stat(path).catch(()=>undefined);
    if (!info?.isFile() || info.size!==media.byte_size) throw new ApiError(404,'media_unavailable');
    return reply.header('Content-Type',media.mime_type).header('Content-Length',media.byte_size)
      .header('Content-Disposition',`inline; filename="${id}"`).header('X-Content-Type-Options','nosniff')
      .header('Content-Security-Policy',"default-src 'none'; sandbox").send(createReadStream(path));
  });
  app.delete('/api/media/:id',async (request,reply) => {
    const s=await auth.actor(request,true),{id}=z.object({id:z.string().uuid()}).parse(request.params);
    const profileId=await db.transaction(async tx => {
      const result=await tx.query('SELECT profile_id FROM media WHERE id=$1',[id]);
      if (!result.rowCount) throw new ApiError(404,'media_not_found');
      const profile=result.rows[0].profile_id;
      await authorize(tx,s.account_id,profile,'write',true);
      await auth.assertCurrent(tx,s);
      // Conservative retention: immutable backups retain the entire profile media set.
      const retained=await tx.query('SELECT 1 FROM backups WHERE profile_id=$1 LIMIT 1',[profile]);
      const referenced=await tx.query('SELECT 1 FROM profile_snapshots WHERE profile_id=$1 AND position($2 in snapshot::text)>0',[profile,id]);
      if (retained.rowCount || referenced.rowCount) throw new ApiError(409,'media_in_use');
      await tx.query('DELETE FROM media WHERE id=$1',[id]); await audit(tx,s.account_id,profile,'media.deleted',id); return profile;
    });
    await rm(join(config.mediaDir,profileId,id),{force:true}).catch(()=>{});
    return reply.code(204).send();
  });
}
