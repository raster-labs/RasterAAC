import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const operatorImage='node:26.13.0-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9';
export async function lanConfiguration(envFile){const{loadLanConfiguration}=await import('../../scripts/lan-stack.mjs');return loadLanConfiguration(envFile);}
function docker(args,input){const result=spawnSync('docker',args,{cwd:root,input,encoding:'utf8',shell:false,timeout:30000,maxBuffer:2*1024*1024});if(result.error||result.status!==0)throw new Error('LAN operator Docker operation failed; command output and sensitive values withheld');return result.stdout;}
export function validateLanRuntime(context,container,network,configuration,service='keycloak',dockerHost=process.env.DOCKER_HOST){
 if(!context?.Endpoints?.docker?.Host?.startsWith('unix://')||dockerHost&&!dockerHost.startsWith('unix://'))throw new Error('LAN operator requires a local Unix Docker endpoint');
 const labels=container?.Config?.Labels;if(labels?.['com.docker.compose.project']!=='avaz-lan'||labels?.['com.docker.compose.service']!==service||path.resolve(labels?.['com.docker.compose.project.working_dir']??'')!==root||!container?.State?.Running)throw new Error('LAN container does not belong to this workspace');
 if(!network?.Internal||network?.Name!=='avaz-lan_identity'||network?.Labels?.['com.docker.compose.project']!=='avaz-lan'||!container.NetworkSettings?.Networks?.[network.Name])throw new Error('LAN identity network is not isolated');
 if(Object.values(container.NetworkSettings?.Ports??{}).some(value=>Array.isArray(value)&&value.length))throw new Error('LAN identity administration/capture must have no published ports');
 const env=Object.fromEntries((container.Config.Env??[]).map(value=>{const at=value.indexOf('=');return[value.slice(0,at),value.slice(at+1)];}));
 if(service==='keycloak'&&env.KC_HOSTNAME!==`https://${configuration.loginHost}`)throw new Error('LAN identity hostname does not match the selected configuration');
 if(service==='mail-sink'&&env.SMTP_CAPTURE_ALLOWED_DOMAINS!==configuration.loginHost)throw new Error('LAN capture recipient domain does not match the selected configuration');
}
export function validateIdentityPath(value,bootstrapAdministration=false){if(typeof value!=='string'||value.length>4096||!(/^\/(?:admin\/realms\/avaz(?:\/|\?|$)|realms\/(?:avaz|master)\/)/.test(value)||value==='/admin/realms/master/users?max=1'||bootstrapAdministration&&/^\/admin\/realms\/master\/users(?:\/|\?|$)/.test(value))||value.includes('\\')||/[\r\n#]/.test(value)||value.split('?')[0].split('/').some(x=>x==='.'||x==='..'||/%2e|%2f|%5c/i.test(x)))throw new Error('Unsupported LAN identity route');return value;}
export async function lanTransport(envFile,{bootstrapAdministration=false}={}){
 const configuration=await lanConfiguration(envFile);
 const {assertLocalDocker}=await import('../../scripts/lan-stack.mjs');assertLocalDocker();
 const stat=fs.lstatSync(configuration.secretsDir);if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)throw new Error('LAN secrets require a private real directory');
 const real=fs.realpathSync(configuration.secretsDir),dev=path.join(root,'.local/dev-secrets');if(fs.existsSync(dev)){const existing=fs.realpathSync(dev);if(real===existing||real.startsWith(existing+path.sep))throw new Error('LAN operator must not reuse development credentials');}
 const context=JSON.parse(docker(['context','inspect']))[0],network=JSON.parse(docker(['network','inspect','avaz-lan_identity']))[0];
 const inspect=service=>{const container=JSON.parse(docker(['inspect','avaz-lan-'+service+'-1']))[0];validateLanRuntime(context,container,network,configuration,service);return container;};inspect('keycloak');
 const identityFetch=async(relative,options={})=>{
  validateIdentityPath(relative,bootstrapAdministration);const method=options.method??'GET';if(!['GET','POST','PUT','DELETE'].includes(method))throw new Error('Unsupported identity request method');
  const program=String.raw`import fs from 'node:fs';const input=JSON.parse(fs.readFileSync(0,'utf8'));try{const r=await fetch('http://keycloak:8080'+input.path,{method:input.method,headers:input.headers,body:input.body??undefined,redirect:'error',signal:AbortSignal.timeout(15000)});const reader=r.body?.getReader();let size=0,chunks=[];if(reader)for(;;){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1048576){await reader.cancel();throw new Error('Response limit');}chunks.push(Buffer.from(value));}const headers={};for(const name of ['content-type','location'])if(r.headers.has(name))headers[name]=r.headers.get(name);process.stdout.write(JSON.stringify({status:r.status,headers,body:Buffer.concat(chunks).toString('utf8')}));}catch{process.stderr.write('Bounded identity request failed');process.exitCode=1;}`;
  const name='avaz-lan-operator-'+randomUUID();
  const input=JSON.stringify({path:relative,method,headers:options.headers??{},body:options.body===undefined?undefined:String(options.body)});if(Buffer.byteLength(input)>1024*1024)throw new Error('Identity request exceeds limit');
  let output;try{output=docker(['run','--rm','--pull','never','-i','--name',name,'--label','com.avaz.operator=lan','--network',network.Id,'--read-only','--user','65532:65532','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','64','--memory','128m','--cpus','0.5','--log-driver','none',operatorImage,'node','--input-type=module','-e',program],input);}finally{
   // The exact generated one-shot name is the only cleanup target; no project/volume removal occurs.
   spawnSync('docker',['rm','--force',name],{cwd:root,stdio:'ignore',shell:false,timeout:5000});
  }
  const result=JSON.parse(output);return new Response(result.status===204?null:result.body,{status:result.status,headers:result.headers});
 };
 const capture={assertAvailable(){inspect('mail-sink');},read(email){const container=inspect('mail-sink');const program="const fs=require('node:fs');const email=JSON.parse(fs.readFileSync(0,'utf8')).email;for(const name of fs.readdirSync('/mail').sort().reverse()){if(!name.endsWith('.eml'))continue;const stat=fs.statSync('/mail/'+name);if(stat.size>262144)continue;const text=fs.readFileSync('/mail/'+name,'utf8');if(text.includes(email)){process.stdout.write(text);process.exit(0);}}";return docker(['exec','-i',container.Id,'node','-e',program],JSON.stringify({email}));}};
 return{configuration,identityFetch,capture};
}
