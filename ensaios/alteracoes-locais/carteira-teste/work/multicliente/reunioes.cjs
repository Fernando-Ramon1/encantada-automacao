const aliases={c4:['aluparts'],c15:['flow','flow iluminacao'],c17:['belmonte'],c18:['maos pequenas','lar maos p'],c19:['apm','associacao paulista de medicina'],c22:['mp sync','mpsync'],c23:['crescencio'],c54:['instituto selma cosso'],c55:['iesapm','ies apm','instituto de ensino superior da apm']};
const plain=s=>' '+String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
function owner(title){
 const t=plain(title);const institute=aliases.c55.find(a=>t.includes(' '+a+' '));
 const value=institute?t.replace(' '+institute+' ',' '):t;
 const matches=Object.keys(aliases).filter(id=>id==='c55'?institute:aliases[id].some(a=>value.includes(' '+a+' ')));
 if(matches.length!==1)return null;
 if(matches[0]!=='c54'&&t.includes(' selma cosso '))return null;
 if(matches[0]==='c54'&&t.replace(' instituto selma cosso ',' ').includes(' selma cosso '))return null;
 return matches[0];
}
async function meetings(p,brief,call){
 const seen=new Set(),matches=[];let cursor,more=true,pages=0;
 let folderPartial=false,foldersChecked=0;
 try{
 const catalog=await call('list_folders',{});
 for(const f of (catalog.result||[]).filter(f=>owner(f.name)===p.id)){
  foldersChecked++;let next;
  for(let page=0;page<12;page++){
   const list=await call('list_folder_items',{folder_id:f.id,limit:10,...(next?{cursor:next}:{})});
   for(const m of list.data||[]){if(seen.has(m.id))continue;seen.add(m.id);if(owner(m.title)===p.id)matches.push(m)}
   if(!list.has_more)break;
   const last=list.data?.at(-1)?.id;if(last===next||!last||page===11){folderPartial=true;break}next=last;
  }
 }
 }catch{folderPartial=true}
 while(more&&pages<(matches.length>=3?6:18)){
  let page;try{page=await call('list_meetings',{limit:10,...(cursor?{cursor}:{})})}catch(error){if(!matches.length)throw error;more=true;break}pages++;
  for(const m of page.data||[])if(!seen.has(m.id)){seen.add(m.id);if(owner(m.title)===p.id)matches.push(m)}
  const next=page.data?.at(-1)?.id;more=!!(page.has_more&&next&&next!==cursor);cursor=next;
 }
 const terms=[...new Set(plain(brief).trim().split(' ').filter(w=>w.length>=4&&!['para','sobre','cliente','planejamento','quero','pauta','equipe','roteiro','legenda','alinhamento','demanda','demandas','reuniao','comentaram','tenho','confira','existe','avaliar','enviaram','parte','projeto'].includes(w)))];
 const score=s=>terms.reduce((sum,t)=>sum+(plain(s).includes(t)?Math.min(9,t.length):0),0);
 const excerpts=[];let failures=0;
 const recent=matches.sort((a,b)=>b.start_time_ms-a.start_time_ms);
 const bestTitle=[...recent].sort((a,b)=>score(b.title)-score(a.title))[0];
 const linked=String(brief).match(/https:\/\/app\.read\.ai\/analytics\/meetings\/([0-9a-hjkmnp-tv-z]{26})(?:[/?#\s]|$)/i)?.[1]?.toUpperCase();
 const chosen=[...new Map([...(linked?[{id:linked}]:[]),...recent.slice(0,2),...(bestTitle?[bestTitle]:[]),...recent].map(m=>[m.id,m])).values()].slice(0,3);
 for(const m of chosen){
  try{const v=await call('get_meeting_by_id',{id:m.id,expand:['transcript']});if(v.id!==m.id||owner(v.title)!==p.id)continue;
   const turns=v.transcript?.turns;if(!Array.isArray(turns)){failures++;continue}
   const selected=turns.map(t=>({t,weight:score(t.text)*3+Number(/combinad|planejamento|divulga|campanha|pauta|revisão|conteúdo/i.test(t.text))})).filter(({t,weight})=>weight&&t.text?.length>=30&&!(p.id==='c19'&&/ies[a]?[-\s]*p?m\b|ies\s*apm|instituto de ensino/i.test(t.text))&&!(p.id==='c55'&&/clube do jazz/i.test(t.text))).sort((a,b)=>b.weight-a.weight).slice(0,4);
   for(const {t} of selected)excerpts.push({key:'M'+(excerpts.length+1),meeting:m.id,title:v.title,date:new Date(v.start_time_ms).toISOString().slice(0,10),speaker:t.speaker?.name||'Sem identificação',start:t.start_time_ms,offsetSeconds:Math.max(0,Math.floor((t.start_time_ms-v.start_time_ms)/1000)),url:v.report_url,text:t.text.slice(0,1050).replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mail omitido]')});
  }catch{failures++}
 }
 return {state:excerpts.length?'Transcrições consultadas':failures?'Transcrição indisponível ou consulta incompleta':matches.length?'Sem trecho pertinente disponível':'Sem reunião identificada para este cliente na amostra',foldersChecked,examined:seen.size,partial:folderPartial||more||matches.length>3||failures>0,excerpts};
}
function origemDaFala(m){
 return {
  reuniao:m.meeting,
  dataDaReuniao:m.date,
  falante:m.speaker&&m.speaker!=='Sem identificação'?m.speaker:undefined,
  segundoDaFala:Number.isInteger(m.offsetSeconds)&&m.offsetSeconds>=0?m.offsetSeconds:undefined
 };
}
function falasUtilizadas(trechos,rotulos){
 return (trechos||[]).flatMap(m=>{
  const rotulo=m.key+' · '+m.title;
  if(!rotulos.includes(rotulo))return [];
  return [{rotulo,...origemDaFala(m),trechoDaReuniao:m.text,
   coleta:'Trecho da transcrição do Read.ai. A identificação de quem falou vem da transcrição. Atribuir um pedido ou uma aprovação exige conferir o conteúdo da fala e o papel da pessoa.'}];
 });
}
module.exports={owner,meetings,origemDaFala,falasUtilizadas};
