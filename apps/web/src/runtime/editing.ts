import { type Board, type Card, type RawRow, sourceId, effectiveProps, variantForGrid, newId, GRID_PRESETS } from '@avaz/domain';
/** A linked occurrence owns only recovered layout/visibility overrides. */
export function applyCardEdits(board:Board,changed:Card[],linkedContext?:string):Board {
 for(const card of changed)if(!Number.isSafeInteger(card.row)||card.row<0||!Number.isSafeInteger(card.col)||card.col<0||card.col>=GRID_PRESETS[board.grid].columns||(card.hidden!==undefined&&typeof card.hidden!=='boolean'))throw new Error('Choose valid row, column and visibility values.');
 if(!linkedContext){const placements={...board.placements};for(const card of changed)placements[card.id]=card;return {...board,placements};}
 const overrides=(board.overrides??[]).map(row=>({...row}));
 for(const card of changed){
  const base=board.placements[card.id];if(!base)throw new Error('Open the original folder to add cards.');
  const scoped=effectiveProps(board,base,linkedContext);
  for(const key of Object.keys(card) as (keyof Card)[])if(!['row','col','hidden'].includes(key)&&JSON.stringify(scoped[key])!==JSON.stringify(card[key]))throw new Error('Open the original folder to change captions, pictures or actions. Linked views have their own positions and visibility.');
  let row=overrides.find(row=>sourceId(row.ZLINKED_PAGESET_ID)===linkedContext&&sourceId(row.ZPAGESET_ID)===card.id);
  if(!row){row={ZLINKED_PAGESET_ID:linkedContext,ZPAGESET_ID:card.id} as RawRow;overrides.push(row);}
  if(card.row!==scoped.row)row.ZROW_INDEX=card.row;if(card.col!==scoped.col)row.ZCOLUMN_INDEX=card.col;if(card.hidden!==scoped.hidden)row.ZIS_ENABLED=card.hidden?0:1;
 }
 return {...board,placements:{...board.placements},overrides};
}
export function copiedCards(board:Board,cards:Card[],parentId:string,start:number,columns:number):Card[]{
 return cards.map((card,i)=>{
  const target=card.kind==='folder'?variantForGrid(board,card.pointer??card.id,board.grid):undefined;
  if(card.kind==='folder'&&!target)throw new Error('This folder has no matching version in the current grid.');
  let action=card.action;
  if(card.grid!==board.grid&&action?.type==='jump'){
   const destination=action.targetId?variantForGrid(board,action.targetId,board.grid):undefined;
   const linked=action.linkedPagesetId?variantForGrid(board,action.linkedPagesetId,board.grid):undefined;
   if(action.targetId&&!destination||action.linkedPagesetId&&!linked)throw new Error('The jump action has no matching target in this grid.');
   action={...action,targetId:destination?.id??null,linkedPagesetId:linked?.id};
  }
  return {...card,id:newId('card'),levelId:newId('level'),parentId,grid:board.grid,pointer:target?.id,action,row:Math.floor((start+i)/columns),col:(start+i)%columns};
 });
}
