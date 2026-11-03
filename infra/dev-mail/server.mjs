import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const directory='/mail';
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
        recipient=/^RCPT TO:\s*<[^<>\s]+@example\.invalid>\s*$/i.test(line);
        socket.write(recipient?'250 Synthetic recipient accepted\r\n':'550 Only example.invalid synthetic recipients accepted\r\n');
      } else if(line.toUpperCase()==='DATA') {
        if(!recipient){socket.write('554 No accepted synthetic recipient\r\n');continue;}
        data=true;lines=[];socket.write('354 End with dot\r\n');
      } else if(line.toUpperCase()==='QUIT')socket.end('221 Bye\r\n');
      else if(line.toUpperCase()==='RSET'){recipient=false;data=false;lines=[];socket.write('250 Reset\r\n');}
      else if(line.toUpperCase()==='NOOP')socket.write('250 OK\r\n');
      else socket.write('502 Unsupported\r\n');
    }
  });
}).listen(1025,'0.0.0.0',()=>console.log('Local synthetic SMTP capture ready; no forwarding or public listener.'));

