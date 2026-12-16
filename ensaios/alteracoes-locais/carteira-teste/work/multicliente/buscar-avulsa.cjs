const fs=require('fs'),path=require('path'),{readConnector}=require('../conector-leitura.cjs'),{words}=require('./fontes.cjs');
async function lookup(p,request,current){
 const ids=require('./tarefas-citadas.cjs').tarefasCitadas(request),result=new Map((current?.tasks||[]).map(t=>[String(t.id),t]));
 const archive=JSON.parse(fs.readFileSync(path.join(__dirname,'rodada-dezembro',p.id+'-ekyte.json'),'utf8'));
 const exact=(archive.client===p.id?archive.tasks:[]).filter(t=>ids.has(String(t.id)));
 const terms=words(request).filter(t=>!/^\d+$/.test(t));const queries=[...new Set([...(request.match(/minicurso|podcast|workshop|webinar/ig)||[]),...terms.sort((a,b)=>b.length-a.length)])].slice(0,2);
 let state='Consulta parcial por workspace';try{
 await readConnector('ekyte',async call=>{
  const queriesToRun=exact.length?Array.from(new Set(exact.map(t=>t.project))).filter(Boolean).map(n=>({ctcTaskProjectId:String(n)})):queries.map(textSearch=>({textSearch}));
  for(const q of queriesToRun){
   const r=await call('list_tasks',{workspaceId:String(p.workspace),limit:200,...q});
   for(const t of r.items||[])if(p.workspace!=null&&String(t.workspaceId)===String(p.workspace)&&(ids.has(String(t.id))||q.textSearch&&words(t.title).includes(q.textSearch.toLowerCase())))result.set(String(t.id),{id:t.id,title:t.title,project:t.ctcTaskProjectId,situation:t.situation,type:t.ctcTaskTypeId,date:t.currentDueDate});
  }
 });
 }catch{state='Consulta ao vivo incompleta'}
 for(const t of exact)if(!result.has(String(t.id))){result.set(String(t.id),{...t,origem:'Registro anterior de '+archive.at});state+=' · ID localizado em registro anterior, situação atual a conferir'}
 return {...current,state,tasks:[...result.values()]};
}
module.exports={lookup:async(p,q,current)=>fs.existsSync('/data/conectores/auth.json')?lookup(p,q,current):current};
