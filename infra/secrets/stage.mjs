import fs from 'node:fs';
import path from 'node:path';
import { mounts } from './spec.mjs';
const source = '/source';
const production = process.env.AVAZ_PRODUCTION === 'true';
const lan = process.env.AVAZ_LAN === 'true';
if (production && lan) throw new Error('Choose either the public-production or private-LAN deployment definition.');
if (lan) {
  const address=process.env.LAN_BIND_IP || '', parts=address.split('.').map(Number);
  const valid=parts.length===4 && parts.every(n=>Number.isInteger(n)&&n>=0&&n<=255) && parts.join('.')===address;
  if(!valid || !(parts[0]===10 || parts[0]===172 && parts[1]>=16 && parts[1]<=31 || parts[0]===192 && parts[1]===168)) throw new Error('LAN_BIND_IP must be an explicit RFC1918 IPv4 address on the local server.');
  for (const name of ['APP_HOST','LOGIN_HOST']) {
    const host=process.env[name] || '';
    if(host.length>253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) || /\.(invalid|localhost|local)$/i.test(host)) throw new Error('LAN passkeys require a stable DNS hostname: '+name);
  }
  if(process.env.APP_HOST.toLowerCase()===process.env.LOGIN_HOST.toLowerCase()) throw new Error('Application and identity hosts must be distinct.');
}
if (production) {
  for (const name of ['API_IMAGE','KEYCLOAK_IMAGE','EDGE_IMAGE']) {
    if (!/^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(process.env[name] || '')) throw new Error('Production requires a pinned image digest: '+name);
  }
  for (const name of ['APP_HOST','LOGIN_HOST']) {
    const host=process.env[name] || '';
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) || /\.(invalid|localhost|local)$/i.test(host)) throw new Error('Production requires a public DNS hostname: '+name);
  }
  if (process.env.APP_HOST.toLowerCase() === process.env.LOGIN_HOST.toLowerCase()) throw new Error('Application and identity hosts must be distinct');
}
for (const [mount, {uid, files}] of Object.entries(mounts)) {
  const directory = path.join('/staged', mount);
  fs.mkdirSync(directory, {recursive:true});
  fs.chownSync(directory,uid,uid);
  fs.chmodSync(directory,0o700);
  for (const name of files) {
    if (production && name === "keycloak_admin_password") continue;
    const input = path.join(source,name), stat = fs.lstatSync(input);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 16 || stat.size > 8192) throw new Error('Invalid secret input: '+name);
    const target = path.join(directory,name), temp = target+'.new';
    fs.rmSync(temp,{force:true});
    fs.writeFileSync(temp,fs.readFileSync(input),{mode:0o400,flag:'wx'});
    fs.chownSync(temp,uid,uid);
    fs.renameSync(temp,target);
  }
}
for (const directory of ['/media','/caddy-data','/caddy-config']) {
  fs.mkdirSync(directory,{recursive:true});
  fs.chownSync(directory,1000,1000);
  fs.chmodSync(directory,0o700);
}
console.log('Scoped secret volumes and writable directories initialized; values withheld.');


fs.chownSync('/postgres-data',999,999);
fs.chmodSync('/postgres-data',0o700);

if (fs.existsSync('/mail-capture')) { fs.chownSync('/mail-capture',1000,1000); fs.chmodSync('/mail-capture',0o700); }
