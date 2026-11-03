import fs from 'node:fs';
import path from 'node:path';
import { mounts } from './spec.mjs';
const source = '/source';
const production = process.env.AVAZ_PRODUCTION === 'true';
if (production) {
  for (const name of ['API_IMAGE','KEYCLOAK_IMAGE','EDGE_IMAGE']) {
    if (!/^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(process.env[name] || '')) throw new Error('Production requires a pinned image digest: '+name);
  }
  for (const name of ['APP_HOST','LOGIN_HOST']) {
    const host=process.env[name] || '';
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) || /\.(invalid|localhost|local)$/i.test(host)) throw new Error('Production requires a public DNS hostname: '+name);
  }
  if (process.env.APP_HOST === process.env.LOGIN_HOST) throw new Error('Application and identity hosts must be distinct');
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
