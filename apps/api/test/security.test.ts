import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { canonicalJson, decryptJson, encryptJson, pkceChallenge } from '../src/crypto.js';
import { permits } from '../src/authorization.js';
import { decodeBase64, validateMedia } from '../src/media.js';
import { validateSnapshot } from '../src/profiles.js';
import { createApp } from '../src/app.js';

test('token encryption rejects changed session context, ciphertext and key',()=>{
  const key=randomBytes(32), encrypted=encryptJson({refresh_token:'synthetic-test-token'},key,'session-one');
  assert.deepEqual(decryptJson(encrypted,key,'session-one'),{refresh_token:'synthetic-test-token'});
  assert.throws(()=>decryptJson(encrypted,key,'session-two'));
  assert.throws(()=>decryptJson(encrypted,randomBytes(32),'session-one'));
  const parts=encrypted.split('.'); const bytes=Buffer.from(parts[3]!,'base64url'); bytes[0]=bytes[0]!^1;parts[3]=bytes.toString('base64url');
  assert.throws(()=>decryptJson(parts.join('.'),key,'session-one'));
});
test('PKCE uses the RFC7636 S256 vector',()=>{
  assert.equal(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});
test('configuration rejects public plaintext, invalid key and realm mismatch',()=>{
  assert.throws(()=>loadConfig({APP_ORIGIN:'http://aac.example',ALLOW_INSECURE_LOCAL:'true'}));
  assert.throws(()=>loadConfig({APP_ORIGIN:'https://aac.example',SESSION_ENCRYPTION_KEY:'not-a-key'}));
  assert.throws(()=>loadConfig({APP_ORIGIN:'https://aac.example',OIDC_ISSUER:'https://auth.example/realms/one',OIDC_INTERNAL_URL:'http://keycloak:8080/realms/two'}));
});
test('auditors cannot read communication data and communicators cannot author',()=>{
  assert.equal(permits('auditor','read'),false);assert.equal(permits('auditor','audit'),true);
  assert.equal(permits('communicator','write'),false);assert.equal(permits('communicator','read'),true);
  assert.equal(permits('caregiver','manage'),false);assert.equal(permits('owner','manage'),true);
});
test('snapshot hashing ignores object-key order but preserves arrays and rejects unsafe/deep payloads',()=>{
  assert.equal(canonicalJson({b:2,a:[1,2]}),canonicalJson({a:[1,2],b:2}));
  assert.notEqual(canonicalJson({a:[1,2]}),canonicalJson({a:[2,1]}));
  assert.throws(()=>validateSnapshot(JSON.parse('{"__proto__":{"admin":true}}'),1024));
  let deep:Record<string,unknown>={};for(let i=0;i<70;i++) deep={child:deep};
  assert.throws(()=>validateSnapshot(deep,1024*1024));
  assert.throws(()=>validateSnapshot({large:'a'.repeat(200)},100));
});
test('media rejects SVG, mismatched MIME, invalid base64 and image decompression dimensions',()=>{
  assert.throws(()=>validateMedia(Buffer.from('<svg onload="alert(1)"/>'),'image/svg+xml'));
  assert.throws(()=>decodeBase64('not a canonical encoded value'));
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ0kAAAAASUVORK5CYII=','base64');
  validateMedia(png,'image/png');assert.throws(()=>validateMedia(png,'audio/mpeg'));
  const bomb=Buffer.from(png);bomb.writeUInt32BE(100000,16);assert.throws(()=>validateMedia(bomb,'image/png'));
});
test('unconfigured API stays live, fails closed for cloud data, and exposes no fake services',async()=>{
  const app=await createApp(loadConfig({APP_ORIGIN:'http://localhost:8088',ALLOW_INSECURE_LOCAL:'true'}));
  try {
    assert.equal((await app.inject('/api/health/live')).statusCode,200);
    assert.equal((await app.inject('/api/health/ready')).statusCode,503);
    assert.equal((await app.inject('/api/profiles')).statusCode,503);
    assert.deepEqual((await app.inject('/auth/session')).json(),{authenticated:false,available:false});
    const capability=(await app.inject('/api/capabilities')).json();assert.equal(capability.payments,false);assert.equal(capability.profiles,false);
    const bad=await app.inject({method:'POST',url:'/api/profiles',payload:{name:'Synthetic'}});
    assert.equal(bad.statusCode,503);assert.deepEqual(bad.json(),{error:{code:'identity_unavailable'}});
    const delNoCt=await app.inject({method:'DELETE',url:'/api/profiles/00000000-0000-4000-8000-000000000001'});
    assert.notEqual(delNoCt.statusCode,400);assert.equal(delNoCt.statusCode,503);
  } finally {await app.close();}
});
