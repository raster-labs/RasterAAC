import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const command=process.argv[2];
const commands={up:['up','--build','--detach','--wait','--wait-timeout','360'],down:['down','--remove-orphans'],status:['ps'],logs:['logs','--tail','100'],config:['config','--quiet'],build:['build']};
if (!Object.hasOwn(commands,command)) throw new Error('Use up, down, status, logs, config or build. This helper never removes volumes.');
function run(exe,args){const r=spawnSync(exe,args,{cwd:root,stdio:'inherit',shell:false});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
if(command==='up'||command==='build') run(process.execPath,['scripts/dev-secrets.mjs']);
run('docker',['compose','--project-name','avaz-react','--file','compose.yaml',...commands[command]]);

