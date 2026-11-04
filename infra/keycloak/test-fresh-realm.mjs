// Supported Admin REST import of the exact realm template into a disposable namespace.
// This verifies fresh RealmRepresentation import, not a second Docker startup or database migration.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {privateFile,root} from './operator.mjs';
import {provisionOperator} from './operator-bootstrap-policy.mjs';
const origin='http://localhost:8180',name='avaz-bootstrap-'+randomBytes(8).toString('hex');
const source=fs.readFileSync(path.join(root,'infra/keycloak/avaz-realm.json'),'utf8');
const values={AVAZ_REALM_SSL_REQUIRED:'none',AVAZ_RP_ID:'localhost',AVAZ_APP_ORIGIN:'http://localhost:8089',AVAZ_BACKCHANNEL_URL:'http://127.0.0.1:9/disposable-no-backchannel',AVAZ_SMTP_HOST:'127.0.0.1',AVAZ_SMTP_FROM:'no-reply@example.invalid',AVAZ_CLIENT_SECRET:randomBytes(32).toString('hex'),AVAZ_LIFECYCLE_SECRET:randomBytes(32).toString('hex')};
const template=JSON.parse(source.replace(/\$\{([A-Z0-9_]+)\}/g,(_,key)=>{assert.ok(Object.hasOwn(values,key),'Every template environment variable must be bound');return values[key];}));
assert.equal(template.realm,'avaz');template.realm=name;
assert.ok(!JSON.stringify(template).includes('${'),'No unresolved template placeholders');
const checks=[];let created=false,cleaned=false,token,stage='operator authentication';
const record={result:'failed',method:'POST /admin/realms with complete RealmRepresentation',identityVersion:'26.8.1',realmTemplateSha256:createHash('sha256').update(source).digest('hex'),templateChanges:['unique disposable realm name','ephemeral random BFF and lifecycle secrets','loopback non-delivery SMTP/backchannel bindings'],freshDatabaseOrDockerStartupTested:false,noExternalMessages:true,checks};
async function request(route,method='GET',body,access=token){return fetch(origin+route,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+access,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});}
async function admin(route,method='GET',body){const r=await request('/admin/realms/'+name+'/'+route,method,body);assert.ok(r.ok,'Disposable realm operation must succeed: '+r.status);return r;}
const mark=check=>{checks.push(check);console.log('PASS '+check);};
try{
 const auth=await fetch(origin+'/realms/master/protocol/openid-connect/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'password',client_id:'admin-cli',username:'local-admin',password:privateFile(path.join(root,'.local/dev-secrets/keycloak_admin_password'))})});
 assert.ok(auth.ok,'Local operator authentication');token=(await auth.json()).access_token;
 assert.equal((await request('/admin/realms/'+name)).status,404,'Disposable realm must not exist');
 stage='fresh template import';const imported=await request('/admin/realms','POST',template);assert.equal(imported.status,201,'Complete fresh realm import');created=true;mark('unmodified realm structure imports into a new isolated realm');
 stage='realm and browser policy';const realm=await(await admin('')).json();assert.equal(realm.registrationAllowed,false);assert.equal(realm.resetPasswordAllowed,false);assert.equal(realm.browserFlow,'avaz-passkey-browser');assert.equal(realm.webAuthnPolicyPasswordlessUserVerificationRequirement,'required');assert.equal(realm.webAuthnPolicyPasswordlessResidentKey,'required');
 const executions=await(await admin('authentication/flows/avaz-passkey-browser/executions')).json();assert.deepEqual(executions.map(x=>x.providerId).sort(),['auth-cookie','webauthn-authenticator-passwordless']);assert.ok(executions.every(x=>x.requirement==='ALTERNATIVE'));mark('fresh realm retains invitation-only, resident UV passkeys and no password browser fallback');
 stage='required actions';const actions=await(await admin('authentication/required-actions')).json();for(const alias of ['webauthn-register-passwordless','VERIFY_EMAIL'])assert.ok(actions.some(x=>x.alias===alias&&x.enabled),'Required enrollment action must exist: '+alias);
 for(const alias of ['delete_credential','delete_account','UPDATE_PASSWORD','CONFIGURE_TOTP','webauthn-register','CONFIGURE_RECOVERY_AUTHN_CODES'])assert.ok(actions.some(x=>x.alias===alias&&!x.enabled),'Alternate credential action disabled: '+alias);mark('initial enrollment actions enabled and alternate credential actions disabled');
 stage='client policy';const clients=await(await admin('clients')).json();const client=id=>{const c=clients.find(x=>x.clientId===id);assert.ok(c,'Expected imported client');return c;};for(const id of ['account','account-console'])assert.equal(client(id).enabled,false);
 const bff=client('avaz-bff');assert.equal(bff.publicClient,false);assert.equal(bff.standardFlowEnabled,true);assert.equal(bff.directAccessGrantsEnabled,false);assert.equal(bff.implicitFlowEnabled,false);assert.equal(bff.fullScopeAllowed,false);assert.equal(bff.attributes['pkce.code.challenge.method'],'S256');
 const scopes=await(await admin('clients/'+bff.id+'/default-client-scopes')).json();assert.ok(scopes.some(x=>x.name==='basic'));mark('confidential PKCE BFF imports required scopes and disables account self-service clients');
 stage='service account mapping';const lifecycle=client('avaz-lifecycle');assert.equal(lifecycle.serviceAccountsEnabled,true);assert.equal(lifecycle.standardFlowEnabled,false);assert.equal(lifecycle.fullScopeAllowed,false);const service=await(await admin('clients/'+lifecycle.id+'/service-account-user')).json();assert.equal(service.username,'service-account-avaz-lifecycle');assert.ok(service.id);
 const management=client('realm-management');const mappings=await(await admin('users/'+service.id+'/role-mappings/clients/'+management.id)).json();assert.deepEqual(mappings.map(x=>x.name),['manage-users']);
 const response=await fetch(origin+'/realms/'+name+'/protocol/openid-connect/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'client_credentials',client_id:'avaz-lifecycle',client_secret:values.AVAZ_LIFECYCLE_SECRET})});assert.ok(response.ok,'Fresh service-account token');const access=(await response.json()).access_token;
 const claims=JSON.parse(Buffer.from(access.split('.')[1],'base64url').toString());assert.deepEqual(claims.resource_access?.['realm-management']?.roles,['manage-users']);assert.equal((await request('/admin/realms/'+name+'/users?max=1','GET',undefined,access)).status,200);assert.equal((await request('/admin/realms/'+name+'/clients','GET',undefined,access)).status,403);assert.equal((await request('/admin/realms/avaz/users?max=1','GET',undefined,access)).status,403);mark('fresh service-account mapping allows own-realm users and denies client management and live-realm access');
 stage='realm operator bootstrap';await provisionOperator({admin,realm:name,identityFetch:(relative,init={})=>fetch(origin+relative,{...init,redirect:'error',signal:AbortSignal.timeout(15000)})},randomBytes(32).toString('hex'));mark('fresh host-operator service account has exact realm authority and no master-realm user access');
 record.result='passed';
}catch(error){record.failure={stage,message:error instanceof assert.AssertionError?error.message:String(error?.message||error).replace(/https?:\/\/\S+/g,'[URL withheld]').slice(0,300)};process.exitCode=1;
}finally{
 if(created){try{assert.match(name,/^avaz-bootstrap-[a-f0-9]{16}$/);const removed=await request('/admin/realms/'+name,'DELETE');assert.equal(removed.status,204);assert.equal((await request('/admin/realms/'+name)).status,404);cleaned=true;}catch{record.result='failed';record.cleanupRequired=true;record.disposableRealm=name;process.exitCode=1;}}
 record.disposableRealmRemoved=cleaned;record.testedAt=new Date().toISOString();const file=path.join(root,'.local/fresh-realm-validation.json');if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw new Error('Unsafe evidence path');fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(record));
}
