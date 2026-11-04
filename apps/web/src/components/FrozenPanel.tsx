import { type CSSProperties } from 'react';
import { type Board, type Card, frozenPanelCards, frozenGridConfiguration, paletteColor, unfreezeCards, setFrozenPanelEnabled } from '@avaz/domain';
import { CardButton } from './CardButton';

export function FrozenPanel({board,cards,editing,selected,scanId,feedback,onTap,onSelect,onOpen}:{
  board:Board;cards:Card[];editing:boolean;selected:string[];scanId?:string;feedback:string;
  onTap:(card:Card)=>void;onSelect:(id:string)=>void;onOpen:(card:Card)=>void;
}) {
  return <section className={`frozen-grid captions-${board.settings.caption_size??2} caption-position-${board.settings.caption_position??1} colors-${board.settings.color_coding??1}`} aria-label="Frozen communication cards">
    {cards.map((card,index)=>card.hidden&&!editing?<div key={card.id} className="frozen-empty-slot" aria-hidden="true" style={{gridColumn:index+1}}/>:
      <CardButton key={card.id} card={card} editing={editing} selected={selected.includes(card.id)} scanning={scanId===card.id} feedback={feedback===card.id}
        style={{gridColumn:index+1,gridRow:1,'--card-color':paletteColor(card.color)} as CSSProperties}
        hold={Number(board.settings.web_hold_ms??0)} repeat={Number(board.settings.web_repeat_ms??0)}
        onActivate={()=>onTap(card)} onSelect={()=>onSelect(card.id)} onOpen={()=>onOpen(card)}/>)}
  </section>;
}

export function FrozenManager({board,onSave,onEdit,onError}:{board:Board;onSave:(b:Board)=>Promise<void>;onEdit:(card:Card)=>void;onError:(message:string)=>void}) {
  const cards=frozenPanelCards(board),configuration=frozenGridConfiguration(board);
  const run=async(task:()=>Promise<void>)=>{try{await task();}catch(error){onError((error as Error).message);}};
  return <><p>Frozen cards stay in a fixed bottom row while you browse folders. In Edit board, select cards and choose Freeze selected. Removing a card here returns it to its saved folder position.</p>
    <p>{cards.length} cards saved for the {board.grid}-picture preset. {configuration.supported?`The row has ${configuration.columns} slots.`:'This preset has no frozen row.'} Change the picture preset in Settings to manage its cards.</p>
    {cards.length>configuration.columns&&<p className="notice">Only the first {configuration.columns} slots fit on screen. Unfreeze cards to make space; hidden cards still occupy a slot.</p>}
    <button onClick={()=>void run(()=>onSave(setFrozenPanelEnabled(board,board.settings.frozen_panel===false)))}>{board.settings.frozen_panel===false?'Show frozen panel':'Hide frozen panel'}</button>
    {cards.map((card,index)=><div className="list-row" key={card.id}><span>{index+1}. {card.label}{card.hidden?' · hidden':''}</span><button onClick={()=>onEdit(card)}>Edit</button><button onClick={()=>void run(()=>onSave(unfreezeCards(board,[card.id])))}>Unfreeze {card.label}</button></div>)}
    {!cards.length&&<p>No frozen cards in this preset yet.</p>}
  </>;
}
