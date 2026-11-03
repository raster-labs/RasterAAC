import test from 'node:test';
import assert from 'node:assert/strict';
import {createStarterProfile} from '@avaz/domain';
import {selectCloudMedia} from './cloud-media';
test('cloud upload selection excludes canceled draft media and unused picture records',async()=>{
 const board=createStarterProfile();const card=board.placements['starter:40:core:0'];card.image='media:visible';board.pictures.unused={id:'unused',label:'not used',image:'media:private-sentinel'};
 const entries=[{id:'visible',data:'intended'},{id:'private-sentinel',data:'canceled private recording'},{id:'old-undo',data:'old recovery'}];
 const posted:string[]=[];const post=async(item:{id:string})=>{posted.push(item.id);};for(const item of selectCloudMedia(board,entries))await post(item);
 assert.deepEqual(posted,['visible']);assert.throws(()=>selectCloudMedia(board,entries.filter(item=>item.id!=='visible')),/missing/);
});
test('saved announcement recordings are shared while unused announcement preferences stay local',()=>{
 const board=createStarterProfile();board.settings.mistake_button_audio_type='customAudio';board.settings.mistake_button_audio_data='media:announcement';
 const media=[{id:'announcement'},{id:'canceled-draft'}];assert.deepEqual(selectCloudMedia(board,media),[media[0]]);
 board.settings.mistake_button_audio_type='original';assert.deepEqual(selectCloudMedia(board,media),[]);
});
