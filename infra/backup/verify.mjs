// Explicit local integration drill; modifies only a new synthetic media fixture and its own backup.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const runner=path.join(root,'scripts/backup-local.mjs');
const nodeImage='node:26.13.0-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9';
const fixture='.backup-drill-'+randomBytes(8).toString('hex');
function docker(args){return execFileSync('docker',args,{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000});}
function media(code){return docker(['run','--rm','--network','none','--read-only','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges','--mount','type=volume,src=avaz-react_media,dst=/media,volume-nocopy',nodeImage,'node','--input-type=module','-e',code]);}
function run(args){return JSON.parse(execFileSync(process.execPath,[runner,...args],{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:180000}).trim());}
function noDrillObjects(){
 const count=docker(['exec','avaz-react-postgres-1','psql','-U','postgres','-d','postgres','-X','-At','-c',"SELECT (SELECT count(*) FROM pg_database WHERE datname LIKE 'avaz_drill_%')+(SELECT count(*) FROM pg_roles WHERE rolname LIKE 'avaz_drill_%')"]);
 if(count.trim()!=='0')throw new Error('Disposable objects remain');
}
function reject(args,label){
 const result=spawnSync(process.execPath,[runner,...args],{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000});
 if(result.status!==1)throw new Error('Negative case was not rejected: '+label);
 noDrillObjects();checks.push(label);
}
const checks=[];let fixtureCreated=false,backup,report;
try{
 // Match fixed project ownership before making a disposable fixture.
 const c=JSON.parse(docker(['inspect','avaz-react-api-1']))[0];
 if(c.Config.Labels['com.docker.compose.project']!=='avaz-react'||path.resolve(c.Config.Labels['com.docker.compose.project.working_dir'])!==root)throw new Error('Project mismatch');
 noDrillObjects();
 media(`import fs from 'node:fs';const p='/media/${fixture}';fs.mkdirSync(p,{mode:0o700});fs.writeFileSync(p+'/synthetic.bin',Buffer.alloc(131073,0xa5),{flag:'wx',mode:0o600});`);fixtureCreated=true;
 const created=run(['create']);backup=created.directory;
 const positive=run(['drill',backup]);
 if(positive.result!=='passed'||positive.media.files<1||positive.media.bytes<131073||!positive.disposableCleanup)throw new Error('Nonempty media drill did not pass');
 checks.push('Database schema/counts and nonempty synthetic media restore verified');
 const manifest=path.join(backup,'manifest.json'),originalManifest=fs.readFileSync(manifest);
 try{const value=JSON.parse(originalManifest);value.createdAt='tampered';fs.writeFileSync(manifest,JSON.stringify(value));reject(['drill',backup],'Unauthenticated manifest rejected before restore');}finally{fs.writeFileSync(manifest,originalManifest);}
 const component=path.join(backup,'media.enc');
 const fd=fs.openSync(component,'r+'),byte=Buffer.alloc(1);fs.readSync(fd,byte,0,1,24);
 try{fs.writeSync(fd,Buffer.from([byte[0]^1]),0,1,24);reject(['drill',backup],'Ciphertext tampering rejected before restore');}finally{fs.writeSync(fd,byte,0,1,24);fs.closeSync(fd);}
 const held=path.join(root,'.local','held-'+randomBytes(8).toString('hex')+'.enc');
 fs.renameSync(component,held);
 try{fs.writeFileSync(component,Buffer.alloc(12),{flag:'wx',mode:0o600});reject(['drill',backup],'Truncated component rejected before restore');fs.rmSync(component);fs.symlinkSync(held,component);reject(['drill',backup],'Symlink component rejected before restore');}finally{fs.rmSync(component,{force:true});fs.renameSync(held,component);}
 reject(['drill',root],'Directory outside private backup root rejected');
 reject(['drill',path.join(backup,'..')],'Backup root traversal rejected');
 const result=run(['drill',backup]);noDrillObjects();
 report={result:'passed',testedAt:new Date().toISOString(),checks,restoration:result,fixtureRemoved:true};
}finally{
 if(fixtureCreated)media(`import fs from 'node:fs';fs.rmSync('/media/${fixture}',{recursive:true});`);
}
fs.writeFileSync(path.join(root,'.local','backup-verification.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify(report));
