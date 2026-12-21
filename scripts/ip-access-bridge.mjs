// macOS/Colima bridge: encrypted bytes only; no application data or TLS keys.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function ipv4Number(value){
  if(typeof value!=='string'||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value))throw Error('Expected canonical IPv4');
  const parts=value.split('.');if(parts.some(p=>String(Number(p))!==p||Number(p)>255))throw Error('Expected canonical IPv4');
  return parts.reduce((a,p)=>((a<<8)|Number(p))>>>0,0);
}
export function privateIPv4(ip){try{ipv4Number(ip);const [a,b]=ip.split('.').map(Number);return a===10||a===172&&b>=16&&b<=31||a===192&&b===168;}catch{return false;}}
export function parsePrivateSubnet(cidr){
  if(typeof cidr!=='string')throw Error('Expected canonical private IPv4 CIDR');
  const parts=cidr.split('/'),prefix=Number(parts[1]);
  if(parts.length!==2||!/^\d{1,2}$/.test(parts[1])||String(prefix)!==parts[1]||prefix>32)throw Error('Expected canonical private IPv4 CIDR');
  const network=ipv4Number(parts[0]),mask=prefix===0?0:(0xffffffff<<(32-prefix))>>>0;
  const last=(network|(~mask>>>0))>>>0;
  // Require the entire range to fit inside one RFC1918 block, not just its base.
  const privateBlocks=[[0x0a000000,0x0affffff],[0xac100000,0xac1fffff],[0xc0a80000,0xc0a8ffff]];
  if(((network&mask)>>>0)!==network||!privateBlocks.some(([start,end])=>network>=start&&last<=end))throw Error('Expected network-aligned, entirely private IPv4 CIDR');
  return {network,mask};
}
function clientSubnets(value=[]){
  if(!Array.isArray(value)||value.length>16||new Set(value).size!==value.length)throw Error('Expected at most 16 distinct allowed client subnets');
  return Array.from(value,parsePrivateSubnet);
}
export function allowedPeer(peer,ip,mask,allowedClientSubnets=[]){
  try{
    const ranges=clientSubnets(allowedClientSubnets);
    const host=ipv4Number(ip),subnet=ipv4Number(mask),address=ipv4Number(peer?.replace(/^::ffff:/,''));
    return (host&subnet)===(address&subnet)||ranges.some(({network,mask})=>((address&mask)>>>0)===network);
  }catch{return false;}
}
export function assignedInterface(ip){return Object.values(os.networkInterfaces()).flat().find(n=>n?.family==='IPv4'&&!n.internal&&n.address===ip);}
export function readConfiguration(file=path.join(root,'.local/ip-access/config.json')){
  const parent=path.dirname(file),dir=fs.lstatSync(parent);
  if(!dir.isDirectory()||dir.isSymbolicLink()||fs.realpathSync(parent)!==parent||dir.uid!==process.getuid()||(dir.mode&0o077))throw Error('Expected an owned private deployment directory');
  const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.uid!==process.getuid()||st.size>4096||(st.mode&0o077))throw Error('Expected private regular IP configuration');
  const c=JSON.parse(fs.readFileSync(file,'utf8'));
  if(c.version!==1||!privateIPv4(c.bindIP)||c.httpsPort!==9443||c.setupPort!==9089||c.targetPort!==19443)throw Error('Unexpected IP configuration');
  clientSubnets(c.allowedClientSubnets);
  return c;
}
export function startBridge(){
  const c=readConfiguration(),adapter=assignedInterface(c.bindIP);
  if(!adapter)throw Error('Selected private IP is not assigned to this Mac');
  const publicDir=path.join(root,'.local/ip-access/public');
  const publicStat=fs.lstatSync(publicDir);if(!publicStat.isDirectory()||publicStat.isSymbolicLink()||fs.realpathSync(publicDir)!==publicDir||publicStat.uid!==process.getuid())throw Error('Expected owned public setup directory');
  const certFile=path.join(publicDir,'pixie-root.crt'),certStat=fs.lstatSync(certFile);
  if(!certStat.isFile()||certStat.isSymbolicLink()||certStat.nlink!==1||certStat.uid!==process.getuid()||certStat.size>16384)throw Error('Invalid public certificate');
  const cert=fs.readFileSync(certFile);if(cert.includes('PRIVATE KEY')||!new crypto.X509Certificate(cert).ca)throw Error('Expected only a public CA certificate');
  const htmlFile=path.join(publicDir,'index.html'),htmlStat=fs.lstatSync(htmlFile);
  if(!htmlStat.isFile()||htmlStat.isSymbolicLink()||htmlStat.nlink!==1||htmlStat.uid!==process.getuid()||htmlStat.size>65536)throw Error('Expected bounded owned setup page');
  const html=fs.readFileSync(htmlFile);
  const live=()=>assignedInterface(c.bindIP)?.netmask===adapter.netmask;
  const sockets=new Set();let stopping=false;
  const permitted=socket=>live()&&allowedPeer(socket.remoteAddress,c.bindIP,adapter.netmask,c.allowedClientSubnets);
  const track=socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>socket.destroy());};
  const tls=net.createServer(client=>{
    if(!permitted(client)||sockets.size>=128){client.destroy();return;}
    track(client);client.setTimeout(90000,()=>client.destroy());
    const upstream=net.createConnection({host:'127.0.0.1',port:c.targetPort});track(upstream);
    upstream.setTimeout(90000,()=>upstream.destroy());
    client.on('close',()=>upstream.destroy());upstream.on('close',()=>client.destroy());
    upstream.on('connect',()=>{client.pipe(upstream);upstream.pipe(client);});
  });
  const setup=http.createServer({maxHeaderSize:8192},(req,res)=>{
    if(!permitted(req.socket)||req.headers.host!==`${c.bindIP}:${c.setupPort}`){res.writeHead(421);res.end();return;}
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,headers);res.end();return;}
    let body,type;
    if(req.url==='/'){body=html;type='text/html; charset=utf-8';}
    else if(req.url==='/raster-voice-root.crt'){body=cert;type='application/x-x509-ca-cert';headers['Content-Disposition']='attachment; filename="raster-voice-root.crt"';}
    else if(req.url==='/pixie-root.crt'){body=cert;type='application/x-x509-ca-cert';headers['Content-Disposition']='attachment; filename="pixie-root.crt"';}
    else if(req.url==='/healthz'){body=Buffer.from('ok');type='text/plain';}
    else {res.writeHead(404,headers);res.end();return;}
    res.writeHead(200,{...headers,'Content-Type':type,'Content-Length':body.length});res.end(req.method==='HEAD'?undefined:body);
  });
  setup.on('connection',socket=>{if(!permitted(socket)||sockets.size>=128){socket.destroy();return;}track(socket);});
  setup.headersTimeout=5000;setup.requestTimeout=10000;setup.keepAliveTimeout=2000;setup.maxRequestsPerSocket=20;
  const stop=(code=0)=>{if(stopping)return;stopping=true;clearInterval(watch);tls.close();setup.close();for(const s of sockets)s.destroy();setTimeout(()=>process.exit(code),100).unref();};
  const watch=setInterval(()=>{if(!live())stop(1);},10000);watch.unref();
  for(const server of [tls,setup]){server.maxConnections=128;server.on('error',error=>{console.error(`Raster Voice listener failed: ${error.code??'network_error'}`);stop(1);});}
  process.on('SIGTERM',()=>stop());process.on('SIGINT',()=>stop());
  tls.listen(c.httpsPort,c.bindIP);setup.listen(c.setupPort,c.bindIP);
  console.log(`Raster Voice HTTPS ${c.bindIP}:${c.httpsPort}; certificate setup ${c.bindIP}:${c.setupPort}; interface mask ${adapter.netmask}; additional client subnets ${(c.allowedClientSubnets??[]).join(', ')||'none'}`);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{startBridge();}catch(error){console.error(error.message);process.exitCode=1;}
