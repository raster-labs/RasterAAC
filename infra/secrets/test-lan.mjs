import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {secretNames,mounts} from './spec.mjs';

assert.equal(process.env.AVAZ_STAGE_TEST,'true','Run only in a disposable staging-test container.');
const baseline={...process.env,AVAZ_LAN:'true',AVAZ_PRODUCTION:'false',LAN_BIND_IP:'192.168.56.20',APP_HOST:'aac.home.arpa',LOGIN_HOST:'login.aac.home.arpa'};
const negatives=[
 {LAN_BIND_IP:'0.0.0.0'}, {LAN_BIND_IP:'127.0.0.1'}, {LAN_BIND_IP:'8.8.8.8'},
 {LAN_BIND_IP:'192.168.056.20'}, {LAN_BIND_IP:'172.32.1.20'},
 {APP_HOST:'192.168.56.20'}, {LOGIN_HOST:'login.local'}, {LOGIN_HOST:'AAC.HOME.ARPA'},
 {APP_HOST:'a.a'}, {APP_HOST:'aac.home.a1'}, {AVAZ_PRODUCTION:'true'},
];
for(const change of negatives){const result=spawnSync(process.execPath,['/tool/stage.mjs'],{env:{...baseline,...change},encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/LAN_BIND_IP|DNS hostname|must be distinct|Choose either/);assert.equal(fs.existsSync('/staged/api'),false);}
for(const name of secretNames)fs.writeFileSync('/source/'+name,'synthetic-staging-value-0123456789\n',{mode:0o600});
const valid=spawnSync(process.execPath,['/tool/stage.mjs'],{env:baseline,encoding:'utf8'});assert.equal(valid.status,0,valid.stderr);
for(const [scope,{uid,files}]of Object.entries(mounts))for(const name of files){const stat=fs.statSync(`/staged/${scope}/${name}`);assert.equal(stat.uid,uid);assert.equal(stat.mode&0o777,0o400);}
assert.equal(fs.existsSync('/staged/postgres/identity_lifecycle_client_secret'),false);
console.log(JSON.stringify({result:'passed',rejectedConfigurations:negatives.length,scopedSecretModes:true,publicBindRejected:true,externalDeploymentPerformed:false}));
