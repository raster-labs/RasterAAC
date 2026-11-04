import test from 'node:test';
import assert from 'node:assert/strict';
import {retireBootstrap,verifyOperator,operatorRoles} from './operator-bootstrap-policy.mjs';
const verified={verified:true,masterRealmDenied:true};
const temporary={id:'00000000-0000-4000-8000-000000000001',username:'local-admin',attributes:{is_temporary_admin:['true']}};
test('bootstrap retirement requires verified replacement and exact temporary identity before any mutation',async()=>{
 for(const user of [{...temporary,username:'another-admin'},{...temporary,attributes:{}},{...temporary,id:'unsafe'}]){let mutations=0;await assert.rejects(retireBootstrap(async(_route,method='GET')=>{if(method!=='GET')mutations++;return Response.json([user]);},verified));assert.equal(mutations,0);}
 let called=false;await assert.rejects(retireBootstrap(async()=>{called=true;return Response.json([]);},{verified:true,masterRealmDenied:false}));assert.equal(called,false);
});
test('retirement disables only selected bootstrap then logs out; it never deletes a user',async()=>{const calls=[];const result=await retireBootstrap(async(route,method='GET',body)=>{calls.push({route,method,body});return method==='GET'?Response.json([temporary]):new Response(null,{status:204});},verified);assert.equal(result.bootstrapDisabled,true);assert.deepEqual(calls.map(x=>x.method),['GET','PUT','POST']);assert.deepEqual(calls[1].body,{enabled:false});assert.ok(calls.slice(1).every(x=>x.route.startsWith('users/'+temporary.id)));});
test('failure disabling bootstrap cannot proceed to logout or claim success',async()=>{let logout=false;await assert.rejects(retireBootstrap(async(route,method='GET')=>{if(route.endsWith('/logout'))logout=true;return method==='GET'?Response.json([temporary]):new Response(null,{status:500});},verified));assert.equal(logout,false);});
test('operator verification rejects excess roles and any master-realm permission',async()=>{
 for(const [roles,masterStatus]of [[['realm-admin'],403],[operatorRoles,200]]){const token='header.'+Buffer.from(JSON.stringify({resource_access:{'realm-management':{roles}}})).toString('base64url')+'.signature';await assert.rejects(verifyOperator({identityFetch:async route=>route.includes('/token')?Response.json({access_token:token}):new Response('{}',{status:route.includes('/master/')?masterStatus:200})},'synthetic-only'));}
});
test('a failed logout preserves the completed bootstrap-disable evidence before surfacing failure',async()=>{let recorded=false;await assert.rejects(retireBootstrap(async(route,method='GET')=>method==='GET'?Response.json([temporary]):new Response(null,{status:route.endsWith('/logout')?500:204}),verified,()=>{recorded=true;}));assert.equal(recorded,true);});
