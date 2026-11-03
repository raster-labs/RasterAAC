import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { type Config, identityConfigured } from './config.js';
import { Database } from './db.js';
import { Oidc } from './oidc.js';
import { Auth } from './auth.js';
import { ApiError } from './errors.js';
import { registerProfiles } from './profiles.js';
import { registerMedia, MAX_MEDIA_BYTES } from './media.js';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';

export async function createApp(config: Config, options: { logger?: boolean; db?: Database } = {}) {
  const db=options.db??new Database(config.databaseUrl);
  const app=Fastify({ logger:options.logger??false,disableRequestLogging:true,trustProxy:false,
    bodyLimit:1024*1024,requestTimeout:30000,connectionTimeout:10000,maxParamLength:128 });
  await app.register(cookie);
  await app.register(helmet,{contentSecurityPolicy:{directives:{defaultSrc:["'none'"],frameAncestors:["'none'"]}}});
  await app.register(rateLimit,{max:240,timeWindow:'1 minute',skipOnError:false});
  app.addHook('onRequest',async (_request,reply)=>{reply.header('Cache-Control','no-store');});
  app.setErrorHandler((error,request,reply)=>{
    const e=error as Error & {statusCode?:number;code?:string};
    let status=500,code='internal_error',details:Record<string,unknown>|undefined;
    if (error instanceof ApiError) {status=error.status;code=error.code;details=error.details;}
    else if (error instanceof ZodError || e.code==='FST_ERR_CTP_INVALID_JSON_BODY' || e.code==='FST_ERR_CTP_EMPTY_JSON_BODY') {status=400;code='invalid_request';}
    else if (e.statusCode && [400,404,413,415,429].includes(e.statusCode)) {status=e.statusCode;code=status===413?'request_too_large':status===429?'rate_limited':'invalid_request';}
    else if (e.code && /^(08|28|3D|42P01|ECONN|ENOTFOUND)/.test(e.code)) {status=503;code='database_unavailable';}
    // Do not serialize raw exceptions, SQL, request bodies, URL queries or headers.
    request.log.warn({route:request.routeOptions.url,status,errorCode:code},'request rejected');
    void reply.code(status).send({error:{code},...details});
  });
  app.get('/api/health/live',async()=>({status:'ok'}));
  app.get('/api/health/ready',async(_request,reply)=>{
    let database=false;
    try {
      const result=await db.query("SELECT to_regclass('public.sessions') IS NOT NULL AND to_regclass('public.profile_snapshots') IS NOT NULL AS ready");
      if (!result.rows[0]?.ready) throw new Error('Not migrated');
      database=true;
      await access(config.mediaDir,constants.R_OK|constants.W_OK|constants.X_OK);
      return {status:'ready',database:true,mediaWritable:true,identityConfigured:identityConfigured(config)};
    } catch {return reply.code(503).send({status:'unavailable',database,mediaWritable:false,identityConfigured:identityConfigured(config)});}
  });
  app.get('/api/capabilities',async()=>({apiVersion:1,localCommunicationIndependent:true,
    identity:{configured:identityConfigured(config),provider:'keycloak',passkeyDeviceQualified:false},
    profiles:identityConfigured(config),snapshots:identityConfigured(config),backups:identityConfigured(config),media:identityConfigured(config),
    limits:{snapshotMaxBytes:config.snapshotMaxBytes,mediaMaxBytes:MAX_MEDIA_BYTES},
    payments:false,remoteSpeech:false,remoteSymbolSearch:false,pushNotifications:false}));
  const oidc=new Oidc(config),auth=new Auth(db,config,oidc);
  auth.register(app); registerProfiles(app,db,auth,config); registerMedia(app,db,auth,config);
  app.addHook('onClose',async()=>{await db.close();});
  return app;
}
