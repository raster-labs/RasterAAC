import assert from 'node:assert/strict';
export const operatorRoles=['manage-clients','manage-realm','manage-users'];
export const operatorClientId='avaz-operator';
export async function provisionOperator({admin,identityFetch,realm='avaz'},secret){
 const client=async id=>{const list=await(await admin('clients?clientId='+encodeURIComponent(id))).json();if(list.length>1)throw new Error('Ambiguous operator client');return list[0];};
 let existing=await client(operatorClientId);
 const configuration={clientId:operatorClientId,name:'Private host operator',enabled:true,protocol:'openid-connect',publicClient:false,clientAuthenticatorType:'client-secret',secret,standardFlowEnabled:false,implicitFlowEnabled:false,directAccessGrantsEnabled:false,serviceAccountsEnabled:true,fullScopeAllowed:false,defaultClientScopes:['roles'],optionalClientScopes:[],attributes:{'access.token.lifespan':'60'}};
 if(existing)await admin('clients/'+existing.id,'PUT',{...existing,...configuration});else await admin('clients','POST',configuration);existing=await client(operatorClientId);if(!existing)throw new Error('Operator client initialization failed');
 const service=await(await admin('clients/'+existing.id+'/service-account-user')).json(),management=await client('realm-management');if(!service.id||!management?.id)throw new Error('Operator role boundary is unavailable');
 const roles=[];for(const name of operatorRoles)roles.push(await(await admin('clients/'+management.id+'/roles/'+name)).json());
 for(const route of ['users/'+service.id+'/role-mappings/clients/'+management.id,'clients/'+existing.id+'/scope-mappings/clients/'+management.id]){const old=await(await admin(route)).json();if(old.length)await admin(route,'DELETE',old);await admin(route,'POST',roles);}
 return verifyOperator({identityFetch,realm},secret);
}
export async function verifyOperator({identityFetch,realm='avaz'},secret){
 const r=await identityFetch('/realms/'+realm+'/protocol/openid-connect/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:operatorClientId,client_secret:secret})});if(!r.ok)throw new Error('Realm operator authentication failed');const token=(await r.json()).access_token;
 if(typeof token!=='string')throw new Error('Invalid operator token response');const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());assert.deepEqual((claims.resource_access?.['realm-management']?.roles??[]).sort(),operatorRoles);if(claims.resource_access?.['master-realm'])throw new Error('Unexpected master-realm authority');
 for(const route of ['','users?max=1','clients?max=1']){const response=await identityFetch('/admin/realms/'+realm+'/'+route,{headers:{authorization:'Bearer '+token}});if(response.status!==200)throw new Error('Realm operator capability verification failed');}
 // Test the master realm using the same server-provided operator token; never trust role names alone.
 const master=await identityFetch('/admin/realms/master/users?max=1',{headers:{authorization:'Bearer '+token}});if(master.status!==403)throw new Error('Operator master-realm boundary was not denied');
 return{verified:true,clientId:operatorClientId,realm,roles:operatorRoles,masterRealmDenied:true};
}
export async function retireBootstrap(master,verified,onDisabled=()=>{}){
 if(!verified?.verified||!verified.masterRealmDenied)throw new Error('Verify the realm operator before retiring bootstrap');
 const result=await master('users?username=local-admin&exact=true');if(!result.ok)throw new Error('Bootstrap administrator lookup failed');const users=await result.json();
 if(users.length!==1||users[0].username!=='local-admin'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(users[0].id)||users[0].attributes?.is_temporary_admin?.[0]!=='true')throw new Error('Refusing to retire a non-temporary or ambiguous administrator');
 const target='users/'+users[0].id;const disabled=await master(target,'PUT',{enabled:false});if(disabled.status!==204)throw new Error('Bootstrap disable did not complete');await onDisabled();
 const logout=await master(target+'/logout','POST');if(![204,401,403].includes(logout.status))throw new Error('Bootstrap disabled; logout requires operator follow-up');
 return{bootstrapDisabled:true,bootstrapTarget:'local-admin',logoutResult:logout.status===204?'requested':'bootstrap-token-denied'};
}
