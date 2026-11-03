import test from 'node:test';
import assert from 'node:assert/strict';
import {createStarterProfile,effectiveProps,validateBoard} from '@avaz/domain';
import {applyCardEdits,copiedCards} from './editing';
test('linked hide and position edits leave original and other occurrences untouched',()=>{
 const board=createStarterProfile();const link=board.placements['starter:40:clothes:colors-link'];const word=board.placements['starter:40:colors:0'];const next=applyCardEdits(board,[{...word,hidden:true,row:8}],link.id);
 assert.equal(next.placements[word.id].row,word.row);assert.equal(next.placements[word.id].hidden,undefined);assert.equal(effectiveProps(next,word,link.id).hidden,true);assert.equal(effectiveProps(next,word,link.id).row,8);assert.equal(effectiveProps(next,word,'other').hidden,undefined);
 assert.throws(()=>applyCardEdits(board,[{...word,label:'changed'}],link.id),/original folder/);
 assert.throws(()=>applyCardEdits(board,[{...word,col:100}],link.id),/valid row/);
});
test('cross-grid copy remaps jump action and rejects absent target',()=>{
 const board=createStarterProfile();const changed={...board,grid:8 as const,homeId:board.homeIds[8]!};const word=board.placements['starter:40:core:0'];
 const [copy]=copiedCards(changed,[{...word,action:{type:'jump',targetId:'starter:40:colors'}}],changed.homeId,12,4);
 assert.equal(copy.action?.type==='jump'&&copy.action.targetId,'starter:8:colors');
 assert.throws(()=>copiedCards(changed,[{...word,action:{type:'jump',targetId:'missing'}}],changed.homeId,12,4),/matching target/);
});
test('cross-grid copy remaps folder pointers and creates distinct identity',()=>{
 const board=createStarterProfile();const original=board.placements['starter:40:colors'];const changed={...board,grid:8 as const,homeId:board.homeIds[8]!};const copies=copiedCards(changed,[original],changed.homeId,11,4);assert.equal(copies[0].grid,8);assert.equal(copies[0].pointer,'starter:8:colors');assert.notEqual(copies[0].levelId,original.levelId);validateBoard(applyCardEdits(changed,copies));
});
