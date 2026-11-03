import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Oidc } from '../src/oidc.js';
import { loadConfig } from '../src/config.js';

test('signed ID/logout tokens enforce issuer, audience, nonce, expiry and logout event',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const jwk={...await exportJWK(publicKey),kid:'synthetic-test-key',alg:'RS256',use:'sig'};
  const server=createServer((_req,res)=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({keys:[jwk]}));});
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();assert.ok(address&&typeof address==='object');
  const issuer=`http://127.0.0.1:${address.port}/realms/test`;
  const config=loadConfig({APP_ORIGIN:'http://localhost:8088',ALLOW_INSECURE_LOCAL:'true',DATABASE_URL:'postgres://unused',
    OIDC_ISSUER:issuer,OIDC_CLIENT_SECRET:'synthetic-only',SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64')});
  const oidc=new Oidc(config),now=Math.floor(Date.now()/1000);
  const sign=(claims:Record<string,unknown>)=>new SignJWT(claims).setProtectedHeader({alg:'RS256',kid:jwk.kid}).sign(privateKey);
  const base={iss:issuer,aud:'avaz-bff',sub:'synthetic-sub',iat:now,exp:now+120,auth_time:now,nonce:'expected'};
  try {
    assert.equal((await oidc.idToken(await sign(base),'expected')).sub,'synthetic-sub');
    await assert.rejects(oidc.idToken(await sign({...base,iss:'https://wrong.example'}),'expected'));
    await assert.rejects(oidc.idToken(await sign({...base,aud:'another-client'}),'expected'));
    await assert.rejects(oidc.idToken(await sign(base),'wrong'));
    await assert.rejects(oidc.idToken(await sign({...base,exp:now-60}),'expected'));
    await assert.rejects(oidc.idToken(await sign({...base,aud:['avaz-bff','other'],azp:'other'}),'expected'));
    const logout={iss:issuer,aud:'avaz-bff',iat:now,jti:'synthetic-jti',sid:'synthetic-sid',events:{'http://schemas.openid.net/event/backchannel-logout':{}}};
    assert.equal((await oidc.logoutToken(await sign(logout))).sid,'synthetic-sid');
    await assert.rejects(oidc.logoutToken(await sign({...logout,nonce:'forbidden'})));
    await assert.rejects(oidc.logoutToken(await sign({...logout,events:{}})));
    await assert.rejects(oidc.logoutToken(await sign({...logout,iat:now-600})));
  } finally {await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
});
