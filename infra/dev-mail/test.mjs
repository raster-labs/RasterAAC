import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

// Run only in a disposable container with /mail backed by tmpfs.
assert.equal(process.env.SMTP_CAPTURE_TEST,'true');
assert.equal(fs.readdirSync('/mail').length,0);
async function fixture(domain,valid){
 const env={...process.env};if(domain===undefined)delete env.SMTP_CAPTURE_ALLOWED_DOMAINS;else env.SMTP_CAPTURE_ALLOWED_DOMAINS=domain;
 const child=spawn(process.execPath,['/tool/server.mjs'],{env,stdio:['ignore','pipe','pipe']});
 const ready=new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('exit',()=>reject(new Error('Capture did not start')));});
 let socket;
 try{
  await ready;socket=net.connect(1025,'127.0.0.1');socket.setEncoding('utf8');socket.setTimeout(5000,()=>socket.destroy(new Error('Capture timeout')));
  const lines=[],waiters=[];let text='';socket.on('data',part=>{text+=part;let i;while((i=text.indexOf('\n'))>=0){const line=text.slice(0,i).trimEnd();text=text.slice(i+1);if(/^\d{3} /.test(line)){if(waiters.length)waiters.shift()(line);else lines.push(line);}}});
  const reply=()=>lines.length?Promise.resolve(lines.shift()):new Promise(resolve=>waiters.push(resolve));
  const command=async value=>{socket.write(value+'\r\n');return reply();};
  assert.match(await reply(),/^220 /);assert.match(await command('EHLO fixture'),/^250 /);assert.match(await command('MAIL FROM:<operator@example.invalid>'),/^250 /);
  for(const address of ['outside@example.com','user@'+valid+'.evil','bad..dots@'+valid,'.leading@'+valid,'trailing.@'+valid,'user@sub.'+valid])assert.match(await command('RCPT TO:<'+address+'>'),/^550 /);
  assert.match(await command('DATA'),/^554 /);
  assert.match(await command('RCPT TO:<Operator+TEST@'+valid.toUpperCase()+'>'),/^250 /);
  assert.match(await command('DATA'),/^354 /);assert.match(await command('Subject: synthetic capture\r\n\r\nNo external delivery.\r\n.'),/^250 /);
  assert.match(await command('QUIT'),/^221 /);
 }finally{socket?.destroy();child.kill('SIGTERM');await once(child,'exit');}
}
await fixture(undefined,'example.invalid');await fixture('login.aac.home.arpa','login.aac.home.arpa');
const invalid=spawn(process.execPath,['/tool/server.mjs'],{env:{...process.env,SMTP_CAPTURE_ALLOWED_DOMAINS:'login.aac.home.arpa,invalid domain'},stdio:'ignore'});
assert.notEqual((await once(invalid,'exit'))[0],0);
const files=fs.readdirSync('/mail');assert.equal(files.length,2);
for(const file of files){assert.equal(fs.statSync('/mail/'+file).mode&0o777,0o600);assert.match(fs.readFileSync('/mail/'+file,'utf8'),/No external delivery\./);}
console.log(JSON.stringify({result:'passed',defaultAndLanCapture:true,externalRecipientsRejected:true,malformedConfigurationRejected:true,privateFiles:true,externalMessagesSent:0}));
