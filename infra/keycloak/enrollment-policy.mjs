export function validateEnrollment({email,firstName,lastName,lan=false,delivery,issuer,loginHost,allowExternal=false}){
 if(typeof email!=='string'||email.length>254||!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(email)||![firstName,lastName].every(x=>typeof x==='string'&&x.trim()&&x.length<=80&&!/[\r\n\0]/.test(x)))throw new Error('Provide a valid internal address and bounded first/last names');
 const domain=email.split('@')[1].toLowerCase();
 if(lan){if(delivery!=='private-capture'||allowExternal||issuer!==`https://${loginHost}/realms/avaz`||domain!==loginHost)throw new Error('LAN invitations require private capture and an address in the configured login hostname; external sending is unavailable');}
 else if(delivery==='local-capture'){if(issuer!=='http://localhost:8180/realms/avaz'||domain!=='example.invalid')throw new Error('Local capture accepts only the isolated local realm and example.invalid recipients');}
 else if(delivery!=='email')throw new Error('Unsupported invitation delivery mode');
}
export function invitationActionUrl(message,issuer){
 if(typeof message!=='string'||Buffer.byteLength(message)>512*1024)throw new Error('Invitation capture exceeds the allowed size');
 const decoded=message.replace(/=\r?\n/g,'').replace(/=([a-f0-9]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))).replaceAll('&amp;','&');
 const expected=new URL(issuer);for(const match of decoded.matchAll(/https?:\/\/[^<>"\s]+/g)){let u;try{u=new URL(match[0]);}catch{continue;}if(u.origin===expected.origin&&u.pathname===expected.pathname+'/login-actions/action-token'&&!u.username&&!u.password&&!u.hash&&u.searchParams.get('key'))return u.href;}
 throw new Error('Invitation capture has no expected issuer action URL; private record retained');
}

export function validateCaptureSmtp(value){if(!value||value.host!=='mail-sink'||String(value.port)!=='1025'||['auth','ssl','starttls'].some(key=>value[key]===true||value[key]==='true'))throw new Error('Private capture requires the isolated mail-sink SMTP configuration; no external message was requested');}
