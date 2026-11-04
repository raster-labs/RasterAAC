import { cloneElement, isValidElement, createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type ReactElement } from 'react';
import { X, Folder, ImageOff } from 'lucide-react';
import { type Card } from '@avaz/domain';
import { repository } from '../data';
export function Modal({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);const titleId=useId();
 useEffect(()=>{const dialog=ref.current;const previous=document.activeElement as HTMLElement;dialog?.showModal();return()=>{dialog?.close();previous?.focus();};},[]);
 return <dialog ref={ref} aria-labelledby={titleId} className={wide?'modal wide':'modal'} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal-heading"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X/></button></div><div className="modal-content">{children}</div></dialog>;
}
export const MediaProfileContext=createContext('');
export function CardArt({card}:{card:Pick<Card,'symbol'|'image'|'kind'|'imageHidden'|'label'>}){
 const profileId=useContext(MediaProfileContext);const [url,setUrl]=useState<string>();
 useEffect(()=>{let current:string|undefined;let active=true;setUrl(undefined);if(card.image?.startsWith('media:'))repository.getMedia(profileId,card.image.slice(6)).then(entry=>{const blob=entry instanceof Blob?entry:(entry as {blob?:Blob}|undefined)?.blob;if(blob&&active){current=URL.createObjectURL(blob);setUrl(current);}}).catch(()=>{});return()=>{active=false;if(current)URL.revokeObjectURL(current);};},[card.image,profileId]);
 if(card.imageHidden)return <span className="card-art empty-art"/>;
 return <span className="card-art" aria-hidden="true">{url?<img src={url} alt=""/>:card.symbol?<span>{card.symbol}</span>:card.kind==='folder'?<Folder/>:<ImageOff className="missing-art"/>}</span>;
}
export function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}){const id=useId();return <div className="field"><label htmlFor={id}>{label}</label>{isValidElement(children)?cloneElement(children as ReactElement<Record<string,unknown>>,{id,'aria-describedby':hint?`${id}-hint`:undefined}):children}{hint&&<small id={`${id}-hint`}>{hint}</small>}</div>;}
export function Toggle({label,value,onChange,hint}:{label:string;value:boolean;onChange:(v:boolean)=>void;hint?:string}){return <label className="toggle-row"><span>{label}{hint&&<small>{hint}</small>}</span><input type="checkbox" role="switch" checked={value} onChange={e=>onChange(e.target.checked)}/></label>;}
export function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
