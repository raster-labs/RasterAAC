export interface Session {authenticated:boolean;available?:boolean;account?:{id:string;displayName:string};csrfToken?:string;expiresAt?:string;authTime?:number}
let session:Session={authenticated:false};
export async function getSession():Promise<Session>{try{session=await api<Session>('/auth/session');return session;}catch{return {authenticated:false,available:false};}}
export async function api<T=unknown>(url:string,init:RequestInit={},fetcher:typeof fetch=fetch):Promise<T>{
  const hasBody=init.body!==undefined&&init.body!==null;
  const response=await fetcher(url,{...init,credentials:'same-origin',headers:{...(hasBody?{'content-type':'application/json'}:{}),...(session.csrfToken?{'x-csrf-token':session.csrfToken}:{}),...init.headers},signal:init.signal??AbortSignal.timeout(20000)});
  const value=await response.json().catch(()=>null);
  if(!response.ok){const error=new Error(value?.error?.message??(response.status===409?'Another device changed this profile. Download it separately before merging.':`Request failed (${response.status}).`));Object.assign(error,{status:response.status,details:value});throw error;}
  return value as T;
}
export async function signOut(){const value=await api<{logoutUrl?:string}>('/auth/logout',{method:'POST',body:'{}'});session={authenticated:false};if(value.logoutUrl)location.assign(value.logoutUrl);else location.reload();}
