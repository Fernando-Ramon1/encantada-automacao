const high=require('./oem437.json');
const alphabet=Array.from({length:128},(_,i)=>String.fromCharCode(i)).join('')+high;
const map=new Map(Array.from(alphabet,(letter,i)=>[letter,i]));
function decode(value){
 if(typeof value==='string'&&/[^\x00-\x7f]/.test(value)){
  const bytes=Array.from(value,c=>map.get(c));if(bytes.includes(undefined))return value;
  try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(bytes))}catch{return value}
 }
 if(Array.isArray(value))return value.map(decode);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decode(v)]));
 return value;
}
function displayedEvent(event){
 const ctx=event.context;
 if(ctx?.dropboxLookup?.encoding||!ctx?.dropboxLookup?.queries?.some(q=>/[├┬]/.test(q)))return event;
 const lookup=decode(ctx.dropboxLookup);
 return {...event,context:{...ctx,dropboxLookup:lookup,voiceReferences:{...ctx.voiceReferences,sources:lookup.sources},ideaReview:decode(ctx.ideaReview)}};
}
module.exports={decode,displayedEvent};

