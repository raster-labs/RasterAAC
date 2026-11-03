import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const origin='http://localhost:8180';
const mode=process.argv[2];
if(!['prepare','delete'].includes(mode))throw new Error('Use prepare or delete; synthetic localhost account only');
const directory=path.join(root,'.local','enrollment');
if(fs.existsSync(directory)&&(!fs.lstatSync(directory).isDirectory()||fs.lstatSync(directory).isSymbolicLink()))throw new Error('Unsafe enrollment directory');
fs.mkdirSync(directory,{recursive:true,mode:0o700});fs.chmodSync(directory,0o700);
const output=path.join(directory,'latest.json');
if(fs.existsSync(output)&&(!fs.lstatSync(output).isFile()||fs.lstatSync(output).isSymbolicLink()))throw new Error('Unsafe enrollment file');
const password=fs.readFileSync(path.join(root,'.local/dev-secrets/keycloak_admin_password'),'utf8').trim();
const tokenResponse=await fetch(origin+'/realms/master/protocol/openid-connect/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'password',client_id:'admin-cli',username:'local-admin',password}),signal:AbortSignal.timeout(10000)});
if(!tokenResponse.ok)throw new Error('Local operator authentication failed: HTTP '+tokenResponse.status);
const {access_token:token}=await tokenResponse.json();
async function admin(route,method,body){
 const response=await fetch(origin+'/admin/realms/avaz/'+route,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('Synthetic identity operation failed: HTTP '+response.status);
 return response;
}
if(mode==='delete'){
 if(!fs.existsSync(output))throw new Error('No synthetic enrollment record');
 const record=JSON.parse(fs.readFileSync(output,'utf8'));
 if(!/^synthetic-[a-f0-9]{16}$/.test(record.username)||!/^[a-f0-9-]{36}$/.test(record.userId))throw new Error('Invalid synthetic record');
 const actual=await(await admin('users/'+record.userId,'GET')).json();
 if(actual.username!==record.username || actual.email!==record.username+'@example.invalid')throw new Error('Refusing to delete a different identity');
 await admin('users/'+record.userId,'DELETE');
 const cleanupScript="const fs=require('node:fs');for(const name of fs.readdirSync('/mail')){const p='/mail/'+name;if(name.endsWith('.eml')&&fs.readFileSync(p,'utf8').includes(process.argv[1]))fs.unlinkSync(p);}";
 const clean=spawnSync('docker',['compose','--project-name','avaz-react','--file','compose.yaml','--profile','enrollment','exec','-T','mail-sink','node','-e',cleanupScript,actual.email],{cwd:root,encoding:'utf8',maxBuffer:65536,shell:false});
 if(clean.status!==0)console.error('Synthetic capture cleanup requires operator follow-up; message values withheld.');
 fs.rmSync(output);
 console.log('Synthetic identity deleted; local enrollment record removed.');
 process.exit(0);
}
if(fs.existsSync(output))throw new Error('Existing synthetic record retained; delete it explicitly before preparing another');
const username='synthetic-'+crypto.randomBytes(8).toString('hex');
const email=username+'@example.invalid';
const response=await admin('users','POST',{username,email,firstName:'Synthetic',lastName:'Acceptance',enabled:true,emailVerified:false,requiredActions:['webauthn-register-passwordless']});
const userId=response.headers.get('location')?.split('/').pop();
if(!userId||!/^[a-f0-9-]{36}$/.test(userId))throw new Error('Missing synthetic identity ID');
const record={username,userId,email,createdAt:new Date().toISOString(),actionUrl:null};
fs.writeFileSync(output,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
await admin('users/'+userId+'/execute-actions-email?lifespan=300','PUT',['webauthn-register-passwordless']);
const readMail=String.raw`
const fs=require('node:fs');const p='/mail';const recipient=process.argv[1];
for(const name of fs.readdirSync(p).sort().reverse()){const text=fs.readFileSync(p+'/'+name,'utf8');if(text.includes(recipient)){process.stdout.write(text);process.exit(0);}}
process.exit(2);
`;
let mail='';
for(let i=0;i<30;i++){
 const result=spawnSync('docker',['compose','--project-name','avaz-react','--file','compose.yaml','--profile','enrollment','exec','-T','mail-sink','node','-e',readMail,email],{cwd:root,encoding:'utf8',maxBuffer:512*1024,shell:false});
 if(result.status===0){mail=result.stdout;break;}
 await new Promise(resolve=>setTimeout(resolve,200));
}
if(!mail)throw new Error('No local capture found; synthetic identity is recorded for explicit cleanup');
const decoded=mail.replace(/=\r?\n/g,'').replace(/=([a-f0-9]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))).replaceAll('&amp;','&');
const match=decoded.match(/http:\/\/localhost:8180\/realms\/avaz\/login-actions\/action-token\?[^<>"\s]+/);
if(!match)throw new Error('No expected localhost action link in capture');
const u=new URL(match[0]);if(!u.searchParams.get('key'))throw new Error('Missing action token');
record.actionUrl=u.href;
fs.writeFileSync(output,JSON.stringify(record,null,2)+'\n',{mode:0o600});
console.log('Synthetic enrollment ready in .local/enrollment/latest.json; five-minute action URL withheld. Complete WebAuthn in the test browser.');

