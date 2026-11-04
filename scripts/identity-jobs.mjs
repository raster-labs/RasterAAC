import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const [mode='status',id,flag,...extra]=process.argv.slice(2);
if(!['status','retry'].includes(mode)||extra.length||mode==='status'&&(id||flag)||mode==='retry'&&(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id??'')||flag&&flag!=='--apply'))throw new Error('Use status, or retry <job UUID> [--apply]. Retry defaults to a dry run.');
function docker(args,input){const result=spawnSync('docker',args,{cwd:root,input,encoding:'utf8',shell:false,timeout:30000,maxBuffer:128*1024});if(result.error||result.status!==0)throw new Error('Local identity-job operation failed; values and server output withheld. No automatic retry was attempted.');return result.stdout;}
try{
  const context=JSON.parse(docker(['context','inspect']))[0];
  if(!context?.Endpoints?.docker?.Host?.startsWith('unix://')||process.env.DOCKER_HOST&&!process.env.DOCKER_HOST.startsWith('unix://'))throw new Error('Only a local Unix Docker endpoint is supported.');
  const container=JSON.parse(docker(['inspect','avaz-react-api-1']))[0],labels=container?.Config?.Labels;
  if(labels?.['com.docker.compose.project']!=='avaz-react'||labels?.['com.docker.compose.service']!=='api'||path.resolve(labels?.['com.docker.compose.project.working_dir']??'')!==root||!container?.State?.Running)throw new Error('The running local API container does not belong to this workspace.');
  // Arguments travel as JSON on stdin; neither SQL nor the shell interpolate them.
  const program=String.raw`
import fs from 'node:fs';import {randomUUID} from 'node:crypto';import pg from 'pg';
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const filename=process.env.DATABASE_URL_FILE;
if(filename!=='/run/secrets/app_database_url')throw new Error('Unexpected secret boundary');
const url=new URL(fs.readFileSync(filename,'utf8').trim());
if(url.hostname!=='postgres'||url.pathname!=='/avaz'||url.username!=='avaz_app'||url.port&&url.port!=='5432')throw new Error('Unexpected database boundary');
const client=new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
try{
 await client.connect();
 if(input.mode==='status'){
   const counts=(await client.query("SELECT kind,count(*)::int AS pending,count(*) FILTER(WHERE failed)::int AS failed FROM identity_jobs WHERE completed_at IS NULL GROUP BY kind ORDER BY kind")).rows;
   const jobs=(await client.query('SELECT id,kind,attempts,failed,created_at AS "createdAt",next_attempt_at AS "nextAttemptAt" FROM identity_jobs WHERE completed_at IS NULL ORDER BY created_at LIMIT 100')).rows;
   console.log(JSON.stringify({mode:'status',counts,jobs,limit:100,identityDetailsOmitted:true}));
 }else{
   await client.query('BEGIN');
   const row=(await client.query('SELECT id,kind,attempts,failed,completed_at FROM identity_jobs WHERE id=$1 FOR UPDATE NOWAIT',[input.id])).rows[0];
   if(!row||row.completed_at||!row.failed){await client.query('ROLLBACK');console.log(JSON.stringify({retryEligible:false,reason:'Only unfinished failed jobs can be retried.',changed:false}));}
   else if(!input.apply){await client.query('ROLLBACK');console.log(JSON.stringify({mode:'dry-run',id:row.id,kind:row.kind,previousAttempts:row.attempts,retryEligible:true,changed:false}));}
   else{
     const eventId=randomUUID();
     await client.query('UPDATE identity_jobs SET failed=false,attempts=0,next_attempt_at=now() WHERE id=$1',[row.id]);
     await client.query("INSERT INTO audit_events(id,actor_id,profile_id,action,resource_id) VALUES($1,NULL,NULL,'identity.operation_retry_requested',$2)",[eventId,row.id]);
     await client.query('COMMIT');
     console.log(JSON.stringify({mode:'retry-requested',id:row.id,kind:row.kind,previousAttempts:row.attempts,eventId,changed:true,identityBarrierCleared:false}));
   }
 }
}catch(error){await client.query('ROLLBACK').catch(()=>{});console.log(JSON.stringify({changed:'unknown',error:error?.code==='55P03'?'Job is currently locked. Inspect status before a later attempt.':'Operation failed. Inspect job and audit state before retrying.'}));process.exitCode=1;}finally{await client.end().catch(()=>{});}
`;
  process.stdout.write(docker(['exec','-i','--workdir','/app','avaz-react-api-1','node','--input-type=module','-e',program],JSON.stringify({mode,id,apply:flag==='--apply'})));
}catch(error){console.error(error instanceof Error?error.message:'Identity-job operation failed');process.exitCode=1;}
