import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type Config, lifecycleConfigured } from './config.js';
import { type Database, type Queryable, audit } from './db.js';
import { ApiError } from './errors.js';

const credentialSchema=z.object({id:z.string().min(1).max(200),type:z.string(),userLabel:z.string().optional(),createdDate:z.number().optional()});
export class IdentityAdmin {
  private cached?: {token:string;expires:number};
  constructor(readonly config:Config){}
  requireConfigured(){if(!lifecycleConfigured(this.config))throw new ApiError(503,'identity_lifecycle_unavailable');}
  private async accessToken():Promise<string>{
    this.requireConfigured();if(this.cached&&this.cached.expires>Date.now()+15000)return this.cached.token;
    let response:Response;try{response=await fetch(`${this.config.internalIssuer}/protocol/openid-connect/token`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:this.config.adminClientId!,client_secret:this.config.adminClientSecret!})});}catch{throw new ApiError(503,'identity_lifecycle_unavailable');}
    if(!response.ok)throw new ApiError(503,'identity_lifecycle_unavailable');
    const data=z.object({access_token:z.string().min(1),expires_in:z.number().positive().max(3600)}).safeParse(await response.json().catch(()=>null));
    if(!data.success)throw new ApiError(503,'identity_lifecycle_unavailable');this.cached={token:data.data.access_token,expires:Date.now()+data.data.expires_in*1000};return this.cached.token;
  }
  private async request(path:string,method='GET',body?:unknown):Promise<Response>{
    const issuer=new URL(this.config.internalIssuer!);const match=issuer.pathname.match(/^(.*)\/realms\/([^/]+)$/);if(!match)throw new ApiError(503,'identity_lifecycle_unavailable');
    const url=new URL(`${match[1]}/admin/realms/${match[2]}/${path}`,issuer.origin);
    let response:Response;try{response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(5000),headers:{authorization:`Bearer ${await this.accessToken()}`,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});}catch{throw new ApiError(503,'identity_lifecycle_unavailable');}
    if(response.status===404)throw new ApiError(404,'identity_resource_not_found');
    if(!response.ok){if(response.status===401)this.cached=undefined;throw new ApiError(503,'identity_lifecycle_unavailable');}return response;
  }
  async passkeys(subject:string){
    const response=await this.request(`users/${encodeURIComponent(subject)}/credentials`);
    const raw=await response.json().catch(()=>null);const parsed=z.array(credentialSchema).max(100).safeParse(raw);
    if(!parsed.success)throw new ApiError(503,'identity_lifecycle_unavailable');
    return parsed.data.filter(item=>item.type==='webauthn-passwordless').map(item=>({id:item.id,label:(item.userLabel||'Passkey').slice(0,120),createdAt:item.createdDate?new Date(item.createdDate).toISOString():null}));
  }
  async removePasskey(subject:string,id:string){await this.request(`users/${encodeURIComponent(subject)}/credentials/${encodeURIComponent(id)}`,'DELETE');}
  async logout(subject:string){await this.request(`users/${encodeURIComponent(subject)}/logout`,'POST');}
  async disable(subject:string){await this.request(`users/${encodeURIComponent(subject)}`,'PUT',{enabled:false});await this.logout(subject);}
  async revokeSession(sid:string){try{await this.request(`sessions/${encodeURIComponent(sid)}`,'DELETE');}catch(error){if(!(error instanceof ApiError&&error.status===404))throw error;}}
}
export async function queueIdentityJob(tx:Queryable,actor:{account_id:string;issuer:string;subject:string},kind:'logout'|'disable'|'session'|'credential_delete',sid?:string,credentialId?:string){
  if(kind!=='session')await tx.query('UPDATE app_accounts SET identity_pending=true,login_not_before=now() WHERE id=$1',[actor.account_id]);
  await tx.query('INSERT INTO identity_jobs(id,account_id,kind,issuer,subject,oidc_sid,credential_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),actor.account_id,kind,actor.issuer,actor.subject,sid??null,credentialId??null]);
}
/** Provider work runs after local revocation commits, so synchronous backchannel logout cannot deadlock it. */
export async function runIdentityJobs(db:Database,admin:IdentityAdmin):Promise<void>{
  if(!lifecycleConfigured(admin.config))return;
  for(let index=0;index<10;index++){
    const found=await db.transaction(async tx=>{
      const row=(await tx.query('SELECT * FROM identity_jobs WHERE completed_at IS NULL AND NOT failed AND next_attempt_at<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1')).rows[0];if(!row)return false;
      try{
        if(row.issuer!==admin.config.issuer)throw new ApiError(503,'identity_issuer_mismatch');
        if(row.kind==='credential_delete'){
          await tx.query('SELECT id FROM app_accounts WHERE id=$1 FOR NO KEY UPDATE',[row.account_id]);
          const passkeys=await admin.passkeys(row.subject);
          if(passkeys.some(key=>key.id===row.credential_id)){
            if(passkeys.length<2){await tx.query('UPDATE identity_jobs SET completed_at=now(),failed=true WHERE id=$1',[row.id]);await audit(tx,row.account_id,null,'passkey.removal_blocked',row.id);await queueIdentityJob(tx,{account_id:row.account_id,issuer:row.issuer,subject:row.subject},'logout');return true;}
            await admin.removePasskey(row.subject,row.credential_id);
          }
          await queueIdentityJob(tx,{account_id:row.account_id,issuer:row.issuer,subject:row.subject},'logout');
        }else if(row.kind==='disable')await admin.disable(row.subject);else if(row.kind==='logout')await admin.logout(row.subject);else if(row.kind==='session'&&row.oidc_sid)await admin.revokeSession(row.oidc_sid);else throw new ApiError(503,'identity_job_invalid');
        await tx.query('SELECT id FROM app_accounts WHERE id=$1 FOR NO KEY UPDATE',[row.account_id]);
        await tx.query('UPDATE identity_jobs SET completed_at=now(),attempts=attempts+1 WHERE id=$1',[row.id]);await audit(tx,row.account_id,null,'identity.operation_completed',row.id);
        if(row.kind==='logout'||row.kind==='disable')await tx.query('UPDATE app_accounts SET identity_pending=false WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM identity_jobs WHERE account_id=$1 AND completed_at IS NULL AND kind<>\'session\')',[row.account_id]);
      }catch{
        await tx.query("UPDATE identity_jobs SET attempts=attempts+1,failed=(attempts>=15),next_attempt_at=now()+(LEAST(300,power(2,LEAST(attempts,8))) * interval '1 second') WHERE id=$1",[row.id]);
      }return true;
    });if(!found)break;
  }
}
