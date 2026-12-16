const catalog=require('./clientes.cjs');
const {readConnector}=require('../conector-leitura.cjs');
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const tidy=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const stop=new Set('para como este mesmo quero preciso vamos fazer entao agora novo nova criar monte montar preparar trabalhar trazer definir planejamento planejar mensal janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro semanas semana cada qual quais pessoa pessoas anteriores anterior acordo disponiveis disponivel deixe deixar informe incluir informar propor proposta propostas pedidos equipe cliente briefing mes pautas pauta ja bases base dados tarefas tarefa canais canal conferir verifique antes ativos cadastradas comprovado evidencia validacao datas distribuicao publicacao caso gente pode fonte fontes outro outros aquela aquele sobre isso essa esse esta nesta nessa pelos pelas pelos publicar publicar estruturar referencias resultado resultados'.split(' '));
const words=s=>[...new Set(normalize(s).match(/[a-z0-9]{4,}/g)||[])].filter(w=>!stop.has(w));
const adOps=s=>/remarketing|trafego pago|pmax|configura.{0,8} campanha|estrutura de campanhas no google|google ads|pixel da meta|campanha de pesquisa/.test(normalize(s));
function belongs(p,path){
 if(!path||!p.folder||!path.startsWith(p.folder+'/'))return false;
 const segment=normalize(path.slice(p.folder.length+1));
 if(p.workspace===141102&&/\biesapm\b|instituto de ensino/.test(segment))return false;
 if(p.workspace===99683&&/palavra speakers/.test(segment))return false;
 return true;
}
async function list(call,path){
 const entries=[];let page=await call('list_folder',{path,recursive:false,max_results:600});
 while(true){entries.push(...page.entries);if(!page.has_more)return entries;page=await call('list_folder',{cursor:page.cursor})}
}
async function dropbox(p,brief,call){
 const sources=[],notes=[],terms=words(brief);
 if(p.folder){
  const queries=[...new Set(['planejamento','briefing',...terms.slice(0,2),'editorial'])];
  const files=new Map();
  for(const query of queries){
   const res=await call('search',{query,path:p.folder,max_results:30,file_extensions:['doc','docx','md','txt','xlsx','pdf','pptx']});
   for(const f of res.results||[]){
    if(!belongs(p,f.path_display)||!(/\.(docx?|md|txt|pdf|xlsx?|pptx?)$/i.test(f.title))||/senha|credencial|contrato|curr[ií]culo|pagamento/i.test(f.title))continue;
    const score=(/planejamento|calend[aá]rio editorial/i.test(f.title)?8:0)+(query==='briefing'?2:0)+terms.filter(t=>normalize(f.title).includes(t)).length*4;
    if(!files.has(f.id)||files.get(f.id).score<score)files.set(f.id,{...f,score});
   }
  }
  if(files.size<3){
   const queue=[{dir:p.folder,depth:0}];let visits=0;
   while(queue.length&&visits++<18&&files.size<16){
    const {dir,depth}=queue.shift();
    const found=await list(call,dir);
    for(const item of found){
     const e={...item,path_display:item.path_display||dir+'/'+item.name};
     if(!belongs(p,e.path_display)||/bagunca|_para_deletar|financeir|contrato|credencial|senhas|dados pessoais/i.test(e.path_display))continue;
     if(e.object_type==='folder'&&depth<4&&(depth>0||/document|criaç|planeja|marca|brief|conte[uú]do/i.test(e.name)))queue.push({dir:e.path_display,depth:depth+1});
     if(e.object_type==='file'&&/\.(docx?|md|txt|xlsx?|pdf|pptx?)$/i.test(e.name)&&/planeja|brief|pauta|roteiro|legenda|conte[uú]do|copy|post|manual|marca|institucional|apresenta/i.test(e.path_display))files.set(e.file_id,{id:e.file_id,title:e.name,path_display:e.path_display,rank:50,score:/planeja|brief|roteiro/i.test(e.name)?5:1});
    }
   }
  }
  for(const f of [...files.values()].sort((a,b)=>b.score-a.score||(b.path_display.match(/20\d\d/g)||[]).sort().at(-1)?.localeCompare((a.path_display.match(/20\d\d/g)||[]).sort().at(-1)||'')||a.rank-b.rank).slice(0,8)){
   if(sources.length>=4)break;
   const {excluded,joint,projectDocument}=require('./escopo.cjs');
   if(excluded(p,f)&&!joint(p,f))continue;
   try{
    const meta=(await call('get_file_metadata',{path_or_file_id:f.id})).file;
    if(!meta?.rev||!belongs(p,meta.path_display))continue;
    const data=await call('fetch',{id:f.id}),txt=(data.text||'').trim();
    if(txt.length<90||/Não foi possível extrair|Unable to extract/i.test(txt.slice(0,140)))continue;
    const lines=txt.split(/\r?\n/).map(tidy).filter(t=>t.length>15);
    const chosen=[...new Set([...lines.slice(0,10),...lines.filter(l=>terms.some(w=>normalize(l).includes(w))).slice(0,18),...lines.filter(l=>/pauta|post |roteiro|legenda|story|objetivo/i.test(l)).slice(0,10)])];
    if(!chosen.length)continue;
    const doc=projectDocument(p,{id:f.id,title:f.title,path:meta.path_display,rev:meta.rev,url:f.url||data.url,kind:'documento Dropbox',atualizado:meta.modified_time||f.last_modified,autoria:'Autoria intelectual não confirmada por este metadado',excerpt:joint(p,f)?txt:chosen.join('\n').slice(0,4500)});
    if(!excluded(p,doc))sources.push(doc);
   }catch{notes.push('Leitura incompleta: '+f.title)}
  }
 }
 if(p.dossier){
  const folders=(await list(call,p.dossier+'/TAREFAS')).filter(f=>/^\d+_/.test(f.name));
  const score=f=>terms.filter(t=>normalize(f.name).includes(t)).length*6+(/planejamento|post|reels|carrossel|briefing/.test(normalize(f.name))?2:0);
  const explicitIds=new Set(String(brief).match(/\b\d{6,9}\b/g)||[]);
  const ranked=folders.filter(f=>explicitIds.has(String(parseInt(f.name)))||!adOps(f.name.replaceAll('_',' '))||adOps(brief));
  ranked.sort((a,b)=>Number(explicitIds.has(String(parseInt(b.name))))-Number(explicitIds.has(String(parseInt(a.name))))||score(b)-score(a)||parseInt(b.name)-parseInt(a.name));
  const {snapshot,assess}=require('./cobertura.cjs'),matrix=snapshot();
  const reviewed=ranked.filter(f=>{const r=assess(parseInt(f.name),matrix);return r.completaNoEscopo&&r.situacao==='CONCLUIDA'}).slice(0,5);
  for(const folder of new Set([...ranked.slice(0,4),...reviewed])){
   const files=await list(call,folder.path);const f=files.find(x=>x.name==='DADOS_V1.json');if(!f)continue;
   try{
    const data=await call('fetch',{id:f.file_id});const j=JSON.parse(data.text),task=j.task;
    if(+j.workspace_id!==p.workspace||+j.task_id!==+task.id||+task.id!==parseInt(folder.name))continue;
    const meta=(await call('get_file_metadata',{path_or_file_id:f.file_id})).file;
    if(!meta.path_display?.startsWith(p.dossier+'/TAREFAS/'))continue;
    sources.push({id:f.file_id,title:task.title,task:task.id,date:task.currentDueDate,project:task.ctcTaskProjectId,kind:'tarefa Dropbox',path:meta.path_display,rev:meta.rev,url:data.url,estado:task.situation,cadastradoPor:task.createBy?.userName||task.createdBy?.userName||null,autoria:'O cadastro da tarefa não comprova autoria do texto',excerpt:tidy(task.description).slice(0,3200)});
   }catch{notes.push('Dossiê com leitura incompleta: '+folder.name)}
  }
 }
 if(p.folder&&!sources.some(s=>s.excerpt?.length>=70)){
  try{const more=await require('./busca-ampliada.cjs').search(p,call,belongs);sources.push(...more.sources);notes.push(...more.notes)}catch{notes.push('A busca ampliada na pasta precisa de nova tentativa.')}
 }
 if(p.dossier)await require('./historicos.cjs').attach(p,sources,call);
 return require('./escopo.cjs').scoped(p,{sources,notes},brief);
}
async function ekyte(p,month,call){
 if(!p.workspace)return {state:'Workspace sem correspondência comprovada'};
 const res=await call('list_projects',{workspaceId:String(p.workspace)});
 const projects=(res.items||[]).filter(o=>o.workspaceId===p.workspace&&/planeja|editorial|conte[uú]do/i.test(o.name));
 const target=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(month+'-15T12:00:00Z'));
 const selected=projects.sort((a,b)=>Number(normalize(b.name).includes(target))-Number(normalize(a.name).includes(target))||String(b.startDate).localeCompare(String(a.startDate))).slice(0,4);
 const tasks=[];for(const project of selected){const r=await call('list_tasks',{ctcTaskProjectId:String(project.id),workspaceId:String(p.workspace),limit:200});for(const t of r.items||[])if(t.workspaceId===p.workspace&&t.ctcTaskProjectId===project.id)tasks.push({id:t.id,title:t.title,date:t.currentDueDate,project:project.id,type:t.ctcTaskTypeId,situation:t.situation})}
 return {state:'Consulta MCP parcial de projetos ativos e tarefas',projects:selected.map(({id,name})=>({id,name})),tasks};
}
async function reportei(p,month,call){
 if(!p.report)return {state:'Conta sem vínculo confirmado'};
 const reports=[];
 for(let page=1;;page++){const r=await call('list_reports',{projectId:p.report,page,perPage:50});reports.push(...r.data);if(r.data.length<50||page>=Number(r.meta?.last_page))break;if(page===100)throw Error('Paginação incompleta')}
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const limit=[today,month+'-01'].sort()[0];
 const found=reports.filter(r=>r.client_id===p.report&&String(r.end_date).slice(0,10)<limit).sort((a,b)=>b.end_date.localeCompare(a.end_date)||b.id-a.id)[0];if(!found)return {state:'Sem relatório com período encerrado antes do mês e da consulta'};
 const d=await call('get_report_data',{reportId:found.id});
 if(d.report?.id!==found.id||d.report?.client_id&&d.report.client_id!==p.report)throw Error('Identidade inconsistente no Reportei');
 return {state:'Consultado',id:found.id,start:found.start_date,end:found.end_date,url:'https://app.reportei.com/client/'+p.report+'/report/'+found.id,sources:(d.sources||[]).map(s=>{
  const widgets=s.widgets||[],posts=[];
  for(const w of widgets.filter(w=>Array.isArray(w.rows)&&/post|publica|mídia/i.test(w.label||''))){
   for(const row of w.rows.slice(0,12)){
    const cells=Array.isArray(row)?Object.fromEntries(row.map((v,i)=>[(Array.isArray(w.columns)?w.columns[i]:w.columns?.[i])||String(i),v])):row;
    const rec={};for(const [key,val] of Object.entries(cells||{})){
     if(!/media|page_posts|caption|text|descrip|link|url|reach|interact|comment|share|likes|type|format|date/i.test(key)||val==null)continue;
     if(typeof val==='object'){if(val.text)rec[key]=String(val.text).slice(0,300);if(val.url)rec.url=String(val.url)}
     else rec[key]=typeof val==='string'?val.slice(0,350):val;
    }
    if(Object.keys(rec).length)posts.push(rec);
   }
  }
  return {platform:s.platform,account:s.account_name,metrics:widgets.filter(w=>typeof w.value==='number').slice(0,24).map(w=>[w.label,w.value]),posts:posts.slice(0,12),limite:'Amostra de até 12 registros de publicação. Confira a cobertura antes de comparar.'};
 })};
}
async function collect(p,month,brief,connect=readConnector){
 if(!catalog.some(c=>c.id===p.id))throw Error('Cliente fora do catálogo');
 const work=[['dropbox',dropbox,brief],['ekyte',ekyte,month],['reportei',reportei,month]];
 const results=await Promise.allSettled(work.map(([app,fn,arg])=>connect(app,call=>fn(p,arg,call))));
 const result={client:p.id,month,brief,at:new Date().toISOString()};
 results.forEach((r,i)=>result[work[i][0]]=r.status==='fulfilled'?r.value:{state:'Consulta incompleta',error:String(r.reason?.message||r.reason).slice(0,240)});
 {
  const fs=require('node:fs'),path=require('node:path');
  const file=path.join(__dirname,'rodada-dezembro',p.id+'-dropbox.json');
  if(fs.existsSync(file)){
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   if(saved.client===p.id&&saved.at){
    const checked=require('./escopo.cjs').scoped(p,saved,brief);
    const current=require('./escopo.cjs').scoped(p,result.dropbox||{},brief);
    const live=current.sources.filter(d=>d.rev&&d.excerpt?.length>=70);
    const verified=checked.sources.filter(d=>d.rev&&d.excerpt?.length>=70&&!live.some(x=>x.id===d.id||x.path===d.path));
    const named=d=>d.task?brief.includes(String(d.task)):normalize(brief).includes(normalize(d.title.replace(/\.[^.]+$/,'')));
    const wanted=live.length?verified.filter(named):verified;
    if(wanted.length){
     const terms=words(brief),score=d=>terms.filter(w=>normalize(d.title+' '+d.excerpt).includes(w)).length;
     result.dropbox={...current,sources:[...live,...wanted.sort((a,b)=>score(b)-score(a)).map(d=>({...d,origem:'acervo verificado',coletadoEm:saved.at}))],state:(live.length?'Consulta ao vivo complementada pelo acervo de ':'Acervo de ')+saved.at,modo:live.length?'misto':'coleta anterior',notes:[...(current.notes||[]),'Alterações posteriores às revisões arquivadas precisam de conferência.']};
    }
   }
  }
 }
 // Load transcripts after the other connectors finish starting their sessions.
 for(let attempt=0;attempt<2;attempt++){
  try{result.read_ai=await connect('read_ai',call=>require('./reunioes.cjs').meetings(p,brief,call));break}
  catch(error){
   result.read_ai={state:'Consulta incompleta',error:String(error.message).slice(0,240),excerpts:[]};
   if(!/timeout|timed out|startup|internal error|tempo da consulta|conector encerrado/i.test(error.message))break;
  }
 }
 return result;
}
async function cloudSources(profile,month,brief,archiveOnly=false){
 if(!archiveOnly&&require('node:fs').existsSync('/data/conectores/auth.json'))return collect(profile,month,brief);
 const packet={client:profile.id,name:profile.name,month,brief,at:new Date().toISOString()};
 for(const key of ['dropbox','ekyte','reportei']){
  const src=require('./rodada-dezembro/'+profile.id+'-'+key+'.json');
  if(src.client!==profile.id)throw Error('Acervo fora do cliente');
  const status='Acervo consultado em '+src.at+' · atualização ao vivo pendente';
  packet[key]=key==='reportei'&&src.end&&src.end.slice(0,7)>=month?{state:'Sem relatório arquivado encerrado antes deste mês'}:{...src,state:status+' · '+src.state};
 }
 const store=require('./store.cjs'),db=store.open();
 try{
  const candidates=[...store.list(db,'versions',profile.id),...store.list(db,'pieces',profile.id)]
   .map(v=>v.packet).filter(p=>p?.client===profile.id&&p.read_ai?.excerpts?.length)
   .sort((a,b)=>b.at.localeCompare(a.at));
  const prior=candidates[0];
  packet.read_ai=prior?{...prior.read_ai,state:'Trechos da consulta arquivada em '+prior.at+' · nova busca no Read.ai pendente'}:{state:'Sem trechos arquivados neste piloto · nova consulta ao Read.ai pendente',excerpts:[]};
 }finally{db.close()}
 return packet;
}
module.exports={collect:cloudSources,dropbox,ekyte,reportei,belongs,words,adOps};
