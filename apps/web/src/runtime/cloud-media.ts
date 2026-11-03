import {type Board} from '@avaz/domain';
/** Only bindings reachable from the current vocabulary may be shared. Draft/recovery blobs stay local. */
export function currentMediaReferences(board:Board):Set<string>{
 const ids=new Set<string>();
 for(const card of Object.values(board.placements)){
  const image=card.image??(card.pictureId?board.pictures[card.pictureId]?.image:undefined);
  for(const value of [image,card.audio])if(value?.startsWith('media:'))ids.add(value.slice(6));
 }
 const type=board.settings.mistake_button_audio_type,value=board.settings.mistake_button_audio_data;
 if((type==='customAudio'||type==='tts')&&typeof value==='string'&&value.startsWith('media:'))ids.add(value.slice(6));
 return ids;
}
export function selectCloudMedia<T extends {id:string}>(board:Board,media:T[]):T[]{
 const required=currentMediaReferences(board),available=new Map(media.map(item=>[item.id,item]));
 return [...required].map(id=>{const item=available.get(id);if(!item)throw new Error('A referenced local media file is missing. Restore it before cloud upload.');return item;});
}
