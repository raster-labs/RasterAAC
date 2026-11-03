import { loadConfig } from './config.js';
import { createApp } from './app.js';
const config=loadConfig();
const app=await createApp(config,{logger:true});
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  const timer=setTimeout(()=>process.exit(1),10000);timer.unref();
  void app.close().then(()=>process.exit(0));
});
await app.listen({port:config.port,host:'0.0.0.0'});
