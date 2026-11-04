import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {secretNames} from '../infra/secrets/spec.mjs';

export const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const project='avaz-lan';
const localImages={api:'avaz-lan-api:local',keycloak:'avaz-lan-keycloak:local',edge:'avaz-lan-edge:local'};
function privateAddress(value){
  if(typeof value!=='string'||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value))return false;
  const parts=value.split('.');if(parts.some(part=>String(Number(part))!==part||Number(part)>255))return false;
  const [a,b]=parts.map(Number);return a===10||a===172&&b>=16&&b<=31||a===192&&b===168;
}
function hostname(value){return typeof value==='string'&&value.length<=253&&value===value.toLowerCase()&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)&&!/(?:^|\.)(?:invalid|localhost|local)$/.test(value);}
function flag(value,name){if(value!==undefined&&value!=='true'&&value!=='false')throw Error(`${name} must be true or false.`);return value==='true';}
function absoluteDirectory(value,fallback){const directory=path.resolve(projectRoot,value||fallback);if(/[\r\n\0]/.test(directory)||directory.includes(','))throw Error('Directory paths cannot contain control characters or commas.');return directory;}
function safeFile(file,max=8192){const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<1||stat.size>max)throw Error('Expected a bounded regular file: '+path.basename(file));return stat;}
function canonicalDirectory(directory){
  let ancestor=directory;const missing=[];
  for(;;){try{fs.lstatSync(ancestor);break;}catch(error){if(error.code!=='ENOENT')throw error;const parent=path.dirname(ancestor);if(parent===ancestor)throw Error('Cannot resolve LAN directory ancestry.');missing.unshift(path.basename(ancestor));ancestor=parent;}}
  const resolved=fs.realpathSync(ancestor);if(!fs.statSync(resolved).isDirectory())throw Error('LAN directory ancestry must contain directories.');
  return path.resolve(resolved,...missing);
}
function checkSecretsIsolation(secretsDir){
  const devSecrets=path.join(projectRoot,'.local/dev-secrets');
  const inside=(candidate,parent)=>candidate===parent||candidate.startsWith(parent+path.sep);
  if(inside(secretsDir,devSecrets)||inside(canonicalDirectory(secretsDir),canonicalDirectory(devSecrets)))throw Error('LAN secrets must not reuse development secrets, including through a directory alias.');
}

