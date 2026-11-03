export interface KeyValue {type:string;value:string;long_press?:string}
export interface LayoutKey {key_width_weight:number;allValues:{mode:string;default:KeyValue;shift?:KeyValue}[]}
export interface KeyboardLayout {name:string;conjuncts:string;rows:{row_index:number;row_height_weight:number;keys:LayoutKey[]}[]}
import english from './keyboards/en_qwe.json';
const modules=import.meta.glob<{default:KeyboardLayout}>(['./keyboards/*.json','!./keyboards/en_qwe.json']);
export const initialLayout=english as KeyboardLayout;
export const layoutIds=['en_qwe',...Object.keys(modules).map(path=>path.split('/').at(-1)!.replace('.json',''))];
export async function loadLayout(id:string):Promise<KeyboardLayout>{if(id==='en_qwe')return initialLayout;return (await modules[`./keyboards/${id}.json`]()).default;}
const languages:Record<string,string>={en:'English',ta:'Tamil',hi:'Hindi',bn:'Bangla',da:'Danish',de:'German',fo:'Faroese',fr:'French',hu:'Hungarian',it:'Italian',nl:'Dutch',ru:'Russian',sv:'Swedish',vi:'Vietnamese'};
export const layoutOptions=layoutIds.sort().map(id=>[id,`${languages[id.split('_')[0]]??id} · ${id.split('_')[1].toUpperCase()}`] as [string,string]);
export function keyValue(key:LayoutKey,mode:string,shift:boolean):KeyValue|undefined{const item=key.allValues.find(value=>value.mode===mode);return item?(shift?item.shift??item.default:item.default):undefined;}
