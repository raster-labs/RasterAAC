import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const command=process.argv[2];
const commands={up:['up','--build','--detach','--wait','--wait-timeout','360'],down:['down','--remove-orphans'],status:['ps'],logs:['logs','--tail','100'],config:['config','--quiet'],build:['build']};
if (!Object.hasOwn(commands,command)) throw new Error('Use up, down, status, logs, config or build. This helper never removes volumes.');
function run(exe,args,env=process.env){const r=spawnSync(exe,args,{cwd:root,stdio:'inherit',shell:false,env});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
if(command==='up'||command==='build') run(process.execPath,['scripts/dev-secrets.mjs']);
const compose=['compose','--project-name','avaz-react','--file','compose.yaml'];
// Never trust an old marker or caller-provided flag when starting the local stack.
run('docker',[...compose,...commands[command]],command==='up'?{...process.env,KEYCLOAK_LIFECYCLE_POLICY_VERIFIED:'false'}:process.env);
if(command==='up'){
  const verified=spawnSync(process.execPath,['infra/keycloak/configure-lifecycle.mjs','verify'],{cwd:root,stdio:'inherit',shell:false});
  if(verified.status===0)run('docker',[...compose,'up','--detach','--no-deps','--wait','api'],{...process.env,KEYCLOAK_LIFECYCLE_POLICY_VERIFIED:'true'});
  else console.log('Account lifecycle management remains disabled. Review and apply the local identity policy, then start again. Existing sign-in and local AAC remain available.');
}

