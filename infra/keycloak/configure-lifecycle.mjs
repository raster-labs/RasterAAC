import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {operator,privateFile,root} from './operator.mjs';
const args=process.argv.slice(2),mode=args.shift()??'plan';let lan=false,envFile;
for(let i=0;i<args.length;i++){if(args[i]==='--lan')lan=true;else if(args[i]==='--env-file'&&args[i+1])envFile=args[++i];else throw new Error('Unsupported policy argument');}
if(envFile&&!lan)throw new Error('--env-file requires explicit --lan mode');
if(!['plan','apply','verify'].includes(mode))throw new Error('Use plan, apply or verify');
if(mode==='plan'){if(lan)await(await import('./lan-operator.mjs')).lanConfiguration(envFile);console.log('Identity policy: disable public registration, password reset, account self-service and credential-removal AIA; provision avaz-lifecycle with isolated-realm manage-users only. No changes made.');process.exit(0);}
try{
 const{admin,issuer,identityFetch,secretsDir}=await operator(undefined,{lan,envFile});const secret=privateFile(path.join(secretsDir,'identity_lifecycle_client_secret'));
 const source=JSON.parse(fs.readFileSync(path.join(root,'infra/keycloak/avaz-realm.json'),'utf8'));
 async function client(id){const list=await(await admin('clients?clientId='+encodeURIComponent(id))).json();if(list.length!==1)throw new Error('Expected identity client is absent or ambiguous');return list[0];}
 let lifecycle;try{lifecycle=await client('avaz-lifecycle');}catch{if(mode!=='apply')throw new Error('Lifecycle client has not been provisioned');}
 if(mode==='apply'){
  await admin('','PUT',{registrationAllowed:false,resetPasswordAllowed:false});
  for(const id of ['account','account-console']){const c=await client(id);await admin('clients/'+c.id,'PUT',{...c,enabled:false});}
  let actions=await(await admin('authentication/required-actions')).json();
  if(!actions.some(action=>action.alias==='VERIFY_EMAIL')){await admin('authentication/register-required-action','POST',{providerId:'VERIFY_EMAIL',name:'Verify Email'});actions=await(await admin('authentication/required-actions')).json();}
  for(const action of actions){const allowed=['webauthn-register-passwordless','VERIFY_EMAIL','UPDATE_PROFILE','VERIFY_PROFILE','TERMS_AND_CONDITIONS'].includes(action.alias);await admin('authentication/required-actions/'+encodeURIComponent(action.alias),'PUT',{...action,enabled:allowed,defaultAction:false});}
  const configuration={...source.clients.find(c=>c.clientId==='avaz-lifecycle'),secret};
  if(lifecycle)await admin('clients/'+lifecycle.id,'PUT',{...lifecycle,...configuration});else await admin('clients','POST',configuration);lifecycle=await client('avaz-lifecycle');
  const service=await(await admin('clients/'+lifecycle.id+'/service-account-user')).json();const management=await client('realm-management');
  const role=await(await admin('clients/'+management.id+'/roles/manage-users')).json();
  const mappings=await(await admin('users/'+service.id+'/role-mappings/clients/'+management.id)).json();if(mappings.length)await admin('users/'+service.id+'/role-mappings/clients/'+management.id,'DELETE',mappings);await admin('users/'+service.id+'/role-mappings/clients/'+management.id,'POST',[role]);
  const scopes=await(await admin('clients/'+lifecycle.id+'/scope-mappings/clients/'+management.id)).json();if(scopes.length)await admin('clients/'+lifecycle.id+'/scope-mappings/clients/'+management.id,'DELETE',scopes);await admin('clients/'+lifecycle.id+'/scope-mappings/clients/'+management.id,'POST',[role]);
  // Policy closure also invalidates any earlier self-service browser sessions in this isolated realm.
  await admin('logout-all','POST');
 }
 const realm=await(await admin('')).json(),actions=await(await admin('authentication/required-actions')).json();
 if(realm.registrationAllowed||realm.resetPasswordAllowed||realm.browserFlow!=='avaz-passkey-browser'||realm.webAuthnPolicyPasswordlessUserVerificationRequirement!=='required'||realm.webAuthnPolicyPasswordlessResidentKey!=='required')throw new Error('Passkey-only realm policy is not verified');
 for(const id of ['account','account-console'])if((await client(id)).enabled)throw new Error('Alternate self-service client remains enabled');
 for(const alias of ['delete_credential','UPDATE_PASSWORD','CONFIGURE_TOTP','webauthn-register'])if(actions.some(x=>x.alias===alias&&x.enabled))throw new Error('Alternate credential action remains enabled');
 for(const alias of ['webauthn-register-passwordless','VERIFY_EMAIL'])if(!actions.some(x=>x.alias===alias&&x.enabled))throw new Error('Required enrollment action is not available');
 const response=await identityFetch('/realms/avaz/protocol/openid-connect/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:'avaz-lifecycle',client_secret:secret}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Lifecycle service authentication failed');const token=(await response.json()).access_token;
 // This inspects a token just returned by the configured local server, never an untrusted identity assertion.
 const roles=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).resource_access?.['realm-management']?.roles??[];
 if(roles.length!==1||roles[0]!=='manage-users')throw new Error('Unexpected lifecycle role scope');
 const request=route=>identityFetch(`/admin/realms/avaz/${route}`,{headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});
 if((await request('users?max=1')).status!==200||(await request('clients')).status!==403)throw new Error('Lifecycle permission boundary probe failed');
 const record={verified:true,testedAt:new Date().toISOString(),issuer,clientId:'avaz-lifecycle',roleScope:['manage-users'],alternateSelfServiceDisabled:true,realmsManaged:['avaz'],realmSourceSha256:createHash('sha256').update(fs.readFileSync(path.join(root,'infra/keycloak/avaz-realm.json'))).digest('hex')};
 const file=path.join(root,lan?'.local/lan-lifecycle-policy.json':'.local/lifecycle-policy.json');if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw new Error('Unsafe policy evidence destination');fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(record));
}catch(error){console.error(JSON.stringify({verified:false,error:error instanceof Error?error.message:'Policy verification failed'}));process.exitCode=1;}
