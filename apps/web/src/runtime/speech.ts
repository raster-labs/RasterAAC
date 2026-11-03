import { classifyAudio, type Board, type Card } from '@avaz/domain';
import { repository } from '../data';
import { type Token, sentenceText } from './communication';
export class SpeechEngine {
  private audio:HTMLAudioElement|undefined;
  private objectUrl:string|undefined;
  private generation=0;
  private settle:((completed:boolean)=>void)|undefined;
  stop(){this.generation++;this.settle?.(false);this.settle=undefined;window.speechSynthesis?.cancel();this.audio?.pause();this.audio=undefined;if(this.objectUrl)URL.revokeObjectURL(this.objectUrl);this.objectUrl=undefined;}
  voices(){return window.speechSynthesis?.getVoices()??[];}
  async speak(text:string,board:Board):Promise<boolean>{
    this.stop();
    if(!text.trim())return false;
    if(!('speechSynthesis' in window))throw new Error('Speech is unavailable in this browser. You can show or share your message.');
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang=String(board.settings.web_voice_language??board.language.replace('_','-'));
    utterance.rate=Math.max(.4,Math.min(1.8,Number(board.settings.web_voice_rate??.9)));
    utterance.pitch=Math.max(.5,Math.min(1.5,Number(board.settings.web_voice_pitch??1)));
    utterance.voice=this.voices().find(v=>v.voiceURI===board.settings.web_voice_uri)??this.voices().find(v=>v.lang.toLowerCase()===utterance.lang.toLowerCase())??null;
    const generation=this.generation;
    return new Promise((resolve,reject)=>{this.settle=resolve;utterance.onend=()=>{if(generation===this.generation)this.settle=undefined;resolve(generation===this.generation);};utterance.onerror=e=>{if(generation===this.generation)this.settle=undefined;e.error==='interrupted'||e.error==='canceled'?resolve(false):reject(new Error('Speech could not play. Check the selected voice and device sound.'));};window.speechSynthesis.speak(utterance);});
  }
  async card(card:Card,board:Board,onNotice:(s:string)=>void):Promise<boolean>{
    const audio=classifyAudio(card.audio,card.label);
    if(audio.kind==='tts')return this.speak(audio.value,board);
    this.stop();const generation=this.generation;
    const entry=audio.value.startsWith('media:')?await repository.getMedia(board.id,audio.value.slice(6)):undefined;
    if(generation!==this.generation)return false;
    if(!entry){onNotice('Recording unavailable. Speaking the card caption.');return this.speak(card.label,board);}
    const blob=entry instanceof Blob?entry:(entry as {blob:Blob}).blob;
    if(!blob){onNotice('Recording unavailable. Speaking the card caption.');return this.speak(card.label,board);}
    this.objectUrl=URL.createObjectURL(blob);const player=new Audio(this.objectUrl);this.audio=player;
    return new Promise((resolve,reject)=>{this.settle=resolve;player.onended=()=>{if(generation===this.generation)this.settle=undefined;resolve(generation===this.generation);};player.onerror=()=>{if(generation===this.generation)this.settle=undefined;reject(new Error('This recording could not be decoded. Select another recording or use spoken text.'));};player.play().catch(error=>{if(generation===this.generation)this.settle=undefined;reject(error);});});
  }
  async sentence(tokens:Token[],board:Board,onNotice:(s:string)=>void):Promise<boolean>{
    const parts=tokens.map(token=>{const original=board.placements[token.cardId??''];return {token,audio:classifyAudio((token.sourceText??original?.label??token.text)!==token.text?undefined:token.audio,token.text)};});
    if(parts.every(p=>p.audio.kind==='tts'))return this.speak(sentenceText(parts.map(p=>({...p.token,text:p.audio.value}))),board);
    for(const part of parts){const completed=part.audio.kind==='tts'?await this.speak(part.audio.value,board):await this.card({id:part.token.id,label:part.token.text,kind:'word',parentId:null,grid:board.grid,row:0,col:0,audio:part.audio.value},board,onNotice);if(!completed)return false;}
    return parts.length>0;
  }
}
export const speech=new SpeechEngine();
