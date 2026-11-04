import { type Board, type Card, resolveFolder, homeForGrid } from '@avaz/domain';
import { localPredictions } from './prediction';
export interface Location { id:string; label:string; linkedContext?:string; frozen?:true }
export interface Token { id:string; text:string; cardId?:string; sourceText?:string; symbol?:string; image?:string; audio?:string }
export interface TapResult { token?:Token; speech?:Card; route?:Location; returnHome?:boolean; returnBack?:boolean; error?:string; video?:Extract<NonNullable<Card['action']>,{type:'youtube'}> }
export interface TapContext { folderId?:string; pathDepth?:number; online?:boolean }
export function cardEffect(board:Board,card:Card,context:TapContext={}):TapResult {
  const result:TapResult={};
  const policy=Number(board.settings.tts_what_to_speak??1);
  const online=context.online??(typeof navigator!=='undefined'&&navigator.onLine);
  if(!(online&&card.action?.type==='youtube')&&(policy===1||policy===2&&card.kind==='word'))result.speech=card;
  if(card.kind==='word')result.token={id:crypto.randomUUID(),text:card.label,sourceText:card.label,cardId:card.id,symbol:card.symbol,image:card.image,audio:card.audio};
  // CATEGORY routing precedes the ordinary TEMPLATE action/auto-return branch.
  if(card.kind==='folder') {
    try{const target=resolveFolder(board,card);result.route={id:target.parentId,label:card.label,linkedContext:target.linkedContext};}catch(e){result.error=(e as Error).message;}
    return result;
  }
  if(card.action?.type==='jump'&&card.action.targetId!==null) {
    const target=card.action.targetId&&board.placements[card.action.targetId];
    if(target&&target.kind==='folder'&&target.grid===board.grid)try{const folder=resolveFolder(board,target);result.route={id:folder.parentId,label:target.label,linkedContext:card.action.linkedPagesetId??folder.linkedContext};}catch(e){result.error=(e as Error).message;}
    else result.error='The linked page is unavailable. Your message is still here.';
    return result; // A non-null identifier is handled even when later lookup fails.
  }
  if(card.action?.type==='youtube')result.video=card.action;
  if(card.action?.type==='unknown')result.error='This imported action is not supported yet.';
  const folder=board.placements[context.folderId??card.parentId??''];
  const depth=context.pathDepth??(folder?.id===board.homeId?1:2);
  if(board.settings.auto_home_on===true)result.returnHome=true;
  else if(folder?.extra?.isAutoBack===true&&depth>1)result.returnBack=true;
  return result;
}
export function homeLocation(board:Board):Location {const id=homeForGrid(board,board.grid);return {id,label:'Home'};}
export function sentenceText(tokens:Token[]):string {return tokens.map(t=>t.text).join(' ').replace(/\s+([,.!?;:])/g,'$1');}
export function predict(board:Board,text:string):string[] {return localPredictions(board,text).map(p=>p.word);}
export function applyPrediction(text:string,word:string):string{return text.replace(/\S*$/,word+' ');}
export function formatError(error:unknown):string {return error instanceof Error?error.message:'The operation could not be completed.';}
