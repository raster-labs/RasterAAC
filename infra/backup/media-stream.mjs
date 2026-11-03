import fs from 'node:fs';
import path from 'node:path';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
const magic=Buffer.from('AVAZMD01'), maxFiles=50000, maxBytes=512*1024*1024;
const mode=process.argv[2], tree=createHash('sha256');
let files=0, bytes=0;
const valid=name=>Buffer.byteLength(name)<=1024&&!name.includes('\\')&&!name.startsWith('/')&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!x.includes('\0'));
function record(name,size,hash){files++;bytes+=size;if(files>maxFiles||bytes>maxBytes)throw new Error('Media limits exceeded');tree.update(name+'\0'+size+'\0'+hash+'\n');}
async function write(chunk){if(!process.stdout.write(chunk))await once(process.stdout,'drain');}
if(mode==='export'){
 const names=[];let entries=0;
 function walk(directory,prefix=''){
  for(const item of fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   if(++entries>100000)throw new Error('Media directory entry limit');
   const name=prefix+item.name,full=path.join(directory,item.name),stat=fs.lstatSync(full);
   if(!valid(name)||stat.isSymbolicLink())throw new Error('Unsafe media entry');
   if(stat.isDirectory())walk(full,name+'/');
   else if(stat.isFile()&&stat.nlink===1)names.push(name);
   else throw new Error('Unsupported media entry');
  }
 }
 walk('/media');names.sort();if(names.length>maxFiles)throw new Error('Media file limit');
 await write(magic);
 for(const name of names){
  const full=path.join('/media',name),stat=fs.statSync(full);
  if(stat.size>maxBytes||bytes+stat.size>maxBytes)throw new Error('Media byte limit');
  const encoded=Buffer.from(name),header=Buffer.alloc(12);header.writeUInt32BE(encoded.length);header.writeBigUInt64BE(BigInt(stat.size),4);
  await write(header);await write(encoded);const hash=createHash('sha256');let read=0;
  const stream=fs.createReadStream(full,{flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW});
  for await(const chunk of stream){read+=chunk.length;hash.update(chunk);await write(chunk);}
  const after=fs.statSync(full);if(read!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)throw new Error('Media changed during capture');
  record(name,read,hash.digest('hex'));
 }
 await write(Buffer.alloc(12));
 console.error(JSON.stringify({files,bytes,treeSha256:tree.digest('hex')}));
}else if(mode==='restore'){
 const iterator=process.stdin[Symbol.asyncIterator]();let buffer=Buffer.alloc(0),ended=false;
 async function read(n){
  while(buffer.length<n&&!ended){const next=await iterator.next();if(next.done)ended=true;else buffer=Buffer.concat([buffer,next.value]);}
  if(buffer.length<n)throw new Error('Truncated media stream');
  const out=buffer.subarray(0,n);buffer=buffer.subarray(n);return out;
 }
 if(!(await read(8)).equals(magic))throw new Error('Invalid media magic');
 const seen=new Set();
 while(true){
  const header=await read(12),length=header.readUInt32BE(),size=Number(header.readBigUInt64BE(4));
  if(length===0){if(size!==0)throw new Error('Invalid media end');break;}
  if(length>1024||!Number.isSafeInteger(size)||size>maxBytes||bytes+size>maxBytes)throw new Error('Media limits exceeded');
  const raw=await read(length),name=raw.toString('utf8');
  if(!valid(name)||!Buffer.from(name).equals(raw)||seen.has(name))throw new Error('Unsafe/duplicate media entry');seen.add(name);
  const destination=path.join('/restore',name);fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});
  const fd=fs.openSync(destination,'wx',0o600),hash=createHash('sha256');
  try{let left=size;while(left){const chunk=await read(Math.min(left,65536));hash.update(chunk);let offset=0;while(offset<chunk.length)offset+=fs.writeSync(fd,chunk,offset);left-=chunk.length;}fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  record(name,size,hash.digest('hex'));
 }
 if(buffer.length)throw new Error('Trailing media bytes');
 if(!(await iterator.next()).done)throw new Error('Trailing media bytes');
 console.log(JSON.stringify({files,bytes,treeSha256:tree.digest('hex')}));
}else throw new Error('Use export or restore');

