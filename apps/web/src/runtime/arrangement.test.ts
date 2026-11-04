import test from 'node:test';
import assert from 'node:assert/strict';
import { type Card, createStarterProfile, freezeCards, setFrozenPanelEnabled } from '@avaz/domain';
import { arrangeCards, arrangementIssue, captionCompare, mistakeAnnouncement, folderCards } from './arrangement';
const card = (id:string,label:string,col:number,kind:Card['kind']='word'):Card=>({id,label,col,row:0,grid:40,parentId:'folder',kind});
test('alphabetical display reserves folder slots and never edits saved positions',()=>{
 const input=[card('z','Zebra',0),card('folder','Animals',1,'folder'),card('a','apple',4),card('hidden','bear',5)];input[3].hidden=true;
 const output=arrangeCards(input,8,true);assert.equal(output.find(c=>c.id==='folder')?.col,1);assert.equal(output.find(c=>c.id==='a')?.col,0);assert.equal(output.find(c=>c.id==='hidden')?.col,2);assert.equal(output.find(c=>c.id==='z')?.col,3);assert.equal(input[2].col,4);
 input[3].hidden=false;assert.equal(arrangeCards(input,8,true).find(c=>c.id==='z')?.col,3);
 assert.equal(arrangeCards(input,8,false),input);
});
test('numeric captions compare numerically only when both are full integers',()=>{
 assert.ok(captionCompare('2','10')<0);assert.ok(captionCompare('90071992547409930','90071992547409931')<0);assert.ok(captionCompare('2','10 cats')>0);assert.equal(captionCompare('APPLE','apple'),0);
});
test('spanned folder slots stay reserved and word spans do not overlap them',()=>{
 const folder={...card('folder','Folder',1,'folder'),rowSpan:2,colSpan:2};const word={...card('word','word',0),colSpan:2};const out=arrangeCards([folder,word],4,true);assert.equal(out.find(c=>c.id==='word')?.row,2);assert.equal(out.find(c=>c.id==='word')?.col,0);
});
test('imported huge spans have bounded visible work and oversized policies retain stored positions',()=>{
 const input=[{...card('folder','Folder',1,'folder'),rowSpan:Number.MAX_SAFE_INTEGER,colSpan:Number.MAX_SAFE_INTEGER},card('word','word',0)];
 assert.equal(arrangeCards(input,8,true,5).find(c=>c.id==='word')?.col,0);
 const large=Array.from({length:10001},(_,index)=>card(String(index),'word',index%8));
 assert.ok(arrangementIssue(large,8,5));assert.equal(arrangeCards(large,8,true,5),large);
});
test('mistake announcement retains source type/data without changing sentence or board data',()=>{
 const board=createStarterProfile();assert.equal(mistakeAnnouncement(board).label,'I made a mistake');
 board.settings.mistake_button_audio_type='tts';board.settings.mistake_button_audio_data='Let me try again';assert.equal(mistakeAnnouncement(board).audio,'Let me try again');
 board.settings.mistake_button_audio_type='customAudio';board.settings.mistake_button_audio_data='media:recording';assert.equal(mistakeAnnouncement(board).audio,'media:recording');
 board.settings.mistake_button_audio_type='original';assert.equal(mistakeAnnouncement(board).audio,undefined);
});
test('a pinned card leaves the main grid but stays in its original folder book and returns to its saved slot',()=>{
 const board=createStarterProfile(),word=folderCards(board,board.homeId)[0]!;
 const frozen=freezeCards(board,[word.id]);
 assert.equal(folderCards(frozen,board.homeId).some(item=>item.id===word.id),false);
 const exported=folderCards(frozen,board.homeId,undefined,false,{includeFrozen:true}).find(item=>item.id===word.id)!;
 assert.equal(exported.label,word.label);
 const restored=folderCards(setFrozenPanelEnabled(frozen,false),board.homeId).find(item=>item.id===word.id)!;
 assert.deepEqual([restored.row,restored.col],[word.row,word.col]);
 assert.deepEqual(frozen.placements[word.id],board.placements[word.id]);
});
