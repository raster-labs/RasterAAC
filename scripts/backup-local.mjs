import fs from 'node:fs';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {createCipheriv,createDecipheriv,createHash,createHmac,hkdfSync,randomBytes,timingSafeEqual} from 'node:crypto';
import {Transform,Writable} from 'node:stream';
import {pipeline,finished} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const local=path.join(root,'.local'), backups=path.join(local,'backups'), keyPath=path.join(local,'backup-key');
const PG='avaz-react-postgres-1', API='avaz-react-api-1';
const NODE='node:26.13.0-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9';
const MAGIC=Buffer.from('AVAZBK01'), MAX=2*1024**3, TOTAL_MAX=4*1024**3;
const mode=process.argv[2], children=new Set();
let interrupted=false,cleaning=false,lockOwned=false,finalReport;
const lockPath=path.join(local,'backup.lock');
if(!['create','drill'].includes(mode))throw new Error('Use create or drill <private-backup-directory>');
function directory(p){if(fs.existsSync(p)&&(!fs.lstatSync(p).isDirectory()||fs.lstatSync(p).isSymbolicLink()))throw new Error('Unsafe directory');fs.mkdirSync(p,{recursive:true,mode:0o700});fs.chmodSync(p,0o700);}
directory(local);directory(backups);
function command(args,input){if(interrupted&&!cleaning)throw new Error('Operation interrupted');try{return execFileSync('docker',args,{cwd:root,input,encoding:'utf8',maxBuffer:8*1024*1024,stdio:['pipe','pipe','pipe'],timeout:60000});}catch{throw new Error('Docker operation failed; values and server output withheld');}}
function guard(){
 const context=JSON.parse(command(['context','inspect']))[0];
 if(!context?.Endpoints?.docker?.Host?.startsWith('unix://')||(process.env.DOCKER_HOST&&!process.env.DOCKER_HOST.startsWith('unix://')))throw new Error('Backup is restricted to a local Unix Docker endpoint');
 for(const name of [PG,API]){
  const c=JSON.parse(command(['inspect',name]))[0];
  if(c.Config.Labels['com.docker.compose.project']!=='avaz-react'||path.resolve(c.Config.Labels['com.docker.compose.project.working_dir'])!==root)throw new Error('Container ownership mismatch');
 }
 const volume=JSON.parse(command(['volume','inspect','avaz-react_media']))[0];
 if(volume.Labels?.['com.docker.compose.project']!=='avaz-react')throw new Error('Media volume ownership mismatch');
}
function loadKey(create){
 if(!fs.existsSync(keyPath)){if(!create)throw new Error('Independent backup key is missing');fs.writeFileSync(keyPath,randomBytes(32).toString('base64')+'\n',{flag:'wx',mode:0o600});}
 const s=fs.lstatSync(keyPath);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>128||(s.mode&0o777)!==0o600)throw new Error('Backup key must be a private regular0600 file');
 const encoded=fs.readFileSync(keyPath,'utf8').trim(),key=Buffer.from(encoded,'base64');
 if(key.length!==32||key.toString('base64')!==encoded)throw new Error('Invalid backup key');
 const session=path.join(local,'dev-secrets/session_encryption_key');
 if(fs.existsSync(session)&&fs.readFileSync(session,'utf8').trim()===encoded)throw new Error('Backup and session keys must be independent');
 return key;
}
function start(args){
 if(interrupted)throw new Error('Operation interrupted');
 const child=spawn('docker',args,{cwd:root,stdio:['pipe','pipe','pipe'],shell:false});children.add(child);let stderr='';
 // A terminated Docker process can close stdin before the snapshot COMMIT.
 // Its exit promise/pipeline reports failure; avoid an uncaught EPIPE skipping cleanup.
 child.stdin.on('error',()=>{});
 const deadline=setTimeout(()=>child.kill('SIGTERM'),10*60*1000);deadline.unref();
 child.stderr.on('data',chunk=>{stderr+=chunk;if(stderr.length>65536){child.kill('SIGTERM');stderr='';}});
 const done=new Promise((resolve,reject)=>{child.on('error',()=>reject(new Error('Child process failed')));child.on('close',code=>{clearTimeout(deadline);children.delete(child);code===0?resolve(stderr):reject(new Error('Child process failed (exit '+code+'); output withheld'));});});
 done.catch(()=>{});return {child,done};
}
const psql=(db,args=[])=>['exec','-i',PG,'psql','-U','postgres','-d',db,'-X','-A','-t','-q','-v','ON_ERROR_STOP=1',...args];
const catalogSQL=[
"SELECT jsonb_build_object('kind','schema','columns',(SELECT jsonb_agg(jsonb_build_object('table',c.relname,'column',a.attname,'position',a.attnum,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY c.relname,a.attnum) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind IN ('r','p')),'constraints',(SELECT jsonb_agg(jsonb_build_object('table',c.relname,'name',con.conname,'definition',pg_get_constraintdef(con.oid)) ORDER BY c.relname,con.conname) FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'),'indexes',(SELECT jsonb_agg(indexdef ORDER BY tablename,indexname) FROM pg_indexes WHERE schemaname='public'));",
"SELECT format('SELECT jsonb_build_object(''kind'',''count'',''table'',%L,''rows'',count(*)) FROM %I.%I',tablename,schemaname,tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
"\\gexec",
"SELECT '{\"kind\":\"ready\"}';",
].join('\n')+'\n';
async function snapshot(db){
 const process=start(psql(db));let pending='',snapshotId,schema,counts={};let settled=false;let resolveReady,rejectReady;
 const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j;});const timer=setTimeout(()=>rejectReady(new Error('Snapshot preparation timed out')),30000);
 process.child.stdout.on('data',chunk=>{
  pending+=chunk;if(pending.length>8*1024*1024){rejectReady(new Error('Catalog output limit'));return;}
  let end;while((end=pending.indexOf('\n'))>=0){
   const line=pending.slice(0,end);pending=pending.slice(end+1);if(!line.trim())continue;
   try{const entry=JSON.parse(line);if(entry.kind==='snapshot')snapshotId=entry.id;else if(entry.kind==='schema'){
    // pg_dump compacts dropped-column tombstones. Compare logical live-column order.
    const ordinals=new Map();for(const column of entry.columns??[]){const ordinal=(ordinals.get(column.table)??0)+1;ordinals.set(column.table,ordinal);column.position=ordinal;}schema=entry;
   }else if(entry.kind==='count')counts[entry.table]=entry.rows;else if(entry.kind==='ready'){settled=true;resolveReady();}}
   catch{rejectReady(new Error('Unexpected catalog output'));}
  }
 });
 process.done.then(()=>{if(!settled)rejectReady(new Error('Snapshot session closed before ready'));},rejectReady);
 process.child.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSET LOCAL statement_timeout='10min';\nSELECT jsonb_build_object('kind','snapshot','id',pg_export_snapshot());\n"+catalogSQL);
 try{await ready;if(!settled||!snapshotId||!/^[0-9A-F-]+$/i.test(snapshotId)||!schema)throw new Error('Invalid snapshot metadata');}
 catch(error){process.child.kill('SIGTERM');throw error;}finally{clearTimeout(timer);}
 return {snapshotId,metadata:{tableCount:Object.keys(counts).length,rows:counts,schemaSha256:createHash('sha256').update(JSON.stringify(schema)).digest('hex')},close:async()=>{process.child.stdin.end('COMMIT;\n\\q\n');await process.done;}};
}
function keys(master,id){return {encryption:Buffer.from(hkdfSync('sha256',master,id,'avaz-backup-encryption-v1',32)),manifest:Buffer.from(hkdfSync('sha256',master,id,'avaz-backup-manifest-v1',32))};}
function tally(hash,limit){let bytes=0;return {stream:new Transform({transform(chunk,_encoding,cb){bytes+=chunk.length;if(bytes>limit)return cb(new Error('Stream byte limit exceeded'));hash.update(chunk);cb(null,chunk);}}),bytes:()=>bytes};}
async function encrypt(process,target,encryption,aad){
 const iv=randomBytes(12),header=Buffer.concat([MAGIC,iv]),cipher=createCipheriv('aes-256-gcm',encryption,iv);cipher.setAAD(Buffer.from(aad));
 const plainHash=createHash('sha256'),cipherHash=createHash('sha256').update(header),plain=tally(plainHash,MAX),encrypted=tally(cipherHash,MAX+1024);
 const output=fs.createWriteStream(target,{flags:'wx',mode:0o600});output.write(header);
 try{
  const [,stderr]=await Promise.all([pipeline(process.child.stdout,plain.stream,cipher,encrypted.stream,output,{end:false}),process.done]);
  const tag=cipher.getAuthTag();cipherHash.update(tag);output.end(tag);await finished(output);
  const fd=fs.openSync(target,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  return {file:path.basename(target),plaintextBytes:plain.bytes(),ciphertextBytes:fs.statSync(target).size,plaintextSha256:plainHash.digest('hex'),ciphertextSha256:cipherHash.digest('hex'),stderr};
 }catch(error){process.child.kill('SIGTERM');output.destroy();throw error;}
}
async function decrypt(file,component,encryption,aad,destination){
 const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<36||stat.size>MAX+1024||stat.size!==component.ciphertextBytes)throw new Error('Invalid encrypted component');
 const fd=fs.openSync(file,'r'),header=Buffer.alloc(20),tag=Buffer.alloc(16);try{fs.readSync(fd,header,0,20,0);fs.readSync(fd,tag,0,16,stat.size-16);}finally{fs.closeSync(fd);}
 if(!header.subarray(0,8).equals(MAGIC))throw new Error('Invalid encryption envelope');
 const cipherHash=createHash('sha256').update(header),plainHash=createHash('sha256'),cipher=tally(cipherHash,MAX+1024),plain=tally(plainHash,MAX);
 const decipher=createDecipheriv('aes-256-gcm',encryption,header.subarray(8));decipher.setAAD(Buffer.from(aad));decipher.setAuthTag(tag);
 await pipeline(fs.createReadStream(file,{start:20,end:stat.size-17}),cipher.stream,decipher,plain.stream,destination);
 cipherHash.update(tag);
 if(plain.bytes()!==component.plaintextBytes||plainHash.digest('hex')!==component.plaintextSha256||cipherHash.digest('hex')!==component.ciphertextSha256)throw new Error('Backup component integrity mismatch');
}
const mediaArgs=restore=>['run','--rm',...(restore?['--interactive']:[]),'--network','none','--read-only','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','1g',...(restore?['--tmpfs','/restore:size=640m,uid=1000,gid=1000,mode=0700']:['--mount','type=volume,src=avaz-react_media,dst=/media,readonly,volume-nocopy']),'--volume',path.join(root,'infra/backup')+':/tool:ro',NODE,'node','/tool/media-stream.mjs',restore?'restore':'export'];
let apiStopped=false,staging,created=[];
process.on('SIGINT',()=>{interrupted=true;for(const child of children)child.kill('SIGTERM');process.exitCode=130;});
process.on('SIGTERM',()=>{interrupted=true;for(const child of children)child.kill('SIGTERM');process.exitCode=143;});
try{
 guard();fs.writeFileSync(lockPath,String(process.pid)+'\n',{flag:'wx',mode:0o600});lockOwned=true;const master=loadKey(mode==='create');
 if(mode==='create'){
  const id='backup-'+new Date().toISOString().replace(/[-:.]/g,'')+'-'+randomBytes(8).toString('hex');
  const derived=keys(master,id);staging=fs.mkdtempSync(path.join(backups,'.stage-'));fs.chmodSync(staging,0o700);
  const body={version:1,id,createdAt:new Date().toISOString(),keyId:createHash('sha256').update(master).digest('hex').slice(0,16),format:'AES-256-GCM with per-backup HKDF keys and HMAC-SHA256 manifest',components:[]};
  const running=JSON.parse(command(['inspect',API]))[0].State.Running;
  if(running){command(['stop','--time','30',API]);apiStopped=true;}
  for(const db of ['avaz','keycloak']){
   const view=await snapshot(db);
   try{
    const dump=start(['exec',PG,'pg_dump','-U','postgres','-d',db,'--format=custom','--no-owner','--no-privileges','--snapshot='+view.snapshotId]);
    const item=await encrypt(dump,path.join(staging,db+'.enc'),derived.encryption,id+'/'+db+'.enc');
    delete item.stderr;body.components.push({...item,type:'postgresql',database:db,...view.metadata});
   }finally{await view.close();}
  }
  const media=await encrypt(start(mediaArgs(false)),path.join(staging,'media.enc'),derived.encryption,id+'/media.enc');
  const summary=JSON.parse(media.stderr.trim());delete media.stderr;body.components.push({...media,type:'media',...summary});
  if(body.components.reduce((n,x)=>n+x.plaintextBytes,0)>TOTAL_MAX)throw new Error('Total backup limit exceeded');
  const mac=createHmac('sha256',derived.manifest).update(JSON.stringify(body)).digest('hex');
  const manifest=path.join(staging,'manifest.json');fs.writeFileSync(manifest,JSON.stringify({...body,mac},null,2)+'\n',{flag:'wx',mode:0o600});
  const fd=fs.openSync(manifest,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  const destination=path.join(backups,id);fs.renameSync(staging,destination);staging=undefined;
  const parentFd=fs.openSync(backups,'r');try{fs.fsyncSync(parentFd);}finally{fs.closeSync(parentFd);}
  finalReport={result:'created',directory:destination,encryptedComponents:3,totalPlaintextBytes:body.components.reduce((n,x)=>n+x.plaintextBytes,0),keyContentsPrinted:false};
 }else{
  if(!process.argv[3])throw new Error('Explicit backup directory required for drill');
  const directoryPath=path.resolve(process.argv[3]),resolved=fs.realpathSync(directoryPath);
  if(resolved!==directoryPath||!resolved.startsWith(backups+path.sep)||path.dirname(resolved)!==backups)throw new Error('Drill requires an immediate private backup directory');
  const manifestPath=path.join(resolved,'manifest.json'),stat=fs.lstatSync(manifestPath);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>2*1024*1024)throw new Error('Invalid manifest');
  const {mac,...body}=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  if(body.version!==1||typeof body.id!=='string'||!/^backup-[0-9TZ]+-[a-f0-9]{16}$/.test(body.id)||path.basename(resolved)!==body.id)throw new Error('Invalid backup identity');
  const derived=keys(master,body.id),expected=createHmac('sha256',derived.manifest).update(JSON.stringify(body)).digest('hex');
  if(typeof mac!=='string'||!/^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(expected,'hex')))throw new Error('Manifest authentication failed');
  if(!Array.isArray(body.components)||body.components.length!==3||body.components.map(x=>x.file).sort().join(',')!=='avaz.enc,keycloak.enc,media.enc')throw new Error('Invalid component set');
  let total=0;
  for(const item of body.components){
   if(!Number.isSafeInteger(item.plaintextBytes)||item.plaintextBytes<0||item.plaintextBytes>MAX||(total+=item.plaintextBytes)>TOTAL_MAX)throw new Error('Backup size limit');
   if(!Number.isSafeInteger(item.ciphertextBytes)||item.ciphertextBytes!==item.plaintextBytes+36||!['plaintextSha256','ciphertextSha256'].every(k=>/^[a-f0-9]{64}$/.test(item[k]??'')))throw new Error('Invalid component metadata');
   if(item.file==='media.enc'){
    if(item.type!=='media'||!Number.isSafeInteger(item.files)||item.files<0||item.files>50000||!Number.isSafeInteger(item.bytes)||item.bytes<0||item.bytes>512*1024**2||!/^[a-f0-9]{64}$/.test(item.treeSha256??''))throw new Error('Invalid media metadata');
   }else if(item.type!=='postgresql'||item.database+'.enc'!==item.file||!item.rows||Array.isArray(item.rows)||typeof item.rows!=='object'||Object.keys(item.rows).length!==item.tableCount||item.tableCount>10000||!Object.values(item.rows).every(n=>Number.isSafeInteger(n)&&n>=0)||!/^[a-f0-9]{64}$/.test(item.schemaSha256??''))throw new Error('Invalid database metadata');
   await decrypt(path.join(resolved,item.file),item,derived.encryption,body.id+'/'+item.file,new Writable({write(_c,_e,cb){cb();}}));
  }
  const id=new Date().toISOString().replace(/\D/g,'').slice(0,14)+'_'+randomBytes(8).toString('hex'),results=[];
  for(const item of body.components.filter(x=>x.type==='postgresql')){
   if(!['avaz','keycloak'].includes(item.database))throw new Error('Unknown database component');
   const suffix=item.database==='avaz'?'app':'identity',db='avaz_drill_'+id+'_'+suffix,role=db+'_owner';
   if(!/^avaz_drill_\d{14}_[a-f0-9]{16}_(app|identity)$/.test(db)||role.length>63)throw new Error('Invalid disposable identity');
   command(psql('postgres',['-c','CREATE ROLE "'+role+'" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL']));
   created.push({db,role,databaseCreated:false});
   command(psql('postgres',['-c','CREATE DATABASE "'+db+'" OWNER "'+role+'"']));created.at(-1).databaseCreated=true;
   command(psql('postgres',['-c','REVOKE CONNECT,TEMPORARY ON DATABASE "'+db+'" FROM PUBLIC']));
   const restore=start(['exec','-i',PG,'pg_restore','-U',role,'-d',db,'--no-owner','--no-privileges','--exit-on-error']);
   try{await Promise.all([decrypt(path.join(resolved,item.file),item,derived.encryption,body.id+'/'+item.file,restore.child.stdin),restore.done]);}catch(error){restore.child.kill('SIGTERM');throw error;}
   const view=await snapshot(db);try{
    if(view.metadata.schemaSha256!==item.schemaSha256||JSON.stringify(view.metadata.rows)!==JSON.stringify(item.rows))throw new Error('Restored schema/row-count mismatch: schema='+String(view.metadata.schemaSha256===item.schemaSha256)+', counts='+String(JSON.stringify(view.metadata.rows)===JSON.stringify(item.rows))+', database='+item.database);
    results.push({database:item.database,tables:view.metadata.tableCount,rowsVerified:true,schemaVerified:true});
   }finally{await view.close();}
  }
  const media=body.components.find(x=>x.type==='media');if(!media)throw new Error('Missing media component');
  const restore=start(mediaArgs(true));let output='';restore.child.stdout.on('data',x=>{output+=x;if(output.length>8192)restore.child.kill('SIGTERM');});
  await Promise.all([decrypt(path.join(resolved,media.file),media,derived.encryption,body.id+'/'+media.file,restore.child.stdin),restore.done]);
  const result=JSON.parse(output.trim());if(result.files!==media.files||result.bytes!==media.bytes||result.treeSha256!==media.treeSha256)throw new Error('Restored media mismatch');
  finalReport={result:'passed',testedAt:new Date().toISOString(),backupId:body.id,manifestAuthenticated:true,allComponentsAuthenticatedBeforeRestore:true,databases:results,media:result,liveDatabasesRestored:false,disposableCleanup:false,aclRestorationQualified:false};

 }
}catch(error){console.error(JSON.stringify({result:'failed',error:String(error.message),liveRestoreAttempted:false}));process.exitCode=1;}
finally{
 cleaning=true;
 for(const child of children)child.kill('SIGTERM');
 for(const {db,role,databaseCreated} of created.reverse()){
  try{if(databaseCreated)command(psql('postgres',['-c','DROP DATABASE "'+db+'" WITH (FORCE)']));command(psql('postgres',['-c','DROP ROLE "'+role+'"']));}
  catch{console.error('Disposable drill cleanup needs operator follow-up; no live database was selected.');process.exitCode=1;}
 }
 if(staging)fs.rmSync(staging,{recursive:true,force:true});
 if(apiStopped){try{command(['start',API]);if(finalReport)finalReport.apiRestarted=true;}catch{console.error('API restart needs operator follow-up.');process.exitCode=1;}}
 if(lockOwned)fs.rmSync(lockPath,{force:true});
 if(finalReport&&!process.exitCode){
  if(mode==='drill'){finalReport.disposableCleanup=true;fs.writeFileSync(path.join(local,'backup-drill-result.json'),JSON.stringify(finalReport,null,2)+'\n',{mode:0o600});}
  console.log(JSON.stringify(finalReport));
 }
}