/** Shared with LAN operator tooling. Importing this module performs no actions. */
export function loadLanConfiguration(envFile, suppliedEnv=process.env){
  let values={...suppliedEnv};
  if(envFile){const file=path.resolve(projectRoot,envFile);safeFile(file,16384);values={...values,...parseEnv(fs.readFileSync(file,'utf8'))};}
  const bindIP=values.LAN_BIND_IP,appHost=values.APP_HOST||'aac.home.arpa',loginHost=values.LOGIN_HOST||'login.aac.home.arpa';
  if(!privateAddress(bindIP))throw Error('LAN_BIND_IP must be an explicit canonical RFC1918 IPv4 address on the server (10/8, 172.16/12 or 192.168/16).');
  if(!hostname(appHost)||!hostname(loginHost)||appHost===loginHost)throw Error('APP_HOST and LOGIN_HOST must be distinct lowercase DNS hostnames, without schemes, ports, wildcards, IP literals or .local/.localhost/.invalid suffixes.');
  const secretsDir=absoluteDirectory(values.LAN_SECRETS_DIR,'.local/lan-secrets'),certsDir=absoluteDirectory(values.LAN_CERTS_DIR,'.local/lan-certs');
  checkSecretsIsolation(secretsDir);
  const tlsMode=values.LAN_TLS_MODE||'internal';if(!['internal','provided'].includes(tlsMode))throw Error('LAN_TLS_MODE must be internal or provided.');
  const bootstrap=flag(values.LAN_BOOTSTRAP_ADMIN,'LAN_BOOTSTRAP_ADMIN'),ipRedirect=flag(values.LAN_IP_REDIRECT,'LAN_IP_REDIRECT');
  const images={};for(const [name,fallback]of Object.entries(localImages)){const image=values[`LAN_${name.toUpperCase()}_IMAGE`]||fallback;if(image!==fallback&&!/^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(image))throw Error(`LAN_${name.toUpperCase()}_IMAGE must be its named local build or an immutable image digest.`);images[name]=image;}
  const tlsArguments=tlsMode==='internal'?'internal':'/run/certs/server.crt /run/certs/server.key';
  if(values.LAN_TLS_ARGUMENTS!==undefined&&values.LAN_TLS_ARGUMENTS!==tlsArguments)throw Error('LAN_TLS_ARGUMENTS is generated from LAN_TLS_MODE and cannot contain arbitrary Caddy directives.');
  return{bindIP,appHost,loginHost,secretsDir,certsDir,tlsMode,tlsArguments,bootstrap,ipRedirect,images,envFile,environment:{LAN_BIND_IP:bindIP,APP_HOST:appHost,LOGIN_HOST:loginHost,LAN_SECRETS_DIR:secretsDir,LAN_CERTS_DIR:certsDir,LAN_TLS_MODE:tlsMode,LAN_TLS_ARGUMENTS:tlsArguments,LAN_BOOTSTRAP_ADMIN:String(bootstrap),LAN_IP_REDIRECT:String(ipRedirect),LAN_API_IMAGE:images.api,LAN_KEYCLOAK_IMAGE:images.keycloak,LAN_EDGE_IMAGE:images.edge,KEYCLOAK_LIFECYCLE_POLICY_VERIFIED:'false'}};
}
export function assertLocalDocker(env=process.env){
  if(env.DOCKER_HOST&&!env.DOCKER_HOST.startsWith('unix:///'))throw Error('LAN setup requires a local Unix Docker endpoint; remote TCP/SSH Docker hosts are refused.');
  if(env.DOCKER_HOST&&!env.DOCKER_CONTEXT)return;
  const metadata=args=>{const result=spawnSync('docker',args,{cwd:projectRoot,env,shell:false,encoding:'utf8',maxBuffer:65536});if(result.error||result.status!==0)throw Error('Cannot verify the local Docker context.');return result.stdout.trim();};
  const context=env.DOCKER_CONTEXT||metadata(['context','show']);if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(context))throw Error('Invalid Docker context name.');
  const endpoint=JSON.parse(metadata(['context','inspect',context,'--format','{{json .Endpoints.docker.Host}}']));
  if(typeof endpoint!=='string'||!endpoint.startsWith('unix:///'))throw Error('LAN setup refuses a remote Docker context; select the local Unix daemon explicitly.');
}
function run(exe,args,{capture=false,env=process.env}={}){if(exe==='docker')assertLocalDocker(env);const result=spawnSync(exe,args,{cwd:projectRoot,env,shell:false,encoding:'utf8',stdio:capture?['ignore','pipe','pipe']:'inherit',maxBuffer:8*1024*1024});if(result.error)throw result.error;if(result.status!==0)throw Error(`${path.basename(exe)} ${args[0]??''} failed (${result.status}).${capture?' '+String(result.stderr).slice(0,1500):''}`);return result.stdout??'';}
function environment(config){return{...process.env,...config.environment};}
function composeArgs(){return['compose','--project-name',project,'--file','compose.lan.yaml','--env-file','/dev/null','--profile','enrollment'];}
function checkSecrets(config){checkSecretsIsolation(config.secretsDir);const directory=fs.lstatSync(config.secretsDir);if(!directory.isDirectory()||directory.isSymbolicLink()||directory.mode&0o077)throw Error('LAN secrets require a private real directory (mode0700).');for(const name of secretNames){const stat=safeFile(path.join(config.secretsDir,name));if((stat.mode&0o077)!==0)throw Error('LAN secret files must have mode0600: '+name);}}
function checkCertificate(config){
  if(config.tlsMode!=='provided')return;
  const certPath=path.join(config.certsDir,'server.crt'),keyPath=path.join(config.certsDir,'server.key');safeFile(certPath,128*1024);const stat=safeFile(keyPath,16384);
  if(stat.mode&0o007||stat.mode&0o020)throw Error('The supplied TLS key must not be writable by group or accessible to others. Use0400/0440 for container UID/GID1000.');
  const certificate=new crypto.X509Certificate(fs.readFileSync(certPath));
  if(!certificate.checkHost(config.appHost,{subject:'never'})||!certificate.checkHost(config.loginHost,{subject:'never'}))throw Error('The supplied certificate must cover both configured DNS hostnames in its SAN extension.');
  if(Date.now()<Date.parse(certificate.validFrom)||Date.now()>=Date.parse(certificate.validTo))throw Error('The supplied TLS certificate is not currently valid.');
  if(!certificate.publicKey.equals(crypto.createPublicKey(crypto.createPrivateKey(fs.readFileSync(keyPath)))))throw Error('The supplied TLS certificate and private key do not match.');
}
function checkCompose(config){
  const model=JSON.parse(run('docker',[...composeArgs(),'config','--format','json'],{capture:true,env:environment(config)}));
  if(model.name!==project)throw Error('LAN project isolation failed.');
  for(const [name,service]of Object.entries(model.services)){
    if(name!=='edge'&&(service.ports?.length||service.network_mode==='host'))throw Error('Only the LAN edge may publish ports.');
    if(service.privileged||service.read_only!==true||!service.cap_drop?.includes('ALL'))throw Error('LAN service hardening is missing: '+name);
  }
  const ports=model.services.edge.ports??[];
  if(ports.length!==2||!ports.some(p=>p.host_ip===config.bindIP&&String(p.published)==='80'&&p.target===8080)||!ports.some(p=>p.host_ip===config.bindIP&&String(p.published)==='443'&&p.target===8443))throw Error('LAN edge must bind only the selected interface on TCP80/443.');
  if(model.networks.database.internal!==true||model.networks.identity.internal!==true)throw Error('Database and identity networks must remain private.');
  if(Object.values(model.volumes).some(volume=>volume.external||!volume.name?.startsWith('avaz-lan_')))throw Error('LAN volumes must not reuse another deployment.');
  return model;
}
function initialize(config){
  checkSecretsIsolation(config.secretsDir);
  for(const directory of [path.join(projectRoot,'.local'),config.secretsDir,config.certsDir]){if(fs.existsSync(directory)&&(!fs.lstatSync(directory).isDirectory()||fs.lstatSync(directory).isSymbolicLink()))throw Error('LAN directories must not be symlinks.');fs.mkdirSync(directory,{recursive:true,mode:0o700});fs.chmodSync(directory,0o700);}
  checkSecretsIsolation(config.secretsDir);
  function ensure(name,create){const file=path.join(config.secretsDir,name);if(fs.existsSync(file)){const stat=safeFile(file);if(stat.mode&0o077)throw Error('Existing LAN secrets must already be private.');const value=fs.readFileSync(file,'utf8').trim();if(value.length<16||/[\r\n]/.test(value))throw Error('Invalid existing LAN secret: '+name);return value;}const value=create();fs.writeFileSync(file,value+'\n',{flag:'wx',mode:0o600});return value;}
  const values={};for(const name of secretNames.filter(name=>!name.endsWith('_url')))values[name]=ensure(name,()=>crypto.randomBytes(32).toString(name==='session_encryption_key'?'base64':'hex'));
  for(const [name,role,password]of [['app_database_url','avaz_app','app_password'],['app_migration_url','avaz_migrator','app_migration_password']]){const expected=`postgresql://${role}:${encodeURIComponent(values[password])}@postgres:5432/avaz`;if(ensure(name,()=>expected)!==expected)throw Error('Existing LAN database credentials need explicit reconciliation.');}
  const file=path.join(projectRoot,'.local/lan.env');
  if(!fs.existsSync(file))fs.writeFileSync(file,Object.entries(config.environment).filter(([name])=>!['LAN_TLS_ARGUMENTS','KEYCLOAK_LIFECYCLE_POLICY_VERIFIED'].includes(name)).map(([name,value])=>`${name}=${JSON.stringify(value)}`).join('\n')+'\n',{flag:'wx',mode:0o600});
  console.log('LAN secrets initialized separately; existing values retained and withheld. Review .local/lan.env before deployment.');
}
function validateCaddy(config){
  checkCertificate(config);
  const image=process.env.LAN_VALIDATION_IMAGE||config.images.edge;
  if(image!==localImages.edge&&image!=='avaz-react-edge:local'&&!/^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(image))throw Error('Use a reviewed local edge image or immutable digest for Caddy validation.');
  run('docker',['image','inspect',image,'--format','{{.Id}}'],{capture:true});
  const args=['run','--rm','--pull','never','--network','none','--read-only','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges:true','--pids-limit','128','--memory','256m','--tmpfs','/tmp:uid=1000,gid=1000','--tmpfs','/data:uid=1000,gid=1000','--tmpfs','/config:uid=1000,gid=1000','--mount',`type=bind,src=${path.join(projectRoot,'infra/edge/Caddyfile.lan')},dst=/etc/caddy/Caddyfile,readonly`];
  for(const [name,value]of Object.entries({APP_HOST:config.appHost,LOGIN_HOST:config.loginHost,LAN_BIND_IP:config.bindIP,LAN_TLS_ARGUMENTS:config.tlsArguments,LAN_IP_REDIRECT:String(config.ipRedirect)}))args.push('--env',`${name}=${value}`);
  if(config.tlsMode==='provided')args.push('--mount',`type=bind,src=${config.certsDir},dst=/run/certs,readonly`);
  run('docker',[...args,'--entrypoint','caddy',image,'validate','--config','/etc/caddy/Caddyfile','--adapter','caddyfile']);
  console.log('Caddy configuration validated in an isolated temporary container: no network, host ports, persistent CA or trust-store changes.');
}
function exportRoot(config){
  if(config.tlsMode!=='internal')throw Error('Provided-certificate mode uses your organization’s public CA root; this helper exports only Caddy’s internal root certificate.');
  const pem=run('docker',[...composeArgs(),'exec','-T','edge','cat','/data/caddy/pki/authorities/local/root.crt'],{capture:true,env:environment(config)});
  if(pem.length>16384||/PRIVATE KEY/.test(pem))throw Error('Unexpected CA export content.');const certificate=new crypto.X509Certificate(pem);if(!certificate.ca)throw Error('The exported certificate is not a CA certificate.');
  const directory=path.join(projectRoot,'.local/lan-trust');fs.mkdirSync(directory,{recursive:true,mode:0o700});if(fs.lstatSync(directory).isSymbolicLink())throw Error('Unsafe trust export directory.');
  const file=path.join(directory,'root.crt');if(fs.existsSync(file))throw Error('The public root certificate already exists. Compare its fingerprint deliberately before replacing it.');
  fs.writeFileSync(file,pem,{flag:'wx',mode:0o644});console.log(`Public CA root exported to ${file}\nSHA256 fingerprint: ${certificate.fingerprint256}\nNo CA private key was read or exported. Trust this certificate only after verifying the server fingerprint.`);
}
export function main(args=process.argv.slice(2)){
  const [command,...rest]=args;if(rest.length&&!(rest.length===2&&rest[0]==='--env-file'))throw Error('Use a command with optional --env-file PATH.');
  const config=loadLanConfiguration(rest[1]);
  if(command==='init'){initialize(config);return;}
  if(command==='config'){checkCompose(config);checkCertificate(config);console.log(`Validated private-LAN configuration: ${config.bindIP}:80/443 → https://${config.appHost}, https://${config.loginHost}; project ${project}. No services started.`);return;}
  if(command==='validate'){checkCompose(config);validateCaddy(config);return;}
  if(command==='export-root'){exportRoot(config);return;}
  if(command==='activate-identity'){
    checkCompose(config);checkSecrets(config);
    run(process.execPath,['infra/keycloak/configure-lifecycle.mjs','verify','--lan',...(config.envFile?['--env-file',config.envFile]:[])],{env:environment(config)});
    run('docker',[...composeArgs(),'up','--detach','--no-deps','--no-build','--pull','never','--wait','api'],{env:{...environment(config),KEYCLOAK_LIFECYCLE_POLICY_VERIFIED:'true'}});
    console.log('Identity lifecycle enabled only after a successful live LAN policy verification.');return;
  }
  const actions={build:['build'],up:['up','--detach','--no-build','--pull','never','--wait','--wait-timeout','360'],down:['down','--remove-orphans'],status:['ps'],logs:['logs','--tail','100']};
  if(!Object.hasOwn(actions,command))throw Error('Use init, config, validate, build, up, down, status, logs, export-root or activate-identity. This helper never removes volumes.');
  checkCompose(config);
  if(command==='up'){if(!Object.values(os.networkInterfaces()).flat().some(item=>item&&item.family==='IPv4'&&!item.internal&&item.address===config.bindIP))throw Error('LAN_BIND_IP is not assigned to a non-loopback interface on this server.');checkSecrets(config);checkCertificate(config);validateCaddy(config);console.log('Starting explicit private-LAN deployment; account lifecycle remains disabled until verified by LAN operator tooling.');}
  if(command==='build'&&Object.entries(config.images).some(([name,image])=>image!==localImages[name]))throw Error('Promoted digest images are not rebuilt. Use local image names to build, or provision reviewed digest images separately.');
  run('docker',[...composeArgs(),...actions[command]],{env:environment(config)});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{main();}catch(error){console.error(error instanceof Error?error.message:'LAN operation failed.');process.exitCode=1;}}
