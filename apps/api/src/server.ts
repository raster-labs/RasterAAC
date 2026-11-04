import { loadConfig } from './config.js';
import { createApp } from './app.js';
import {Database} from './db.js';
import {IdentityAdmin,runIdentityJobs} from './identity-admin.js';
const config=loadConfig();
const app=await createApp(config,{logger:true});
const jobDb=new Database(config.databaseUrl),admin=new IdentityAdmin(config);let working=false;
const jobs=setInterval(()=>{if(working)return;working=true;void runIdentityJobs(jobDb,admin).catch(()=>{}).finally(()=>{working=false;});},5000);jobs.unref();
app.addHook('onClose',async()=>{clearInterval(jobs);await jobDb.close();});
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  const timer=setTimeout(()=>process.exit(1),10000);timer.unref();
  void app.close().then(()=>process.exit(0));
});
await app.listen({port:config.port,host:'0.0.0.0'});
