const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function excerpt(text){
 const lines=text.split(/\r?\n/);
 const start=lines.findIndex((line,i)=>line.startsWith('|')&&/semana|data/.test(normalize(line))&&/tema|pauta|titulo|peca/.test(normalize(line))&&/^\|\s*:?-{3}/.test(lines[i+1]||''));
 const calendar=[];
 if(start>=0){calendar.push(lines[start]);for(let i=start+2;i<lines.length&&lines[i].startsWith('|');i++)calendar.push(lines[i])}
 const cues=lines.filter(l=>/^(#{1,4} |\*\*\d{2}\s*[·.—]|- \*\*Semana)|^\*\*(Tese|Gancho|Decisão que ajuda|Objetivo e público)/i.test(l));
 return calendar.length>1?[...calendar,...cues].join('\n'):text;
}
function previousMonths(events,tasks,period,test){
 const history=new Map();
 for(const t of tasks){const month=t.date?.slice(0,7);if(!month||month>=period||t.id===10965299)continue;
  if(!history.has(month))history.set(month,{month,source:'Briefings cadastrados no eKyte',version:'inventário',text:''});
  history.get(month).text+=t.id+' · '+t.title+'\n'+t.brief.slice(0,450)+'\n';
 }
 const plans=events.filter(e=>e.type==='plan'&&e.workspace===99708&&e.test===test&&e.period<period);
 for(const p of plans){
  const version=events.filter(e=>e.workspace===99708&&e.test===test&&e.task===p.task&&e.channel==='Planejamento mensal'&&['draft','revision'].includes(e.type)).at(-1);
  if(!version)continue;
  const base=history.get(p.period);
  history.set(p.period,{month:p.period,source:test?'Versão de ensaio':'Versão privada do piloto',version:version.id,text:excerpt(version.text)+(base?'\nBriefings cadastrados:\n'+base.text:'')});
 }
 return [...history.values()].sort((a,b)=>a.month.localeCompare(b.month));
}
module.exports={previousMonths};
