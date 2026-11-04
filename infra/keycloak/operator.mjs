import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export function privateFile(file){const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||(s.mode&0o077)!==0||s.size<8||s.size>8192)throw new Error('Operator credential file must be a private regular file');return fs.readFileSync(file,'utf8').trim();}
export async function operator(issuer,options={}){
 if(options.lan&&(process.env.KEYCLOAK_OPERATOR_CLIENT_ID||process.env.KEYCLOAK_OPERATOR_SECRET_FILE))throw new Error('LAN mode uses its isolated operator secret; unset external operator credential variables');
 const lan=options.lan?await(await import('./lan-operator.mjs')).lanTransport(options.envFile,{bootstrapAdministration:!!options.retireBootstrap}):undefined;
 const expectedIssuer=lan?`https://${lan.configuration.loginHost}/realms/avaz`:'http://localhost:8180/realms/avaz';
 issuer??=expectedIssuer;if(lan&&issuer!==expectedIssuer)throw new Error('LAN issuer must match the selected private DNS configuration');
 const url=new URL(issuer);if(url.username||url.password||url.search||url.hash||!url.pathname.match(/^\/realms\/[a-zA-Z0-9_-]+$/)||url.protocol!=='https:'&&!(url.origin==='http://localhost:8180'&&url.pathname==='/realms/avaz'))throw new Error('Unsupported operator identity endpoint');
 const local=!lan&&url.origin==='http://localhost:8180';const realm=url.pathname.split('/').at(-1);
 const secretsDir=lan?lan.configuration.secretsDir:path.join(root,'.local/dev-secrets');
 const identityFetch=lan?.identityFetch??((relative,init)=>fetch(new URL(relative,url.origin),init));
 let credentials,tokenRealm;
 if(process.env.KEYCLOAK_OPERATOR_CLIENT_ID&&process.env.KEYCLOAK_OPERATOR_SECRET_FILE){credentials={grant_type:'client_credentials',client_id:process.env.KEYCLOAK_OPERATOR_CLIENT_ID,client_secret:privateFile(process.env.KEYCLOAK_OPERATOR_SECRET_FILE)};tokenRealm=realm;}
 else if(lan&&!options.bootstrap&&fs.existsSync(path.join(secretsDir,'identity_operator_client_secret'))){credentials={grant_type:'client_credentials',client_id:'avaz-operator',client_secret:privateFile(path.join(secretsDir,'identity_operator_client_secret'))};tokenRealm=realm;}
 else if(local||lan){credentials={grant_type:'password',client_id:'admin-cli',username:'local-admin',password:privateFile(path.join(secretsDir,'keycloak_admin_password'))};tokenRealm='master';}
 else throw new Error('A separately authorized operator service credential is required');
 const response=await identityFetch(`/realms/${tokenRealm}/protocol/openid-connect/token`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(credentials)});
 if(!response.ok)throw new Error('Operator authentication failed');const value=await response.json();if(typeof value.access_token!=='string')throw new Error('Invalid operator authentication response');
 const admin=async(route,method='GET',body)=>{const r=await identityFetch(`/admin/realms/${realm}/${route}`,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+value.access_token,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw new Error('Operator action failed: HTTP '+r.status);return r;};
 const bootstrapAdmin=options.retireBootstrap&&options.bootstrap&&lan?async(route,method='GET',body)=>identityFetch(`/admin/realms/master/${route}`,{method,headers:{authorization:'Bearer '+value.access_token,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}):undefined;
 return{admin,bootstrapAdmin,local,lan:!!lan,configuration:lan?.configuration,capture:lan?.capture,secretsDir,identityFetch,issuer:url.href,origin:url.origin,realm};
}
