import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Database } from '../src/db.js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { decryptJson,digest,encryptJson,pkceChallenge,randomToken } from '../src/crypto.js';
import { migrate } from '../src/migrate.js';
import { authorize } from '../src/authorization.js';

// Requires an isolated, migrated PostgreSQL database. No production authentication bypass exists:
// this test inserts synthetic sessions directly using its separately supplied fixture database URL.
test('PostgreSQL: tenant isolation, CSRF, optimistic concurrency, idempotency, grants and private media',
  {skip:!process.env.TEST_DATABASE_URL},async()=>{
  if (process.env.TEST_MIGRATION_DATABASE_URL) await migrate(process.env.TEST_MIGRATION_DATABASE_URL);
  const mediaDir=await mkdtemp(join(tmpdir(),'avaz-api-test-'));
  const {privateKey,publicKey}=await generateKeyPair('RS256');
  const jwk={...await exportJWK(publicKey),kid:'integration-fixture',alg:'RS256',use:'sig'};
  let tokenResponse: Record<string,unknown>={}; let refreshRejected=false; let tokenParameters=new URLSearchParams();
  const provider=createServer((request,response)=>{
    response.setHeader('content-type','application/json');
    if(request.url?.endsWith('/certs')) {response.end(JSON.stringify({keys:[jwk]}));return;}
    if(request.url?.endsWith('/token')) {
      const chunks:Buffer[]=[];request.on('data',chunk=>chunks.push(chunk));request.on('end',()=>{
        tokenParameters=new URLSearchParams(Buffer.concat(chunks).toString());
        response.statusCode=refreshRejected?400:200;response.end(JSON.stringify(refreshRejected?{error:'invalid_grant'}:tokenResponse));
      });return;
    }
    response.statusCode=404;response.end('{}');
  });
  await new Promise<void>(resolve=>provider.listen(0,'127.0.0.1',resolve));
  const address=provider.address();assert.ok(address&&typeof address==='object');
  const issuer=`http://127.0.0.1:${address.port}/realms/test`;
  const config=loadConfig({APP_ORIGIN:'http://localhost:8088',ALLOW_INSECURE_LOCAL:'true',DATABASE_URL:process.env.TEST_DATABASE_URL,
    OIDC_ISSUER:issuer,OIDC_CLIENT_SECRET:'synthetic-only',MEDIA_DIR:mediaDir,
    SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64')});
  const db=new Database(config.databaseUrl),app=await createApp(config,{db});
  const accountA=randomUUID(),accountB=randomUUID(),tokenA=randomToken(),tokenB=randomToken(),csrfA=randomToken(),csrfB=randomToken();
  const headers=(token=tokenA,csrf=csrfA)=>({cookie:`avaz_local_session=${token}`,origin:config.appOrigin,'x-csrf-token':csrf});
  const seeded=[{id:accountA,token:tokenA,csrf:csrfA},{id:accountB,token:tokenB,csrf:csrfB}];
  try {
    for (const s of seeded) {
      await db.query('INSERT INTO app_accounts(id,issuer,subject,display_name) VALUES($1,$2,$3,$4)',[s.id,config.issuer,s.id,'Synthetic test']);
      await db.query(`INSERT INTO sessions(token_hash,account_id,issuer,subject,csrf_token,encrypted_tokens,auth_time,access_expires_at,expires_at)
        VALUES($1,$2,$3,$7,$4,$5,$6,now()+interval '1 hour',now()+interval '1 hour')`,
        [digest(s.token),s.id,config.issuer,s.csrf,encryptJson({access_token:'fixture',token_type:'Bearer',expires_in:3600},config.encryptionKey!,digest(s.token)),Math.floor(Date.now()/1000),s.id]);
    }
    const invalidPage=await app.inject('/auth/callback?state=synthetic-invalid&error=%3Cscript%3E');
    assert.equal(invalidPage.statusCode,400);assert.match(invalidPage.headers['content-type']!,/text\/html/);
    assert.ok(invalidPage.body.includes('Return to communication'));assert.ok(!invalidPage.body.includes('<script>'));assert.equal(invalidPage.headers['cache-control'],'no-store');
    const login=await app.inject('/auth/login');assert.equal(login.statusCode,302);
    const authorization=new URL(login.headers.location!);
    assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
    const binding=login.cookies.find(c=>c.name==='avaz_local_login')!;assert.ok(binding.value);
    const loginNow=Math.floor(Date.now()/1000);
    const loginId=await new SignJWT({auth_time:loginNow,nonce:authorization.searchParams.get('nonce'),sid:'synthetic-login-sid'})
      .setProtectedHeader({alg:'RS256',kid:jwk.kid}).setIssuer(issuer).setAudience('avaz-bff').setSubject(accountA).setIssuedAt(loginNow).setExpirationTime(loginNow+300).sign(privateKey);
    tokenResponse={access_token:'synthetic-code-access',refresh_token:'synthetic-code-refresh',id_token:loginId,token_type:'Bearer',expires_in:300};
    const callbackUrl='/auth/callback?'+new URLSearchParams({state:authorization.searchParams.get('state')!,code:'synthetic-one-use-code',iss:issuer});
    assert.equal((await app.inject({url:callbackUrl,headers:{cookie:'avaz_local_login=incorrect'}})).statusCode,400);
    const callback=await app.inject({url:callbackUrl,headers:{cookie:`avaz_local_login=${binding.value}`}});
    assert.equal(callback.statusCode,302);
    assert.equal(pkceChallenge(tokenParameters.get('code_verifier')!),authorization.searchParams.get('code_challenge'));
    assert.equal(tokenParameters.get('redirect_uri'),`${config.appOrigin}/auth/callback`);
    const newCookie=callback.cookies.find(c=>c.name==='avaz_local_session')!;
    assert.ok(newCookie.httpOnly);assert.equal(newCookie.sameSite,'Strict');
    assert.equal((await app.inject({url:'/auth/session',headers:{cookie:`avaz_local_session=${newCookie.value}`}})).json().authenticated,true);
    assert.equal((await app.inject({url:callbackUrl,headers:{cookie:`avaz_local_login=${binding.value}`}})).statusCode,400);
    assert.equal((await db.query('SELECT 1 FROM sessions WHERE token_hash=$1',[newCookie.value])).rowCount,0);
    const rejected=await app.inject({method:'POST',url:'/api/profiles',headers:{cookie:headers().cookie,origin:'https://attacker.example'},payload:{name:'Synthetic board'}});
    assert.equal(rejected.statusCode,403);
    const created=await app.inject({method:'POST',url:'/api/profiles',headers:headers(),payload:{name:'Synthetic board'}});
    assert.equal(created.statusCode,201);const profileId=created.json().id;
    const snapshotUrl=`/api/profiles/${profileId}/snapshot`;
    assert.equal((await app.inject({url:snapshotUrl,headers:headers(tokenB,csrfB)})).statusCode,404);
    const mutation={baseRevision:0,mutationId:randomUUID(),snapshot:{words:['synthetic'],unknownRaw:{retained:true}}};
    const put=()=>app.inject({method:'PUT',url:snapshotUrl,headers:headers(),payload:mutation});
    const first=await put();assert.equal(first.statusCode,200);assert.equal(first.json().revision,1);
    const retry=await put();assert.equal(retry.json().replayed,true);assert.equal(retry.json().revision,1);
    const changed=await app.inject({method:'PUT',url:snapshotUrl,headers:headers(),payload:{...mutation,snapshot:{changed:true}}});assert.equal(changed.statusCode,409);
    const conflict=await app.inject({method:'PUT',url:snapshotUrl,headers:headers(),payload:{...mutation,mutationId:randomUUID()}});
    assert.equal(conflict.statusCode,409);assert.equal(conflict.json().revision,1);
    const concurrentBodies=[1,2].map(n=>({baseRevision:1,mutationId:randomUUID(),snapshot:{n,history:[{text:'Synthetic private history'}],raw:{tables:{ZHISTORYDATA:[{ZHISTORY:'Synthetic private history'}],ZPAGESET:[{ZID:1}]}}}}));
    const simultaneous=await Promise.all(concurrentBodies.map(payload=>app.inject({method:'PUT',url:snapshotUrl,headers:headers(),payload})));
    assert.equal(simultaneous.filter(r=>r.statusCode===200).length,1);
    for(let i=0;i<simultaneous.length;i++) if(simultaneous[i]!.statusCode!==200) {
      assert.ok([409,429].includes(simultaneous[i]!.statusCode));
      if(simultaneous[i]!.statusCode===429) assert.equal((await app.inject({method:'PUT',url:snapshotUrl,headers:headers(),payload:concurrentBodies[i]})).statusCode,409);
    }
    const unsolicited=await app.inject({method:'POST',url:`/api/profiles/${profileId}/members`,headers:headers(),payload:{accountId:accountB,role:'communicator'}});assert.equal(unsolicited.statusCode,409);
    // Existing grant fixture: invitation acceptance is exercised by the separate lifecycle integration suite.
    await db.query("INSERT INTO memberships(profile_id,account_id,role) VALUES($1,$2,'caregiver')",[profileId,accountB]);
    const add=await app.inject({method:'POST',url:`/api/profiles/${profileId}/members`,headers:headers(),payload:{accountId:accountB,role:'communicator'}});assert.equal(add.statusCode,200);
    const communicatorRead=await app.inject({url:snapshotUrl,headers:headers(tokenB,csrfB)});
    assert.equal(communicatorRead.statusCode,200);assert.equal(communicatorRead.json().snapshot.history,undefined);
    assert.equal(communicatorRead.json().snapshot.raw.tables.ZHISTORYDATA,undefined);
    assert.deepEqual(communicatorRead.json().snapshot.raw.tables.ZPAGESET,[{ZID:1}]);
    assert.equal((await app.inject({method:'PUT',url:snapshotUrl,headers:headers(tokenB,csrfB),payload:{...mutation,baseRevision:2,mutationId:randomUUID()}})).statusCode,403);
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ0kAAAAASUVORK5CYII=';
    const upload=await app.inject({method:'POST',url:`/api/media?profileId=${profileId}`,headers:headers(),payload:{mimeType:'image/png',dataBase64:png}});
    assert.equal(upload.statusCode,201);const mediaId=upload.json().id;
    assert.equal((await app.inject({url:`/api/media/${mediaId}`,headers:headers(tokenB,csrfB)})).statusCode,200);
    await app.inject({method:'DELETE',url:`/api/profiles/${profileId}/members/${accountB}`,headers:headers()});
    assert.equal((await app.inject({url:`/api/media/${mediaId}`,headers:headers(tokenB,csrfB)})).statusCode,404);
    const backup=await app.inject({method:'POST',url:`/api/profiles/${profileId}/backups`,headers:headers(),payload:{label:'Synthetic recovery'}});assert.equal(backup.statusCode,201);
    assert.equal((await app.inject({method:'DELETE',url:`/api/media/${mediaId}`,headers:headers()})).statusCode,409);
    const restored=await app.inject({url:`/api/profiles/${profileId}/backups/${backup.json().id}`,headers:headers()});assert.equal(restored.json().revision,2);
    const audit=await app.inject({url:`/api/audit?profileId=${profileId}`,headers:headers()});
    assert.ok(audit.json().events.length>0);assert.ok(!audit.body.includes('Synthetic recovery'));assert.ok(!audit.body.includes('unknownRaw'));
    await assert.rejects(db.query('DELETE FROM audit_events WHERE id=$1',[randomUUID()]),(error:unknown)=>(error as {code?:string}).code==='42501');
    await db.query('INSERT INTO memberships(profile_id,account_id,role) VALUES($1,$2,\'caregiver\')',[profileId,accountB]);
    const revoker=await db.pool!.connect(),writer=await db.pool!.connect();
    try {
      await revoker.query('BEGIN');await revoker.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE',[profileId]);
      await revoker.query('DELETE FROM memberships WHERE profile_id=$1 AND account_id=$2',[profileId,accountB]);
      await writer.query('BEGIN');const writerPid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      const pendingWrite=authorize(writer,accountB,profileId,'write',true).then(()=>({allowed:true,code:''}),error=>({allowed:false,code:error.code}));
      let waiting=false;
      for(let i=0;i<100;i++) {
        waiting=!!(await db.query('SELECT 1 FROM pg_locks WHERE pid=$1 AND granted=false',[writerPid])).rowCount;
        if(waiting)break;await new Promise(resolve=>setTimeout(resolve,5));
      }
      assert.ok(waiting,'Writer must be waiting on the revocation lock before commit');
      await revoker.query('COMMIT');
      assert.deepEqual(await pendingWrite,{allowed:false,code:'profile_not_found'});
    } finally {await revoker.query('ROLLBACK');await writer.query('ROLLBACK');writer.release();revoker.release();}
    const disabler=await db.pool!.connect();
    try {
      await disabler.query('BEGIN');
      const blockerPid=(await disabler.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await disabler.query('UPDATE app_accounts SET disabled_at=now() WHERE id=$1',[accountB]);
      const pendingCreate=app.inject({method:'POST',url:'/api/profiles',headers:headers(tokenB,csrfB),payload:{name:'Synthetic disabled race'}}).then(response=>response);
      let waiting=false;
      for(let i=0;i<100;i++) {
        waiting=!!(await db.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',[blockerPid])).rowCount;
        if(waiting)break;await new Promise(resolve=>setTimeout(resolve,5));
      }
      assert.ok(waiting,'Profile creation must wait for concurrent account disable before commit');
      await disabler.query('COMMIT');
      const denied=await pendingCreate;
      assert.equal(denied.statusCode,403);assert.equal(denied.json().error.code,'account_unavailable');
      assert.equal((await db.query('SELECT 1 FROM profiles WHERE owner_id=$1',[accountB])).rowCount,0);
    } finally {
      await disabler.query('ROLLBACK');disabler.release();
      await db.query('UPDATE app_accounts SET disabled_at=NULL WHERE id=$1',[accountB]);
    }
    await db.query('UPDATE sessions SET auth_time=$2 WHERE token_hash=$1',[digest(tokenA),Math.floor(Date.now()/1000)-600]);
    assert.equal((await app.inject({method:'DELETE',url:`/api/profiles/${profileId}`,headers:headers()})).json().error.code,'step_up_required');
    const now=Math.floor(Date.now()/1000);
    const freshId=await new SignJWT({auth_time:now}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).setIssuer(issuer).setAudience('avaz-bff').setSubject(accountA).setIssuedAt(now).setExpirationTime(now+300).sign(privateKey);
    tokenResponse={access_token:'refreshed-synthetic',refresh_token:'rotated-synthetic',id_token:freshId,token_type:'Bearer',expires_in:300};
    await db.query('UPDATE sessions SET access_expires_at=now()-interval \'1 minute\',encrypted_tokens=$2 WHERE token_hash=$1',
      [digest(tokenA),encryptJson({access_token:'old',refresh_token:'refresh-valid',token_type:'Bearer',expires_in:1},config.encryptionKey!,digest(tokenA))]);
    assert.equal((await app.inject({url:'/auth/session',headers:headers()})).json().authenticated,true);
    const refreshed=await db.query('SELECT encrypted_tokens FROM sessions WHERE token_hash=$1',[digest(tokenA)]);
    assert.equal(decryptJson<{refresh_token:string}>(refreshed.rows[0].encrypted_tokens,config.encryptionKey!,digest(tokenA)).refresh_token,'rotated-synthetic');
    const logout=await new SignJWT({events:{'http://schemas.openid.net/event/backchannel-logout':{}}}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).setIssuer(issuer).setAudience('avaz-bff').setSubject(accountA).setIssuedAt(now).setJti(randomUUID()).sign(privateKey);
    const revoke=()=>app.inject({method:'POST',url:'/auth/backchannel-logout',headers:{'content-type':'application/x-www-form-urlencoded'},payload:new URLSearchParams({logout_token:logout}).toString()});
    assert.equal((await revoke()).statusCode,200);assert.equal((await revoke()).statusCode,200);
    assert.equal((await app.inject({url:'/auth/session',headers:headers()})).json().authenticated,false);
    assert.equal((await app.inject({url:'/auth/session',headers:headers(tokenB,csrfB)})).json().authenticated,true);
    refreshRejected=true;
    await db.query('UPDATE sessions SET access_expires_at=now()-interval \'1 minute\',encrypted_tokens=$2 WHERE token_hash=$1',
      [digest(tokenB),encryptJson({access_token:'old',refresh_token:'revoked-test',token_type:'Bearer',expires_in:1},config.encryptionKey!,digest(tokenB))]);
    assert.equal((await app.inject({url:'/auth/session',headers:headers(tokenB,csrfB)})).json().authenticated,false);
    assert.equal((await db.query('SELECT 1 FROM sessions WHERE token_hash=$1',[digest(tokenB)])).rowCount,0);
  } finally {
    await db.query('DELETE FROM profiles WHERE owner_id=ANY($1::uuid[])',[[accountA,accountB]]);
    await db.query('DELETE FROM app_accounts WHERE id=ANY($1::uuid[])',[[accountA,accountB]]);
    await app.close();await rm(mediaDir,{recursive:true,force:true});
    await new Promise<void>((resolve,reject)=>provider.close(e=>e?reject(e):resolve()));
  }
});
