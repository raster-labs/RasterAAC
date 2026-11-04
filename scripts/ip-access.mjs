import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertLocalDocker} from './lan-stack.mjs';
import {assignedInterface,parsePrivateSubnet,privateIPv4,readConfiguration} from './ip-access-bridge.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const directory=path.join(root,'.local/ip-access'),configFile=path.join(directory,'config.json');
const label='com.pixie.aac.ip-access',domain=`gui/${process.getuid()}`;
const agentFile=path.join(os.homedir(),'Library/LaunchAgents',`${label}.plist`);
const compose=['compose','--project-name','pixie-ip','--file','compose.ip.yaml','--env-file','/dev/null'];
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function run(exe,args,{capture=false,allowFailure=false,env=process.env}={}){
  const result=spawnSync(exe,args,{cwd:root,env,shell:false,encoding:'utf8',stdio:capture?['ignore','pipe','pipe']:'inherit',maxBuffer:4*1024*1024});
  if(result.error||result.status!==0){if(allowFailure)return null;throw Error(`${path.basename(exe)} ${args[0]} failed (${result.status??'unavailable'}).${capture?' '+String(result.stderr).slice(0,500):''}`);}
  return capture?result.stdout:'';
}
function generatedFile(file,max=65536){
  try{const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.uid!==process.getuid()||stat.size>max)throw Error('Unsafe generated file: '+path.basename(file));}catch(error){if(error.code!=='ENOENT')throw error;}
}
function privateDirectory(dir){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const stat=fs.lstatSync(dir);if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==process.getuid()||fs.realpathSync(dir)!==dir)throw Error('Refusing an aliased deployment directory');
  fs.chmodSync(dir,0o700);
}
function environment(c){return{...process.env,PIXIE_BIND_IP:c.bindIP};}
function docker(c,args,options={}){assertLocalDocker();return run('docker',[...compose,...args],{...options,env:environment(c)});}
function config(){const c=readConfiguration();if(!assignedInterface(c.bindIP))throw Error('Configured LAN IP is not assigned to this Mac');return c;}
function ownedAgent(){
  if(!fs.existsSync(agentFile))return false;
  const stat=fs.lstatSync(agentFile);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.uid!==process.getuid()||stat.size>16384)throw Error('Unexpected LaunchAgent file');
  const value=JSON.parse(run('plutil',['-convert','json','-o','-',agentFile],{capture:true}));
  if(value.Label!==label||value.Program!==undefined||value.ProgramArguments?.length!==2||value.ProgramArguments[0]!==process.execPath||value.ProgramArguments[1]!==path.join(root,'scripts/ip-access-bridge.mjs')||value.WorkingDirectory!==root)throw Error('LaunchAgent label belongs to a different application');
  return true;
}
function stopAgent(remove=false){if(ownedAgent()){if(run('launchctl',['print',`${domain}/${label}`],{capture:true,allowFailure:true})!==null)run('launchctl',['bootout',`${domain}/${label}`],{capture:true});if(remove)fs.unlinkSync(agentFile);}}
function installAgent(){
  ownedAgent();fs.mkdirSync(path.dirname(agentFile),{recursive:true});
  const log=path.join(directory,'bridge.log');generatedFile(log,16*1024*1024);fs.closeSync(fs.openSync(log,'a',0o600));fs.chmodSync(log,0o600);
  const args=[process.execPath,path.join(root,'scripts/ip-access-bridge.mjs')];
  const plist=`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${args.map(a=>`<string>${xml(a)}</string>`).join('')}</array><key>EnvironmentVariables</key><dict><key>NODE_OPTIONS</key><string>--max-old-space-size=96</string></dict><key>WorkingDirectory</key><string>${xml(root)}</string><key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>30</integer><key>StandardOutPath</key><string>${xml(log)}</string><key>StandardErrorPath</key><string>${xml(log)}</string></dict></plist>\n`;
  const loaded=run('launchctl',['print',`${domain}/${label}`],{capture:true,allowFailure:true})!==null;
  if(loaded){
    if(fs.readFileSync(agentFile,'utf8')!==plist)throw Error('Owned LaunchAgent settings changed; stop before replacing them');
    // launchd bootout/bootstrap has a teardown race. Restart an unchanged owned
    // definition atomically; the new process reads the current bridge source.
    run('launchctl',['kickstart','-k',`${domain}/${label}`]);return;
  }
  fs.writeFileSync(agentFile,plist,{mode:0o600});fs.chmodSync(agentFile,0o600);
  run('plutil',['-lint',agentFile]);run('launchctl',['bootstrap',domain,agentFile]);
}
function exportPublicCertificate(c){
  const pem=docker(c,['exec','-T','edge','cat','/data/caddy/pki/authorities/local/root.crt'],{capture:true});
  if(pem.length>16384||pem.includes('PRIVATE KEY'))throw Error('Unexpected public root export');
  const cert=new crypto.X509Certificate(pem);if(!cert.ca)throw Error('Expected a public CA root');
  const publicDir=path.join(directory,'public');fs.mkdirSync(publicDir,{recursive:true,mode:0o755});
  const publicStat=fs.lstatSync(publicDir);if(!publicStat.isDirectory()||publicStat.isSymbolicLink()||publicStat.uid!==process.getuid()||fs.realpathSync(publicDir)!==publicDir)throw Error('Refusing aliased public directory');
  const file=path.join(publicDir,'pixie-root.crt');generatedFile(file,16384);generatedFile(path.join(publicDir,'index.html'));
  if(fs.existsSync(file)){const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||fs.readFileSync(file,'utf8')!==pem)throw Error('Existing root differs: deliberate trust rotation is required');}
  else fs.writeFileSync(file,pem,{flag:'wx',mode:0o644});
  const app=`https://${c.bindIP}:${c.httpsPort}`,fingerprint=cert.fingerprint256;
  fs.writeFileSync(path.join(publicDir,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>PIXIE — Device setup</title><style>body{font:17px/1.6 system-ui,sans-serif;background:#f6f7f3;color:#233c3b;margin:0;padding:24px}main{max-width:720px;margin:32px auto;background:white;border:1px solid #dce3dc;border-radius:20px;padding:28px}h1{color:#174b43;font-size:40px;margin:0}h2{font-size:22px}a{color:#174b43}.button{display:inline-block;background:#174b43;color:white;text-decoration:none;padding:12px 20px;border-radius:10px;margin:8px 8px 8px 0}code{overflow-wrap:anywhere;font-size:13px}li{margin:10px 0}.note{background:#edf3e8;padding:16px;border-radius:10px}</style></head><body><main><h1>PIXIE</h1><p>Speech &amp; Communication</p><h2>Connect this device</h2><p>PIXIE runs on your local network. Complete this certificate setup once on each device, then bookmark the secure application link.</p><ol><li>Download the public PIXIE certificate. Verify its SHA-256 fingerprint against the one supplied by the server owner before trusting it.</li><li>Install it as a trusted CA certificate using your device settings. On Android, search Settings for <strong>Install a certificate</strong> and choose <strong>CA certificate</strong>. On a Mac, import it in Keychain Access and explicitly trust this certificate for SSL. Device administrator approval may be required.</li><li>Open PIXIE using the button below. The browser should show no certificate warning; do not bypass a warning.</li></ol><a class="button" href="/pixie-root.crt">Download public certificate</a><a class="button" href="${app}/">Open PIXIE</a><p><strong>Certificate SHA-256</strong><br><code>${fingerprint}</code></p><div class="note">Communication boards are saved in this browser. Export backups before clearing browser data or changing devices. Online accounts and passkeys are deferred.</div><p>Application: <a href="${app}/">${app}/</a><br>Keep the hosting Mac awake and connected to this network.</p></main></body></html>`,{mode:0o644});
  return fingerprint;
}
function verifyTLS(c){
  return new Promise((resolve,reject)=>{
    const request=https.get({hostname:c.bindIP,port:c.httpsPort,path:'/healthz',ca:fs.readFileSync(path.join(directory,'public/pixie-root.crt')),rejectUnauthorized:true,agent:false,timeout:1500},response=>{
      let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk;if(body.length>1024)request.destroy(Error('Unexpected health response'));});response.on('end',()=>resolve(response.statusCode===200&&body==='ok'));
    });request.on('timeout',()=>request.destroy(Error('TLS readiness timeout')));request.on('error',reject);
  });
}
async function main(){
  const usage='Use init PRIVATE_IP, allow-subnet PRIVATE_CIDR, build, start, status, stop or export-root';
  const [command,arg,...extra]=process.argv.slice(2);if(extra.length||arg&&!['init','allow-subnet'].includes(command))throw Error(usage);
  if(process.platform!=='darwin')throw Error('This helper targets the current macOS/Colima host');
  if(command==='init'){
    if(!privateIPv4(arg)||!assignedInterface(arg))throw Error('Choose a private IPv4 currently assigned to this Mac');
    privateDirectory(path.join(root,'.local'));privateDirectory(directory);
    const c={version:1,bindIP:arg,httpsPort:9443,setupPort:9089,targetPort:19443};
    if(fs.existsSync(configFile)){const existing=readConfiguration();if(Object.entries(c).some(([key,value])=>existing[key]!==value))throw Error('Existing deployment IP differs; stop and deliberately reconfigure first');}
    else fs.writeFileSync(configFile,JSON.stringify(c,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log('PIXIE IP-only configuration prepared. No services started.');return;
  }
  const c=command==='stop'?readConfiguration():config();
  if(command==='allow-subnet'){
    parsePrivateSubnet(arg);
    const allowed=c.allowedClientSubnets??[];
    if(allowed.includes(arg)){console.log('Client subnet already configured; start applies the saved configuration.');return;}
    if(allowed.length>=16)throw Error('At most 16 additional client subnets are supported');
    const pending=path.join(directory,`config-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(pending,JSON.stringify({...c,allowedClientSubnets:[...allowed,arg]},null,2)+'\n',{flag:'wx',mode:0o600});
    try{readConfiguration(pending);fs.renameSync(pending,configFile);}finally{fs.rmSync(pending,{force:true});}
    console.log(`Saved client subnet ${arg}. Run node scripts/ip-access.mjs start to apply.`);return;
  }
  if(command==='build'){docker(c,['config','--quiet']);docker(c,['build','edge']);return;}
  if(command==='start'){
    docker(c,['config','--quiet']);docker(c,['up','--detach','--force-recreate','--no-build','--pull','never','--wait','--wait-timeout','90']);
    const fingerprint=exportPublicCertificate(c);installAgent();
    for(let attempt=0;attempt<20;attempt++){
      try{const response=await fetch(`http://${c.bindIP}:${c.setupPort}/healthz`,{signal:AbortSignal.timeout(1000)});if(response.ok&&await verifyTLS(c)){console.log(JSON.stringify({application:`https://${c.bindIP}:${c.httpsPort}/`,deviceSetup:`http://${c.bindIP}:${c.setupPort}/`,certificateSHA256:fingerprint,accounts:'deferred',allowedClientSubnets:c.allowedClientSubnets??[],scope:'IP-only AAC; interface subnet plus configured client subnets; clients must trust the public certificate'},null,2));return;}}catch{}
      await new Promise(r=>setTimeout(r,500));
    }
    throw Error('Docker started but verified HTTPS and setup readiness did not both pass; inspect private bridge.log');
  }
  if(command==='export-root'){console.log('Public certificate SHA256: '+exportPublicCertificate(c));return;}
  if(command==='status'){docker(c,['ps']);console.log(JSON.stringify({application:`https://${c.bindIP}:${c.httpsPort}/`,deviceSetup:`http://${c.bindIP}:${c.setupPort}/`,allowedClientSubnets:c.allowedClientSubnets??[],agentLoaded:run('launchctl',['print',`${domain}/${label}`],{capture:true,allowFailure:true})!==null},null,2));return;}
  if(command==='stop'){stopAgent(true);docker(c,['stop']);console.log('PIXIE IP access stopped; data and certificates retained.');return;}
  throw Error(usage);
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
