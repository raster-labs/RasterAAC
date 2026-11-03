import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile, type Card } from '@avaz/domain';
import { cardEffect, sentenceText, predict, applyPrediction } from './communication';
test('folder speech never appends a sentence word; pointer opens its target',()=>{
 const board=createStarterProfile();const linked=Object.values(board.placements).find(c=>c.grid===40&&c.pointer)!;
 const result=cardEffect(board,linked);assert.ok(result.speech);assert.equal(result.token,undefined);assert.equal(result.route?.id,linked.pointer);assert.equal(result.route?.linkedContext,linked.id);
});
test('missing explicit jump still suppresses automatic return without losing token',()=>{
 const board=createStarterProfile();board.settings.auto_home_on=true;const card:Card={id:'test',label:'go',kind:'word',grid:40,row:0,col:0,parentId:board.homeId,action:{type:'jump',targetId:'missing'},extra:{autoBack:true}};
 const effect=cardEffect(board,card);assert.equal(effect.token?.text,'go');assert.ok(effect.error);assert.equal(effect.returnHome,undefined);assert.equal(effect.returnBack,undefined);
});
test('speech source codes and automatic return priority remain separate',()=>{
 const board=createStarterProfile();const word=Object.values(board.placements).find(c=>c.grid===40&&c.kind==='word')!;
 board.settings.tts_what_to_speak=0;board.settings.auto_home_on=true;const result=cardEffect(board,{...word,extra:{autoBack:true}});assert.equal(result.speech,undefined);assert.equal(result.returnHome,true);assert.equal(result.returnBack,undefined);assert.ok(result.token);
 board.settings.tts_what_to_speak=2;assert.ok(cardEffect(board,word).speech);assert.equal(cardEffect(board,board.placements[board.homeId]).speech,undefined);
});
test('prediction uses vocabulary and saved context and respects disabled setting',()=>{
 const board=createStarterProfile();board.phrases=[{id:'p',text:'I want water'}];const result=predict(board,'I want w');assert.ok(result.includes('water'));assert.equal(applyPrediction('I want w','water'),'I want water ');board.settings.prediction_on=false;assert.deepEqual(predict(board,'w'),[]);
});
test('message punctuation does not gain an extra preceding space',()=>{assert.equal(sentenceText([{id:'1',text:'hello'},{id:'2',text:','},{id:'3',text:'friend'}]),'hello, friend');});
test('null jump identifier allows auto-return; a present missing target suppresses it',()=>{
 const board=createStarterProfile();board.settings.auto_home_on=true;const word=Object.values(board.placements).find(c=>c.grid===40&&c.kind==='word')!;
 assert.equal(cardEffect(board,{...word,action:{type:'jump',targetId:null}}).returnHome,true);
 assert.equal(cardEffect(board,{...word,action:{type:'jump',targetId:'missing'}}).returnHome,undefined);
});
test('auto-back reads the displayed folder isAutoBack and respects path depth',()=>{
 const board=createStarterProfile();const word=Object.values(board.placements).find(c=>c.grid===40&&c.kind==='word')!;
 board.placements[word.parentId!].extra={isAutoBack:true};
 assert.equal(cardEffect(board,word,{folderId:word.parentId!,pathDepth:2}).returnBack,true);
 assert.equal(cardEffect(board,word,{folderId:word.parentId!,pathDepth:1}).returnBack,undefined);
 board.placements[word.parentId!].extra={};
 assert.equal(cardEffect(board,{...word,extra:{autoBack:true,isAutoBack:true}},{pathDepth:2}).returnBack,undefined);
});
test('YouTube retains ordinary auto-return but online card speech is suppressed',()=>{
 const board=createStarterProfile();board.settings.auto_home_on=true;const word=Object.values(board.placements).find(c=>c.grid===40&&c.kind==='word')!;
 const video:Card={...word,action:{type:'youtube',videoId:'abcdefghijk'}};
 const online=cardEffect(board,video,{online:true});assert.ok(online.video);assert.ok(online.token);assert.equal(online.returnHome,true);assert.equal(online.speech,undefined);
 assert.ok(cardEffect(board,video,{online:false}).speech);
});
test('jump cannot open another preset while ordinary folder routing remains first',()=>{
 const board=createStarterProfile();const word=Object.values(board.placements).find(c=>c.grid===40&&c.kind==='word')!;
 const result=cardEffect(board,{...word,action:{type:'jump',targetId:board.homeIds[24]!}});assert.ok(result.error);assert.equal(result.route,undefined);
 const folder=board.placements['starter:40:feel'];assert.equal(cardEffect(board,{...folder,action:{type:'jump',targetId:board.homeId}}).route?.id,folder.id);
});
