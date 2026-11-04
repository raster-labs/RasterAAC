import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const directory='/mail';
const domainPattern=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const allowedDomains=(process.env.SMTP_CAPTURE_ALLOWED_DOMAINS??'example.invalid').split(',').map(value=>value.trim().toLowerCase());
if(!allowedDomains.length||allowedDomains.length>10||allowedDomains.some(value=>value.length>253||!domainPattern.test(value)))throw new Error('Invalid local capture domain configuration');
const acceptedDomains=new Set(allowedDomains);
function acceptedRecipient(line){
  const address=/^RCPT TO:\s*<([a-z0-9][a-z0-9._+-]{0,63})@([a-z0-9.-]+)>\s*$/i.exec(line);
  return !!address&&!address[1].endsWith('.')&&!address[1].includes('..')&&address[1].length+address[2].length+1<=254&&acceptedDomains.has(address[2].toLowerCase());
}
fs.mkdirSync(directory,{recursive:true,mode:0o700});
net.createServer(socket=>{
  socket.setTimeout(30000,()=>socket.destroy());
  socket.setEncoding('utf8');
  socket.write('220 local-capture ESMTP\r\n');
  let pending='', data=false, lines=[], recipient=false, size=0;
  socket.on('error',()=>{});
  socket.on('data',chunk=>{
    size+=Buffer.byteLength(chunk);
    if(size>256*1024){socket.end('552 Message exceeds local capture limit\r\n');return;}
    pending+=chunk;
    let end;
    while((end=pending.indexOf('\n'))!==-1) {
      const line=pending.slice(0,end).replace(/\r$/,'');pending=pending.slice(end+1);
      if(data) {
        if(line==='.') {
          fs.writeFileSync(path.join(directory,Date.now()+'-'+crypto.randomUUID()+'.eml'),lines.join('\r\n'),{mode:0o600,flag:'wx'});
          data=false;lines=[];recipient=false;size=0;socket.write('250 Captured locally; no relay\r\n');
        } else lines.push(line.startsWith('..')?line.slice(1):line);
      } else if(/^EHLO|^HELO/i.test(line))socket.write('250-local-capture\r\n250 SIZE 262144\r\n');
      else if(/^MAIL FROM:/i.test(line)){recipient=false;socket.write('250 OK\r\n');}
      else if(/^RCPT TO:/i.test(line)){
        recipient=acceptedRecipient(line);
        socket.write(recipient?'250 Local capture recipient accepted\r\n':'550 Recipient is outside configured local capture domains\r\n');
      } else if(line.toUpperCase()==='DATA') {
        if(!recipient){socket.write('554 No accepted local capture recipient\r\n');continue;}
        data=true;lines=[];socket.write('354 End with dot\r\n');
      } else if(line.toUpperCase()==='QUIT')socket.end('221 Bye\r\n');
      else if(line.toUpperCase()==='RSET'){recipient=false;data=false;lines=[];socket.write('250 Reset\r\n');}
      else if(line.toUpperCase()==='NOOP')socket.write('250 OK\r\n');
      else socket.write('502 Unsupported\r\n');
    }
  });
}).listen(1025,'0.0.0.0',()=>console.log('Private SMTP capture ready; no forwarding. Keep its listener on an internal container network.'));

