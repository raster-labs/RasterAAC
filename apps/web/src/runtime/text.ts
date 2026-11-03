export function previousGrapheme(text:string):number {
 const segments=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)];
 return segments.at(-1)?.index??0;
}
export function editText(text:string,start:number,end:number,insertion:string,backspace=false):{text:string;caret:number}{
 start=Math.max(0,Math.min(text.length,start));end=Math.max(start,Math.min(text.length,end));
 const segments=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].map(segment=>({start:segment.index,end:segment.index+segment.segment.length}));
 if(start===end){
  if(backspace){const previous=segments.find(segment=>start>segment.start&&start<=segment.end);if(previous){start=previous.start;end=previous.end;}}
  else{const containing=segments.find(segment=>start>segment.start&&start<segment.end);if(containing)start=end=containing.end;}
 }else{
  const first=segments.find(segment=>start>segment.start&&start<segment.end);const last=segments.find(segment=>end>segment.start&&end<segment.end);
  if(first)start=first.start;if(last)end=last.end;
 }
 return {text:text.slice(0,start)+insertion+text.slice(end),caret:start+insertion.length};
}
