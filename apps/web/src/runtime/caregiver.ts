import { type RawRow } from '@avaz/domain';
const encode=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const decode=(text:string)=>Uint8Array.from(text.match(/.{2}/g)??[],part=>parseInt(part,16));
export async function createCaregiverLock(passphrase:string):Promise<RawRow>{
 if(passphrase.length<8||passphrase.length>200)throw new Error('Use a caregiver passphrase of 8–200 characters.');
 const salt=crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:210000,salt},key,256);
 return {version:1,salt:encode(salt),digest:encode(new Uint8Array(bits))};
}
export async function verifyCaregiverLock(value:unknown,passphrase:string):Promise<boolean>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;const lock=value as RawRow;
 if(lock.version!==1||typeof lock.salt!=='string'||!/^[0-9a-f]{32}$/.test(lock.salt)||typeof lock.digest!=='string'||!/^[0-9a-f]{64}$/.test(lock.digest)||passphrase.length>200)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:210000,salt:decode(lock.salt)},key,256);const result=new Uint8Array(bits),expected=decode(lock.digest);let difference=0;for(let i=0;i<result.length;i++)difference|=result[i]^expected[i];return difference===0;
}
