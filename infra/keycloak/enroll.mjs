// Operator invitation for NEW identities only. Existing-account recovery is deliberately not this flow.
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {operator,root} from './operator.mjs';
import {validateEnrollment,invitationActionUrl,validateCaptureSmtp} from './enrollment-policy.mjs';
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i++){const key=args[i];if(['--apply','--allow-external-send','--lan'].includes(key))options[key]=true;else if(['--email','--first-name','--last-name','--issuer','--delivery','--env-file'].includes(key)&&args[i+1]&&!args[i+1].startsWith('--'))options[key]=args[++i];else throw new Error('Unsupported or missing enrollment argument');}
const lan=!!options['--lan'];if(options['--env-file']&&!lan)throw new Error('--env-file requires explicit --lan mode');
const configuration=lan?await(await import('./lan-operator.mjs')).lanConfiguration(options['--env-file']):undefined;
const email=options['--email'],firstName=options['--first-name'],lastName=options['--last-name'],delivery=options['--delivery']??(lan?'private-capture':'local-capture'),issuer=options['--issuer']??(lan?`https://${configuration.loginHost}/realms/avaz`:'http://localhost:8180/realms/avaz');
validateEnrollment({email,firstName,lastName,delivery,issuer,lan,loginHost:configuration?.loginHost,allowExternal:!!options['--allow-external-send']});
if(!options['--apply']){console.log(JSON.stringify({mode:'dry-run',newIdentityOnly:true,delivery,expiresInSeconds:300,requiredActions:['VERIFY_EMAIL','webauthn-register-passwordless'],noIdentityCreated:true,noMessageSent:true}));process.exit(0);}
try{
 if(delivery==='email'&&!options['--allow-external-send'])throw new Error('Email delivery requires the explicit --allow-external-send operator flag');
 const directory=path.join(root,lan?'.local/lan-enrollment':'.local/enrollment');if(fs.existsSync(directory)&&(!fs.lstatSync(directory).isDirectory()||fs.lstatSync(directory).isSymbolicLink()))throw new Error('Unsafe private enrollment directory');fs.mkdirSync(directory,{recursive:true,mode:0o700});fs.chmodSync(directory,0o700);
 if(delivery==='local-capture'){const probe=spawnSync('docker',['compose','-p','avaz-react','-f','compose.yaml','--profile','enrollment','exec','-T','mail-sink','node','-e',"require('node:fs').accessSync('/mail')"],{cwd:root,stdio:'pipe',shell:false});if(probe.status!==0)throw new Error('Start the isolated mail-sink before creating an invitation');}
 const{admin,capture}=await operator(issuer,{lan,envFile:options['--env-file']});if(lan)capture.assertAvailable();if(delivery!=='email')validateCaptureSmtp((await(await admin('')).json()).smtpServer);const existing=await(await admin('users?email='+encodeURIComponent(email)+'&exact=true')).json();
 if(existing.length)throw new Error('An identity already uses this address. Use its existing passkey or the separately approved recovery process; no account was changed');
 const username='caregiver-'+randomBytes(12).toString('hex');
 const created=await admin('users','POST',{username,email,firstName:firstName.trim(),lastName:lastName.trim(),enabled:true,emailVerified:false,requiredActions:['VERIFY_EMAIL','webauthn-register-passwordless'],attributes:{avaz_enrollment:['operator-invitation']}});
 const userId=created.headers.get('location')?.split('/').at(-1);if(!userId||!/^[a-zA-Z0-9-]{1,80}$/.test(userId))throw new Error('Created identity has no valid identifier');
 const file=path.join(directory,'invite-'+randomUUID()+'.json'),record={issuer,userId,username,email,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+300000).toISOString(),delivery,actionUrl:null};
 fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
 await admin('users/'+userId+'/execute-actions-email?lifespan=300','PUT',['VERIFY_EMAIL','webauthn-register-passwordless']);
 if(delivery==='local-capture'||delivery==='private-capture'){
  const script="const fs=require('fs');for(const n of fs.readdirSync('/mail').sort().reverse()){if(!n.endsWith('.eml'))continue;const text=fs.readFileSync('/mail/'+n,'utf8');if(text.includes(process.argv[1])){process.stdout.write(text);process.exit(0)}}process.exit(2)";let text='';
  for(let attempt=0;attempt<30;attempt++){
   if(lan)text=capture.read(email);else{const result=spawnSync('docker',['compose','-p','avaz-react','-f','compose.yaml','--profile','enrollment','exec','-T','mail-sink','node','-e',script,email],{cwd:root,encoding:'utf8',maxBuffer:512*1024,shell:false});if(result.status===0)text=result.stdout;}
   if(text)break;await new Promise(resolve=>setTimeout(resolve,200));
  }
  record.actionUrl=invitationActionUrl(text,issuer);fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n',{mode:0o600});
 }
 console.log(JSON.stringify({created:true,newIdentityOnly:true,delivery,privateRecord:path.relative(root,file),expiresInSeconds:300,actionUrlPrinted:false}));
}catch(error){console.error(JSON.stringify({createdOrPendingRecordMayExist:true,error:error instanceof Error?error.message:'Enrollment failed',sensitiveValuesWithheld:true}));process.exitCode=1;}
