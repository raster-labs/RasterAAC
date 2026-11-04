import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {operator,privateFile,root} from './operator.mjs';
import {lanConfiguration} from './lan-operator.mjs';
import {provisionOperator,verifyOperator,retireBootstrap} from './operator-bootstrap-policy.mjs';
const args=process.argv.slice(2),mode=args.shift()??'plan';let lan=false,envFile,retire=false;
for(let i=0;i<args.length;i++){if(args[i]==='--lan')lan=true;else if(args[i]==='--retire-bootstrap')retire=true;else if(args[i]==='--env-file'&&args[i+1])envFile=args[++i];else throw new Error('Unsupported bootstrap argument');}
if(!lan||!['plan','apply'].includes(mode))throw new Error('Use plan or apply --lan [--env-file PATH] [--retire-bootstrap]');
const config=await lanConfiguration(envFile);
if(mode==='plan'){console.log(JSON.stringify({mode:'dry-run',realm:'avaz',operatorClient:'avaz-operator',roles:['manage-clients','manage-realm','manage-users'],masterAuthority:false,secretHostOnly:true,retireBootstrapRequested:retire,noChanges:true}));process.exit(0);}
const output=path.join(root,'.local/lan-operator-policy.json'),attempt=path.join(root,'.local/lan-operator-attempt-'+randomUUID()+'.json');
let state={result:'in-progress',startedAt:new Date().toISOString(),phase:'authentication',secretHostOnly:true,secretPrinted:false,bootstrapDisabled:false};
function record(){for(const file of [attempt,output]){if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw new Error('Unsafe operator evidence destination');fs.writeFileSync(file,JSON.stringify(state,null,2)+'\n',{mode:0o600});}}
try{
 const context=await operator(undefined,{lan:true,envFile,bootstrap:true});const file=path.join(config.secretsDir,'identity_operator_client_secret');let secret;
 if(fs.existsSync(file))secret=privateFile(file);else{secret=randomBytes(32).toString('hex');fs.writeFileSync(file,secret+'\n',{flag:'wx',mode:0o600});}
 state.phase='operator-provisioning';record();
 const verified=await provisionOperator({...context,realm:'avaz'},secret);state={...state,...verified,phase:'operator-verified'};record();
 if(retire){state.phase='bootstrap-retirement-requested';record();const bootstrap=await operator(undefined,{lan:true,envFile,bootstrap:true,retireBootstrap:true});const retirement=await retireBootstrap(bootstrap.bootstrapAdmin,verified,()=>{state.phase='bootstrap-disabled';state.bootstrapDisabled=true;record();});state={...state,...retirement};await verifyOperator({...bootstrap,realm:'avaz'},secret);}
 state={...state,result:'passed',phase:'complete',testedAt:new Date().toISOString()};record();console.log(JSON.stringify(state));
}catch{state.result='failed';try{record();}catch{}console.error('LAN operator provisioning did not fully complete. Private credentials, attempt metadata and any completed policy changes are retained; inspect before retrying. Sensitive values withheld.');process.exitCode=1;}
