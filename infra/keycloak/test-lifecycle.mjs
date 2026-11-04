// Local synthetic integration only. No screenshots, traces, tokens or action URLs are emitted.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {chromium} from '@playwright/test';
import {operator,root} from './operator.mjs';
process.chdir(root);
const origin=process.env.AAC_TEST_URL||'http://localhost:8089',identity='http://localhost:8180';
assert.equal(origin,'http://localhost:8089','Only the isolated local stack is allowed');
const checks=[];let browser,activePage,fixture,record,stage='prepare',assertions=0,labels=0,cleaned=false;
const mark=name=>{checks.push(name);console.log('PASS '+name);};
const denied=(status,location)=>status>=400&&status<500||status>=300&&status<400&&['invalid_request','unauthorized_client','access_denied','invalid_client'].includes(new URL(location).searchParams.get('error'));
const wait=async(predicate)=>{for(let i=0;i<80;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,200));}throw new Error('Bounded lifecycle operation did not complete');};
const {admin}=await operator();
try{
 const output=execFileSync(process.execPath,['infra/keycloak/enroll.mjs','--email','lifecycle-'+randomUUID()+'@example.invalid','--first-name','Synthetic','--last-name','Lifecycle','--apply'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 record=path.join(root,JSON.parse(output).privateRecord);fixture=JSON.parse(fs.readFileSync(record,'utf8'));
 assert.equal(fixture.delivery,'local-capture');
 browser=await chromium.launch({headless:true});const context=await browser.newContext();const page=await context.newPage();activePage=page;page.setDefaultTimeout(15000);
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');
 const options={protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true};
 let {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options});
 cdp.on('WebAuthn.credentialAsserted',()=>assertions++);page.on('dialog',dialog=>dialog.accept('Synthetic lifecycle passkey '+(++labels)));
 const session=async()=>await(await context.request.get(origin+'/auth/session')).json();
 const call=async(method,url,data)=>{const s=await session();return context.request.fetch(origin+url,{method,headers:{origin,'x-csrf-token':s.csrfToken||''},...(data===undefined?{}:{data})});};
 const passkeys=async()=>{const response=await call('GET','/api/account/passkeys');assert.equal(response.status(),200);return(await response.json()).passkeys;};
 async function authenticate(target='/auth/login',finish=true){const before=assertions;await page.goto(origin+target);if(new URL(page.url()).origin===identity){const button=page.getByRole('button',{name:/sign in.*passkey|authenticate|sign in/i}).first();await button.waitFor({state:'visible'});await button.click();}if(finish)await page.waitForURL(url=>url.origin===origin&&url.pathname==='/');else await page.getByRole('button',{name:'Register',exact:true}).waitFor();assert.ok(assertions>before,'Actual WebAuthn assertion required');}
 stage='operator invitation';await page.goto(fixture.actionUrl);await page.getByRole('link',{name:/Click here to proceed/}).click();await page.getByRole('button',{name:'Register',exact:true}).click();await page.waitForFunction(()=>/account.*updated|successfully|account.*activated/i.test(document.body.innerText));
 assert.equal((await cdp.send('WebAuthn.getCredentials',{authenticatorId})).credentials.length,1);await context.clearCookies();await authenticate();
 assert.equal((await session()).authenticated,true);const initialKeys=await passkeys();assert.equal(initialKeys.length,1);mark('general operator invitation enrolls a new resident passkey; BFF sign-in succeeds');
 stage='second passkey';const registration=await call('POST','/api/account/passkeys/register');assert.equal(registration.status(),200);await authenticate((await registration.json()).url,false);
 await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId});({authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options}));await page.getByRole('button',{name:'Register',exact:true}).click();await page.waitForURL(url=>url.origin===origin&&url.pathname==='/');
 const keys=await passkeys();assert.equal(keys.length,2);const survivingKey=keys.find(key=>key.id!==initialKeys[0].id);assert.ok(survivingKey);mark('same-account fresh WebAuthn AIA adds a second passkey with account clients disabled');
 stage='alternate removal bypass';
 for(const clientId of ['account','account-console']){
  const query=new URLSearchParams({client_id:clientId,response_type:'code',redirect_uri:identity+'/realms/avaz/account/',scope:'openid',code_challenge:'x'.repeat(43),code_challenge_method:'S256'});
  const response=await fetch(identity+'/realms/avaz/protocol/openid-connect/auth?'+query,{redirect:'manual'});assert.ok(denied(response.status,response.headers.get('location')),'Disabled account client must reject authorization');
 }
 const login=await context.request.get(origin+'/auth/login?stepUp=true',{maxRedirects:0});const removeUrl=new URL(login.headers().location);removeUrl.searchParams.set('kc_action','delete_credential:'+initialKeys[0].id);
 await page.goto(removeUrl.href);
 const attemptButton=page.getByRole('button',{name:/sign in.*passkey|authenticate|sign in/i}).first();if(await attemptButton.isVisible())await attemptButton.click();
 await page.waitForFunction(app=>location.origin===app||!!document.querySelector('#kc-error-message'),origin);
 assert.equal((await passkeys()).length,2,'Disabled delete_credential AIA must not remove a credential');
 // Probe the direct account REST path with this synthetic identity's actual server-held user token.
 const probe=`import {loadConfig} from './apps/api/dist/config.js';import {Database} from './apps/api/dist/db.js';import {decryptJson} from './apps/api/dist/crypto.js';const c=loadConfig(),db=new Database(c.databaseUrl);try{const s=(await db.query('SELECT token_hash,encrypted_tokens FROM sessions WHERE subject=$1 ORDER BY created_at DESC LIMIT 1',[process.argv[1]])).rows[0];if(!s)throw new Error('No synthetic session');const t=decryptJson(s.encrypted_tokens,c.encryptionKey,s.token_hash);const r=await fetch(c.internalIssuer+'/account/credentials/'+encodeURIComponent(process.argv[2]),{method:'DELETE',headers:{authorization:'Bearer '+t.access_token},redirect:'error'});console.log(JSON.stringify({status:r.status}));}finally{await db.close();}`;
 const bypass=execFileSync('docker',['compose','-p','avaz-react','-f','compose.yaml','exec','-T','api','node','--input-type=module','-e',probe,fixture.userId,initialKeys[0].id],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
 assert.ok([401,403,404].includes(JSON.parse(bypass).status),'Direct account credential removal denied');assert.equal((await passkeys()).length,2);mark('disabled account clients and removal AIA plus direct account REST cannot remove credentials');
 stage='session revocation';
 const credentials=(await cdp.send('WebAuthn.getCredentials',{authenticatorId})).credentials;assert.equal(credentials.length,1);
 const second=await browser.newContext(),page2=await second.newPage(),cdp2=await second.newCDPSession(page2);await cdp2.send('WebAuthn.enable');const auth2=await cdp2.send('WebAuthn.addVirtualAuthenticator',{options});await cdp2.send('WebAuthn.addCredential',{authenticatorId:auth2.authenticatorId,credential:credentials[0]});
 await page2.goto(origin+'/auth/login');await page2.getByRole('button',{name:/sign in.*passkey|authenticate|sign in/i}).first().click();await page2.waitForURL(url=>url.origin===origin&&url.pathname==='/');
 const sessions=await(await call('GET','/api/account/sessions')).json();assert.equal(sessions.sessions.length,2);const other=sessions.sessions.find(s=>!s.current);assert.ok(other);assert.equal((await call('DELETE','/api/account/sessions/'+other.id)).status(),204);
 assert.equal((await(await second.request.get(origin+'/auth/session')).json()).authenticated,false);await wait(async()=>{const list=await(await admin('users/'+fixture.userId+'/sessions')).json();return list.length===1;});assert.equal((await session()).authenticated,true);
 // Keep the emulated authenticator counter synchronized after its second browser context assertion.
 const synced=(await cdp2.send('WebAuthn.getCredentials',{authenticatorId:auth2.authenticatorId})).credentials[0];await cdp.send('WebAuthn.removeCredential',{authenticatorId,credentialId:synced.credentialId});await cdp.send('WebAuthn.addCredential',{authenticatorId,credential:synced});await second.close();mark('session inventory and selective revocation remove only the intended BFF and provider session');
 stage='credential removal';const requested=await call('DELETE','/api/account/passkeys/'+initialKeys[0].id);assert.equal(requested.status(),202);assert.equal((await session()).authenticated,false);
 await wait(async()=>{const list=await(await admin('users/'+fixture.userId+'/credentials')).json();return list.filter(x=>x.type==='webauthn-passwordless').length===1&&(await(await admin('users/'+fixture.userId+'/sessions')).json()).length===0;});
 await context.clearCookies();await authenticate();assert.equal((await passkeys()).length,1);const last=await call('DELETE','/api/account/passkeys/'+survivingKey.id);assert.equal(last.status(),409);assert.equal((await last.json()).error.code,'last_passkey_required');mark('durable removal revokes sessions, leaves one usable credential, and refuses last-passkey deletion');
 stage='revoke all';assert.equal((await call('POST','/api/account/sessions/revoke-all')).status(),200);assert.equal((await session()).authenticated,false);await wait(async()=>(await(await admin('users/'+fixture.userId+'/sessions')).json()).length===0);await context.clearCookies();await authenticate();mark('revoke-all clears application and identity sessions, with fresh sign-in required');
 stage='disable';const disabled=await call('DELETE','/api/account');assert.equal(disabled.status(),200);assert.equal((await session()).authenticated,false);await wait(async()=>(await(await admin('users/'+fixture.userId)).json()).enabled===false);mark('account disable immediately closes BFF access and completes identity disable');
 await context.close();
}catch(error){if(activePage){const u=new URL(activePage.url());console.error(JSON.stringify({screen:{origin:u.origin,path:u.pathname,headings:await activePage.locator('h1,h2').allTextContents(),errors:await activePage.locator('#kc-error-message,.pf-v5-c-alert__title,.alert-error').allTextContents(),credentialCount:fixture?(await(await admin('users/'+fixture.userId+'/credentials')).json()).filter(x=>x.type==='webauthn-passwordless').length:0}}));}console.error(JSON.stringify({result:'failed',stage,error:error instanceof assert.AssertionError?{code:error.code,operator:error.operator,message:error.message,actual:error.actual,expected:error.expected}:{message:String(error?.message||error).replace(/https?:\/\/[^\s"'<>]+/g,'[URL withheld]').slice(0,500)},checksPassed:checks}));process.exitCode=1;
}finally{
 await browser?.close();
 if(fixture){try{assert.match(fixture.userId,/^[a-f0-9-]{36}$/);assert.match(fixture.email,/^lifecycle-[a-f0-9-]+@example\.invalid$/);await admin('users/'+fixture.userId,'DELETE');
 const sql="BEGIN; DELETE FROM identity_jobs WHERE account_id IN(SELECT id FROM app_accounts WHERE issuer='http://localhost:8180/realms/avaz' AND subject='"+fixture.userId+"'); DELETE FROM app_accounts WHERE issuer='http://localhost:8180/realms/avaz' AND subject='"+fixture.userId+"'; COMMIT;";
 execFileSync('docker',['compose','-p','avaz-react','-f','compose.yaml','exec','-T','postgres','psql','-U','postgres','-d','avaz','--no-psqlrc','-v','ON_ERROR_STOP=1'],{input:sql,stdio:['pipe','pipe','pipe']});
 const cleanup="const fs=require('node:fs');for(const name of fs.readdirSync('/mail')){if(name.endsWith('.eml')&&fs.readFileSync('/mail/'+name,'utf8').includes(process.argv[1]))fs.unlinkSync('/mail/'+name);}";
 execFileSync('docker',['compose','-p','avaz-react','-f','compose.yaml','--profile','enrollment','exec','-T','mail-sink','node','-e',cleanup,fixture.email],{stdio:['ignore','pipe','pipe']});cleaned=true;if(record)fs.unlinkSync(record);}catch{console.error('Synthetic identity cleanup requires operator follow-up; private record retained.');process.exitCode=1;}}
 const result={result:process.exitCode?'failed':'passed',testedAt:new Date().toISOString(),baseOrigin:origin,identityVersion:'26.8.1',browser:'Chromium',virtualAuthenticator:true,physicalAuthenticatorQualified:false,assertionCount:assertions,syntheticIdentityCleaned:cleaned,checks};
 fs.writeFileSync(path.join(root,'.local/auth-lifecycle-e2e-result.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(result));
}
