import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium, request} from '@playwright/test';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const app=process.env.AAC_TEST_URL||'http://localhost:8089';
assert.equal(new URL(app).hostname,'localhost','This suite is restricted to local synthetic identity');
const identity='http://localhost:8180';
let stage='prepare', browser, page, assertions=0;
const passed=[];
const mark=name=>{passed.push(name);console.log('PASS '+name);};
const helper=mode=>execFileSync(process.execPath,['infra/keycloak/enroll-synthetic.mjs',mode],{cwd:root,stdio:['ignore','pipe','pipe']});
if(fs.existsSync('.local/enrollment/latest.json'))helper('delete');
helper('prepare');
const fixture=JSON.parse(fs.readFileSync('.local/enrollment/latest.json','utf8'));
async function adminRevoke(){
 const password=fs.readFileSync('.local/dev-secrets/keycloak_admin_password','utf8').trim();
 const response=await fetch(identity+'/realms/master/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'admin-cli',username:'local-admin',password})});
 assert.ok(response.ok,'Local operator authentication');
 const {access_token:token}=await response.json();
 const result=await fetch(identity+'/admin/realms/avaz/users/'+fixture.userId+'/logout',{method:'POST',headers:{authorization:'Bearer '+token}});
 assert.ok(result.ok,'Local operator revocation');
}
try {
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 page=await context.newPage();
 page.setDefaultTimeout(15000);
 const cdp=await context.newCDPSession(page);
 await cdp.send('WebAuthn.enable');
 const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 cdp.on('WebAuthn.credentialAsserted',()=>{assertions++;});
 page.on('dialog',dialog=>dialog.accept('Synthetic acceptance passkey'));
 stage='protocol policy';
 for (const method of [null,'plain']) {
   const params=new URLSearchParams({client_id:'avaz-bff',response_type:'code',scope:'openid',redirect_uri:app+'/auth/callback',state:'synthetic-policy-check'});
   if(method){params.set('code_challenge','a'.repeat(43));params.set('code_challenge_method',method);}
   const rejected=await fetch(identity+'/realms/avaz/protocol/openid-connect/auth?'+params,{redirect:'manual'});
   assert.equal(rejected.status,302);
   assert.equal(new URL(rejected.headers.get('location')).searchParams.get('error'),'invalid_request');
 }
 const passwordGrant=await fetch(identity+'/realms/avaz/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({client_id:'avaz-bff',client_secret:fs.readFileSync('.local/dev-secrets/oidc_client_secret','utf8').trim(),grant_type:'password',username:fixture.username,password:'not-a-real-credential'})});
 assert.equal(passwordGrant.status,400);assert.equal((await passwordGrant.json()).error,'unauthorized_client');
 mark('missing/plain PKCE and password grant rejected by actual identity server');
 stage='enroll';
 await page.goto(fixture.actionUrl);
 await page.getByRole('link',{name:/Click here to proceed/}).click();
 await page.getByRole('button',{name:'Register',exact:true}).click();
 await page.waitForFunction(()=>/account.*updated|successfully|account.*activated/i.test(document.body.innerText),{},{timeout:20000});
 const {credentials}=await cdp.send('WebAuthn.getCredentials',{authenticatorId});
 assert.equal(credentials.length,1,'One genuine virtual WebAuthn credential registered');
 assert.equal(credentials[0].rpId,'localhost');
 mark('real Keycloak registration with resident virtual authenticator');
 await context.clearCookies();
 async function login(stepUp=false){
   const before=assertions;
   await page.goto(app+'/auth/login'+(stepUp?'?stepUp=true':''));
   if(new URL(page.url()).origin===identity){
     const button=page.getByRole('button',{name:/sign in.*passkey|authenticate|sign in/i}).first();
     await button.waitFor({state:'visible',timeout:10000});
     await button.click();
   }
   await page.waitForURL(url=>url.origin===app&&url.pathname==='/',{timeout:20000});
   assert.ok(assertions>before,'Actual WebAuthn assertion required');
   const response=await context.request.get(app+'/auth/session');
   const session=await response.json();
   assert.equal(session.authenticated,true,'BFF session established');
   return session;
 }
 stage='passkey sign in';
 let session=await login();
 const cookies=await context.cookies(app);
 const firstCookie=cookies.find(c=>c.name==='avaz_local_session');
 assert.ok(firstCookie?.httpOnly);assert.equal(firstCookie.sameSite,'Strict');
 assert.ok(!cookies.some(c=>/access.token|refresh.token|id.token/i.test(c.name)));
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>/access.token|refresh.token|id.token/i.test(k))),false);
 mark('passkey assertion, code PKCE exchange and opaque HttpOnly BFF cookie');
 stage='csrf and scoped profile';
 const denied=await context.request.post(app+'/api/profiles',{data:{name:'Synthetic acceptance profile'},headers:{origin:app}});
 assert.equal(denied.status(),403);
 const created=await context.request.post(app+'/api/profiles',{data:{name:'Synthetic acceptance profile'},headers:{origin:app,'x-csrf-token':session.csrfToken}});
 assert.equal(created.status(),201);
 const profile=await created.json();
 const profileId=profile.profile?.id||profile.id;
 assert.match(profileId,/^[a-f0-9-]{36}$/);
 mark('state-changing request rejects missing CSRF; scoped profile creation works');
 stage='stale auth time';
 assert.match(session.account.id,/^[a-f0-9-]{36}$/);
 // Test setup ages only this synthetic account; it cannot create or strengthen authentication.
 execFileSync('docker',['compose','--project-name','avaz-react','--file','compose.yaml','exec','-T','postgres','psql','-U','postgres','-d','avaz','--no-psqlrc','-v','ON_ERROR_STOP=1','-c',
 "UPDATE sessions SET auth_time=extract(epoch from now())::bigint-600 WHERE account_id='"+session.account.id+"'"],{cwd:root,stdio:'pipe'});
 const stale=await context.request.delete(app+'/api/profiles/'+profileId,{headers:{origin:app,'x-csrf-token':session.csrfToken}});
 assert.equal(stale.status(),403);assert.equal((await stale.json()).error.code,'step_up_required');
 stage='fresh stepup';
 const oldCookie=(await context.cookies(app)).find(c=>c.name==='avaz_local_session');
 session=await login(true);
 const newCookie=(await context.cookies(app)).find(c=>c.name==='avaz_local_session');
 assert.ok(newCookie?.value!==oldCookie?.value,'Session rotates after step-up');
 const replay=await request.newContext({baseURL:app,extraHTTPHeaders:{cookie:'avaz_local_session='+oldCookie.value}});
 assert.equal((await(await replay.get('/auth/session')).json()).authenticated,false);
 await replay.dispose();
 const removed=await context.request.delete(app+'/api/profiles/'+profileId,{headers:{origin:app,'x-csrf-token':session.csrfToken}});
 assert.ok(removed.ok());
 mark('stale auth rejected, fresh WebAuthn step-up rotates session and rejects old cookie');
 stage='logout';
 assert.equal((await context.request.get(app+'/auth/logout')).status(),405);
 assert.equal((await context.request.post(app+'/auth/logout',{headers:{origin:app}})).status(),403);
 const logout=await context.request.post(app+'/auth/logout',{headers:{origin:app,'x-csrf-token':session.csrfToken}});
 assert.equal(logout.status(),200);
 const {logoutUrl}=await logout.json();
 await page.goto(logoutUrl);
 const confirm=page.getByRole('button',{name:/log ?out|sign out/i});
 if(await confirm.count())await confirm.first().click();
 assert.equal((await(await context.request.get(app+'/auth/session')).json()).authenticated,false);
 assert.equal((await context.request.get(app+'/api/profiles')).status(),401);
 mark('CSRF-protected BFF logout and IdP logout remove access');
 stage='administrator revocation';
 await context.clearCookies();
 await login();
 await adminRevoke();
 for(let i=0;i<30;i++){if(!(await(await context.request.get(app+'/auth/session')).json()).authenticated)break;await new Promise(r=>setTimeout(r,200));}
 assert.equal((await(await context.request.get(app+'/auth/session')).json()).authenticated,false);
 mark('real Keycloak signed backchannel revocation removes BFF session');
 const result={result:'passed',testedAt:new Date().toISOString(),baseOrigin:app,virtualAuthenticator:true,physicalAuthenticatorQualified:false,assertionCount:assertions,checks:passed};
 fs.writeFileSync('.local/auth-e2e-result.json',JSON.stringify(result,null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify(result));
} catch(error) {
 const message=String(error?.message||error).replace(/https?:\/\/[^\s"'<>]+/g,'[URL withheld]');
 console.error(JSON.stringify({result:'failed',stage,message,checksPassed:passed}));
 if(page)console.error('Visible page: '+(await page.locator('body').innerText().catch(()=>'' )).slice(0,900).replace(/https?:\/\/[^\s"'<>]+/g,'[URL withheld]'));
 process.exitCode=1;
} finally {
 await browser?.close();
 try{helper('delete');}catch{console.error('Synthetic cleanup requires operator follow-up; private record retained.');}
}

