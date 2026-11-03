import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
function testUrl(file) { const u=new URL(fs.readFileSync(file,'utf8').trim()); if(u.hostname!=='postgres'||u.pathname!=='/avaz')throw new Error('Unexpected source database boundary');u.pathname='/avaz_test';return u.href; }
const env={...process.env,TEST_DATABASE_URL:testUrl('/run/app/app_database_url'),TEST_MIGRATION_DATABASE_URL:testUrl('/run/migration/app_migration_url')};
const result=spawnSync('npm',['test','-w','@avaz/api'],{cwd:'/app',env,stdio:'inherit',shell:false});
if(result.error)throw result.error;
process.exit(result.status??1);
