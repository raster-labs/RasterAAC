import { type Card, type Board, effectiveProps, frozenGridConfiguration, frozenPanelItems } from '@avaz/domain';
import { captionCard } from './captions';

export function captionCompare(a: string, b: string): number {
  if (/^[+-]?\d+$/.test(a.trim()) && /^[+-]?\d+$/.test(b.trim())) {
    const left = BigInt(a.trim()), right = BigInt(b.trim());
    return left < right ? -1 : left > right ? 1 : 0;
  }
  const left = a.toLowerCase(), right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

export function arrangementIssue(cards:Card[],columns:number,pageRows:number):string|undefined {
  const cells=cards.reduce((sum,card)=>sum+Math.min(card.rowSpan??1,pageRows)*Math.min(card.colSpan??1,columns),0);
  if(cards.length>10000||cells>100000)return 'This folder exceeds the alphabetical display limit. Stored positions are shown; your saved cards and arrangement preference are unchanged.';
}

/** A derived display policy. Hidden cards keep their assigned slots; saved coordinates do not change. */
export function arrangeCards(cards: Card[], columns: number, alphabetical: boolean, pageRows = 9): Card[] {
  if (!alphabetical) return cards;
  if (arrangementIssue(cards,columns,pageRows)) return cards;
  const occupied = new Set<number>();
  const folders = cards.filter(card => card.kind === 'folder');
  const reserve = (row: number, col: number, rows: number, cols: number) => {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) occupied.add((row + y) * columns + col + x);
  };
  // The renderer clips spans at a page edge. Bound work using those same visible cells.
  for (const card of folders) reserve(card.row, card.col, Math.min(card.rowSpan ?? 1,pageRows-card.row%pageRows), Math.min(card.colSpan ?? 1, columns - card.col));
  const words = cards.filter(card => card.kind !== 'folder').sort((a,b) => captionCompare(a.label,b.label) || a.row-b.row || a.col-b.col);
  let position = 0;
  const arranged = words.map(card => {
    const rows = Math.min(card.rowSpan ?? 1,pageRows), cols = Math.min(card.colSpan ?? 1, columns);
    const fits = (serial: number) => {
      const row = Math.floor(serial/columns), col = serial%columns;
      if (col+cols>columns) return false;
      for(let y=0;y<Math.min(rows,pageRows-row%pageRows);y++)for(let x=0;x<cols;x++)if(occupied.has((row+y)*columns+col+x))return false;
      return true;
    };
    while (!fits(position)) position++;
    const row = Math.floor(position/columns), col = position%columns;
    reserve(row,col,Math.min(rows,pageRows-row%pageRows),cols);position++;
    return {...card,row,col};
  });
  return [...folders,...arranged].sort((a,b)=>a.row-b.row||a.col-b.col);
}

export function folderCards(board:Board,parentId:string,linkedContext?:string,editing=false,options:{includeFrozen?:boolean}={}):Card[] {
  const configuration=frozenGridConfiguration(board,parentId);
  const frozen=new Set(configuration.active&&!options.includeFrozen?frozenPanelItems(board).map(item=>item.cardId):[]);
  const base=Object.values(board.placements).filter(card=>card.parentId===parentId&&card.grid===board.grid&&!frozen.has(card.id))
    .map(card=>effectiveProps(board,card,linkedContext)).sort((a,b)=>a.row-b.row||a.col-b.col);
  if(editing)return base;
  const preset=configuration;
  return arrangeCards(base.map(card=>captionCard(board,card)),preset.columns,board.placements[parentId]?.extra?.folderArrangement==='alphabetical',preset.rows).filter(card=>!card.hidden);
}

export function mistakeAnnouncement(board: Board): Card {
  const type = board.settings.mistake_button_audio_type;
  const data = board.settings.mistake_button_audio_data;
  return {id:'announcement:mistake',kind:'word',parentId:null,grid:board.grid,row:0,col:0,label:'I made a mistake',
    audio:(type==='customAudio'||type==='tts')&&typeof data==='string'&&data?data:undefined};
}
