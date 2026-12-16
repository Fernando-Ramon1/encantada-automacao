const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {createHash, timingSafeEqual, randomUUID} = require('node:crypto');
const voice = require('./voz-selma.json');
const {corruption,calendarFirst}=require('./revisao-texto.cjs');
const base = require('./base.json');
const planningEvidence = require('./planning-evidence.json');
const root = process.env.PILOT_STORE || '/data';
const db = new DatabaseSync(path.join(root,'selma.sqlite'));
db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, state TEXT, lease TEXT, expires INTEGER, prompt TEXT)");
const digest = x=>createHash('sha256').update(x).digest();
const match=(secret, hash)=>typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&timingSafeEqual(digest(secret),Buffer.from(hash,'hex'));
const getEvents=()=>db.prepare('SELECT body FROM events ORDER BY rowid').all().map(x=>JSON.parse(x.body));
const read=id=>JSON.parse(db.prepare('SELECT body FROM events WHERE id=?').get(id)?.body||'null');
const save=e=>db.prepare('INSERT INTO events VALUES(?,?)').run(e.id,JSON.stringify(e));
db.exec('CREATE TABLE IF NOT EXISTS report_snapshots (digest TEXT PRIMARY KEY, body TEXT NOT NULL)');
function reports(){
 return [...planningEvidence.reports,...db.prepare('SELECT body FROM report_snapshots ORDER BY rowid').all().map(row=>JSON.parse(row.body))];
}
function importReport(input,author){
 const {metadata,data}=input;
 const source=data?.sources?.find(s=>s.platform==='Instagram Business'&&s.account_name==='selmacosso');
 const r=data?.report;
 if(!source||metadata?.client_id!==1347516||!Number.isSafeInteger(r?.id)||r.id!==metadata.id||r.start_date!==metadata.start_date||r.end_date!==metadata.end_date||![r.start_date,r.end_date].every(v=>/^\d{4}-\d{2}-\d{2}$/.test(v))||r.start_date>r.end_date)fail('Confira cliente, conta, relatório e período do Reportei.');
 const metrics={};
 for(const name of Object.keys(planningEvidence.reports[0].metrics)){
  const widget=source.widgets?.find(w=>w.label===name);
  if(Number.isFinite(widget?.value))metrics[name]={value:widget.value,previous:widget.comparison?.value??null};
 }
 if(!Object.keys(metrics).length)fail('Relatório sem métricas numéricas reconhecidas.');
 const table=source.widgets.find(w=>w.label==='Organic post data');
 const posts=(table?.rows||[]).map(row=>{
  const get=name=>row[table.columns.indexOf(name)];
  return {opening:get('media')?.text,link:get('media')?.url,format:get('type'),reach:get('reach'),interactions:get('total_interactions'),interactionRate:get('post_interactions_rate')};
 });
 const report={workspace:99708,reporteiClient:1347516,id:r.id,account:source.account_name,platform:'Instagram',start:r.start_date,end:r.end_date,synced:r.data_synced_at,url:'https://app.reportei.com/client/1347516/report/'+r.id,metrics,posts};
 const times=source.widgets.find(w=>w.label==='Best time for posts');
 if(Array.isArray(times?.labels)&&Array.isArray(times.series?.[0]))report.instagramAudienceByHour=Object.fromEntries(times.labels.map((hour,i)=>[hour,times.series[0][i]]));
 const stories=source.widgets.find(w=>w.label==='Stories');
 if(Array.isArray(stories?.rows))report.instagramStories=stories.rows.map(({date,reach,retention,replies})=>({date,reach,retention,replies}));
 const linkedin=data.sources.find(s=>s.platform==='LinkedIn'&&s.account_name==='Selma Cosso');
 if(linkedin)report.linkedin=Object.fromEntries(linkedin.widgets.filter(w=>['Posts Count','Reach','Impressions','Total Clicks','Total Reactions'].includes(w.label)&&Number.isFinite(w.value)).map(w=>[w.label,w.value]));
 const key=digest(JSON.stringify(report)).toString('hex');
 db.prepare('INSERT OR IGNORE INTO report_snapshots VALUES(?,?)').run(key,JSON.stringify({...report,importedBy:author,importedAt:new Date().toISOString()}));
 return report;
}
function fail(message,status=400){throw Object.assign(new Error(message),{status})}
function planTask(plan){
 return {id:plan.task,title:'Planejamento · '+plan.period,date:plan.period+'-01',creator:plan.author,phase:'Rascunho no piloto',brief:plan.text,localPlan:true,period:plan.period};
}
function task(id){
 const number=Number(id);
 return base.tasks.find(x=>x.id===number)||(number<0&&getEvents().filter(x=>x.type==='plan'&&x.task===number).map(planTask)[0])||fail('Tarefa fora do projeto');
}
function createPlan(input,author){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.period))fail('Escolha o mês');
 const test=input.test===true;
 const number=input.period==='2026-12'?10965299:-Number(input.period.replace('-',''));
 const existing=getEvents().find(e=>e.type==='plan'&&e.task===number&&e.test===test);
 if(existing)fail('Este mês já possui um planejamento. Abra-o para continuar.',409);
 const text=String(input.brief||'').trim();
 if(!text||text.length>20000)fail('Descreva o objetivo do mês em até 20 mil caracteres');
 const plan={id:randomUUID(),type:'plan',author,at:new Date().toISOString(),workspace:99708,project:base.monthlyReferences?.[input.period]?.project||null,period:input.period,task:number,channel:'Planejamento mensal',text,test};
 save(plan);
 const request=register({id:randomUUID(),type:'request',task:number,channel:plan.channel,test,text:'Prepare uma proposta de planejamento editorial para '+plan.period+'. Briefing da equipe:\n'+text+'\nOrganize por semana, com tema, objetivo, canal, formato e direção para redação e imagem. Identifique pautas já cadastradas pelos IDs fornecidos. Marque novas ideias como propostas e destaque informações que precisam de validação. Use apenas fontes fornecidas. Identifique o relatório usado e quais decisões ele informa. Inclua pedidos de alinhamento humano apenas quando constarem do briefing deste mês.'},author);
 return {plan,requestId:request.id};
}
function applicable(rule,t,channel){return (!rule.until||rule.until>=String(t.date||'').slice(0,10))&&(!rule.ruleChannel||rule.ruleChannel===channel)&&(!rule.targets.length||rule.targets.includes(t.id))}
function activeRules(events){return events.filter(e=>e.type==='adopt'&&!events.some(x=>x.type==='retire'&&x.parent===e.id))}
function register(input,author){
 const {type,id}=input;
 if(!/^[a-zA-Z0-9-]{8,90}$/.test(id))fail('Identificador inválido');
 const prior=read(id);if(prior){if(prior.type!==type||prior.task!==Number(input.task)||prior.channel!==String(input.channel||'')||prior.text!==String(input.text||'').trim())fail('Mesmo identificador com conteúdo diferente',409);return prior}
 if(input.workspace&&Number(input.workspace)!==99708)fail('Escopo incompatível');
 const t=Number(input.task)<0?planTask(getEvents().find(e=>e.type==='plan'&&e.task===Number(input.task)&&e.test===(input.test===true))||fail('Planejamento indisponível')):task(input.task);
 const project=t.localPlan?(base.monthlyReferences?.[t.period]?.project||null):344577;
 if(input.project&&Number(input.project)!==project)fail('Escopo incompatível');
 const e={id,type,author,at:new Date().toISOString(),workspace:99708,project,task:t.id,channel:String(input.channel||''),text:String(input.text||'').trim(),test:input.test===true,parent:input.parent||null};
 if(!e.text||e.text.length>100000)fail('Preencha o texto (até 100 mil caracteres)');
 const p=e.parent&&read(e.parent);
 if(e.parent&&!p)fail('Versão de origem indisponível');
 if(p&&(p.task!==t.id||p.channel!==e.channel||p.test!==e.test))fail('Origem incompatível');
 if(type==='request'||type==='derive'){
  if(type==='derive'&&p?.type!=='review')fail('Selecione um parecer');
  if(type==='request'&&p&&!['draft','revision','import'].includes(p.type))fail('Selecione uma versão textual');
  const rules=activeRules(getEvents()).filter(r=>r.test===e.test&&applicable(r,t,e.channel)&&(r.scope==='cliente'||r.task===t.id||(!t.localPlan&&r.task>0)));
  if(type==='derive'){e.targets=(input.targets||[]).map(n=>task(n).id);e.until=input.until||'';e.scope=input.scope||'projeto';e.nature=input.nature||'orientação';e.exception=input.exception||'';e.ruleChannel=input.ruleChannel||''}
  const refs=[base.sources[0]];if(t.id>=11001945&&t.id<=11001951||[11001961,10965299].includes(t.id))refs.push(base.sources[1]);
  e.context={client:'Selma Cosso',brief:t,sourceVersions:refs,rules,origin:p?.text||null,priorVersion:p?.parent?read(p.parent)?.text:null,reviewId:type==='derive'?p.id:null,month:t.id===10965299?base.tasks.map(x=>({id:x.id,title:x.title,date:x.date,format:x.format})):undefined};
  if(e.channel==='Planejamento mensal'){
   const period=t.period||(t.id===10965299?'2026-12':null);
   if(period){
    e.context.period=period;
    if(type==='request'){
     e.context.reporteiLookup={status:'pendente'};
     e.context.dropboxLookup={status:'pendente'};
     e.context.ideaReviewRequired=true;
     e.context.operationalRequired=true;
     if(input.auditOnly===true){if(!p)fail('Escolha uma versão para conferir');e.context.auditOnly=true;}
     e.context.previousPlans=require('./historico-mensal.cjs').previousMonths(getEvents(),base.tasks,period,e.test);
     e.context.historyInstruction='Antes de escolher as pautas, compare com previousPlans, inclusive a abertura de cada mês. Para abrir, proponha cena, problema e ação diferentes das aberturas anteriores. Examine todo o calendário por repetição de decisão, mesmo se trocar palavras ou formato. Convém manter continuidade quando houver um avanço concreto ou um pedido expresso. Histórico é referência de versões, sem presumir publicação ou aprovação.';
     e.context.voiceReferences={workspace:voice.workspace,usage:voice.usage,sources:[]};
     const creation=!p && (/calendário|planejamento (?:mensal |editorial )?completo|fichas completas/i.test(e.text)||e.text.startsWith('Prepare uma proposta de planejamento editorial'));
     e.context.delivery={calendar:creation || Boolean(p?.context?.delivery?.calendar),instruction:'Em um planejamento mensal, comece pela tabela Markdown do calendário (Data, Pauta, Formato). Depois traga as fichas. Reportei, evidências e limites ficam no final. Revise ortografia, acentuação, palavras truncadas, caracteres corrompidos e coerência entre calendário e fichas antes da entrega. Preserve o escopo de pedidos de edição.'};
    }
    const report=reports().reverse().filter(r=>r.workspace===e.workspace&&r.end<period+'-01').sort((a,b)=>b.end.localeCompare(a.end)||String(b.synced||'').localeCompare(String(a.synced||'')))[0];
    e.context.editorialEvidence={version:planningEvidence.version,reportei:report||null,formHistory:planningEvidence.references,instructions:planningEvidence.editorialUse};
    e.context.previousTopics=base.tasks.filter(x=>x.date&&x.date.slice(0,7)<period).map(x=>({task:x.id,title:x.title,date:x.date,format:x.format}));
    e.context.planningGuide=base.planningGuide;
    e.context.verifiedMonthlyTask=base.monthlyReferences?.[period]||null;
    if(t.localPlan)e.context.projectScope='Planejamento local. A referência operacional do mês, quando conferida, está em verifiedMonthlyTask.';
    e.context.monthlyBrief=getEvents().find(x=>x.type==='plan'&&x.period===period&&x.test===e.test)?.text;
    e.context.month=base.tasks.filter(x=>x.date.startsWith(period)).map(x=>({id:x.id,title:x.title,date:x.date,format:x.format,brief:x.brief}));
    e.context.coverage=period==='2026-12'?'Recorte coletado de dezembro.':period==='2027-01'?'Na consulta de 25/11/2026 ao projeto 344579, havia somente a tarefa mensal 10965301. Novos cadastros posteriores precisam de conferência.':'Cadastro do eKyte deste mês ainda não conferido. A ausência de itens no recorte não comprova ausência de tarefas.';
   }
  }
  db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?)').run(id,'aguardando',null,0,JSON.stringify({context:e.context,request:e.text,channel:e.channel}));
 }else if(type==='review'||type==='revision'){
  if(!p||!['draft','revision','import'].includes(p.type))fail('Escolha a versão objeto do parecer');
  if(type==='revision'&&e.channel==='Planejamento mensal'&&corruption.test(e.text))fail('Corrija o trecho com caracteres corrompidos antes de salvar a revisão.');
  e.dependency=String(input.dependency||'');e.reason=String(input.reason||'');e.selection=String(input.selection||'');
  if(type==='revision'&&!e.reason.trim())fail('Explique a alteração');
 }else if(type==='candidate'){
  if(!p||p.type!=='review')fail('Vincule um parecer integral');
  e.targets=(input.targets||[]).map(n=>task(n).id);e.until=input.until||'';e.scope=input.scope||'projeto';e.nature=input.nature||'orientação editorial';e.exception=String(input.exception||'');e.ruleChannel=input.ruleChannel||'';
 }else if(type==='adopt'||type==='retire'){
  if(author!=='fernando'||p?.type!==(type==='adopt'?'candidate':'adopt'))fail('Decisão exige origem e titular',403);
  if(getEvents().some(x=>x.type===type&&x.parent===p.id))fail('Decisão já registrada',409);
  Object.assign(e,{decision:e.text,text:p.text,targets:p.targets,until:p.until,ruleChannel:p.ruleChannel,exception:p.exception,scope:p.scope,nature:p.nature});
 }else if(type==='import'){
  e.original=input.original;e.test=true;
 }else fail('Operação inválida');
 save(e);return e;
}
function transact(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
const files={'/':'studio.html','/studio.js':'studio.js','/referencias':'index.html','/index.html':'studio.html'};
http.createServer(async(req,res)=>{
 const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))};
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Strict-Transport-Security','max-age=31536000');
 try{
 const auth=req.headers.authorization||'',worker=req.url.startsWith('/worker/');
 const users={...JSON.parse(process.env.REVIEWER_HASHES||'{}'),fernando:process.env.PILOT_AUTH_HASH?.trim()};
 const login=Buffer.from(auth.slice(6),'base64').toString().split(':')[0];
 const who=worker?'executor':login;
 const valid=worker?match(auth.replace(/^Bearer /,''),process.env.WORKER_HASH):auth.startsWith('Basic ')&&match(Buffer.from(auth.slice(6),'base64'),users[login]);
 if(!valid){if(!worker)res.setHeader('WWW-Authenticate','Basic realm="Piloto privado"');res.writeHead(401);return res.end()}
 if(req.method==='GET'&&Object.hasOwn(files,req.url)){res.writeHead(200,{'Content-Type':req.url.endsWith('.js')?'text/javascript':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,files[req.url])))}
 if(req.method==='GET'&&req.url==='/api/backup'){if(who!=='fernando')fail('Restrito',403);const file=path.join(root,'backup-'+randomUUID()+'.sqlite');db.prepare('VACUUM INTO ?').run(file);try{res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="selma-backup.sqlite"'});return res.end(fs.readFileSync(file))}finally{fs.unlinkSync(file)}}
 if(req.method==='GET'&&req.url==='/api/state')return send(200,{author:who,base,reportPeriods:reports().map(({start,end,id})=>({start,end,id})),events:getEvents().map(require('./texto-legado.cjs').displayedEvent),jobs:db.prepare('SELECT id,state FROM jobs').all()});
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')return send(404,{});
 if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('Origem inválida',403);
 let body='';for await(const chunk of req){body+=chunk;if(body.length>500000)fail('Registro muito grande',413)}
 const x=JSON.parse(body);
 if(req.url==='/api/reportei'){if(who!=='fernando')fail('Restrito à supervisão',403);return send(200,transact(()=>importReport(x,who)))}
 if(req.url==='/api/plans')return send(200,transact(()=>createPlan(x,who)));
 if(req.url==='/api/events')return send(200,transact(()=>register(x,who)));
 if(req.url==='/worker/next')return send(200,transact(()=>{
 const j=db.prepare("SELECT * FROM jobs WHERE (state='aguardando' OR (state='em elaboração' AND expires<?)) AND (?=2 OR json_extract(prompt,'$.context.ideaReviewRequired') IS NULL) ORDER BY rowid LIMIT 1").get(Date.now(),x.version===2?2:1);if(!j)return null;
 const lease=randomUUID();db.prepare("UPDATE jobs SET state='em elaboração',lease=?,expires=? WHERE id=?").run(lease,Date.now()+2700000,j.id);return {id:j.id,lease,prompt:j.prompt}}));
 if(req.url==='/worker/dropbox')return send(200,transact(()=>{
  const j=db.prepare('SELECT * FROM jobs WHERE id=?').get(x.id);
  if(!j||j.lease!==x.lease||j.state!=='em elaboração')fail('Reserva expirada',409);
  const prompt=JSON.parse(j.prompt),d=x.lookup;
  const allowed=p=>typeof p==='string'&&['/Clientes/Selma Cosso/Selma Cosso/','/UPLOADS/ENCANTADA_MVP_24H/MVP24H_20261028_01/COLETA_2026/Selma_Cosso_99708/'].some(prefix=>p.startsWith(prefix))&&!/instituto.selma.cosso/i.test(p);
  if(!prompt.context.dropboxLookup||d?.workspace!==99708||!d.queries?.length||!Array.isArray(d.sources)||d.sources.length>4||d.sources.some(s=>!allowed(s.path)||!s.rev||!s.passages?.length))fail('Referências fora do escopo ou incompletas');
  if(prompt.context.operationalRequired){
   const a=d.operational;if(a?.workspace!==99708||!Array.isArray(a.sources)||!Array.isArray(a.items)||!a.asOf||a.sources.some(s=>!allowed(s.path)))fail('Histórico operacional indisponível');
   prompt.context.operationalArchive=a;delete d.operational;
  }
  prompt.context.dropboxLookup={...d,status:d.sources.length?'consultado':'sem referências pertinentes'};
  prompt.context.voiceReferences.sources=d.sources;
  db.prepare('UPDATE jobs SET prompt=? WHERE id=?').run(JSON.stringify(prompt),j.id);
  return {prompt:JSON.stringify(prompt)};
 }));
 if(req.url==='/worker/reportei')return send(200,transact(()=>{
 const j=db.prepare('SELECT * FROM jobs WHERE id=?').get(x.id);
 if(!j||j.state!=='em elaboração'||j.lease!==x.lease)fail('Reserva expirada',409);
 const prompt=JSON.parse(j.prompt);
 if(!prompt.context.reporteiLookup)fail('Pedido sem consulta de planejamento');
 const report=importReport(x,'Conector Reportei');
 if(report.end>=prompt.context.period+'-01')fail('Relatório posterior ao período de referência');
 prompt.context.editorialEvidence.reportei=report;
 prompt.context.reporteiLookup={status:'consultado',at:new Date().toISOString(),id:report.id,start:report.start,end:report.end,url:report.url};
 db.prepare('UPDATE jobs SET prompt=? WHERE id=?').run(JSON.stringify(prompt),j.id);
 return {prompt:JSON.stringify(prompt)};
 }));
 if(req.url==='/worker/result')return send(200,transact(()=>{
 const j=db.prepare('SELECT * FROM jobs WHERE id=?').get(x.id);if(!j||j.lease!==x.lease)fail('Reserva expirada',409);
 if(j.state==='concluído')return {ok:true};
 if(x.error){db.prepare("UPDATE jobs SET state=? WHERE id=?").run(x.stage==='reportei'?'falha no Reportei':'falhou',j.id);return {ok:false}}
 if(!x.text?.trim())fail('Resposta vazia');
 const prompt=JSON.parse(j.prompt),context=prompt.context;
 if(context.reporteiLookup&&context.reporteiLookup.status!=='consultado')fail('A consulta ao Reportei precisa terminar antes da redação',409);
 if(context.ideaReviewRequired){
  if(context.dropboxLookup?.status==='pendente'||!x.ideaReview?.before?.ideas?.length||!x.ideaReview.after?.ideas?.length)fail('Busca e revisão de ideias obrigatórias',409);
  if(context.previousPlans?.length && !Array.isArray(x.ideaReview.after.historico))fail('Falta a revisão entre meses',409);
  if(context.operationalRequired&&(!context.operationalArchive||!x.ideaReview.after.documental?.pautas?.length))fail('Falta a comparação com os planos documentais',409);
  if(context.auditOnly && x.text.trimEnd()!==context.origin.trimEnd())fail('A conferência deve preservar o planejamento',409);
  for(const resolved of x.ideaReview.after.documental?.reconciled||[]){
   const i=context.operationalArchive?.items.find(i=>i.key===resolved.key&&i.taskId===resolved.match?.id);
   if(i&&!i.matches.length)i.matches=[resolved.match];
  }
  context.ideaReview=x.ideaReview;
 }
 if(context.delivery){
  const normalized=calendarFirst(x.text,context.delivery.calendar);
  const issue=corruption.test(x.text)?'O texto contém caracteres corrompidos. Revise o texto integral e corrija a codificação.':normalized===null?'Falta a tabela inicial do calendário com datas e pautas.':null;
  if(issue){
   const retry=!context.delivery.correction;
   context.delivery.correction=issue;
   db.prepare('UPDATE jobs SET state=?,lease=NULL,expires=0,prompt=? WHERE id=?').run(retry?'aguardando':'revisão de texto necessária',JSON.stringify(prompt),j.id);
   return {ok:false,retry};
  }
  x.text=normalized;
 }
 const p=read(j.id);save({...p,context,id:randomUUID(),parent:p.type==='derive'?p.parent:p.id,requestId:p.id,type:p.type==='derive'?'candidate':'draft',author:'IA · executor local',at:new Date().toISOString(),text:x.text});db.prepare("UPDATE jobs SET state='concluído' WHERE id=?").run(j.id);return {ok:true}}));
 if(req.url==='/api/retry'){db.prepare("UPDATE jobs SET state='aguardando',lease=NULL WHERE id=? AND state IN ('falhou','falha no Reportei','revisão de texto necessária')").run(x.id);return send(200,{ok:true})}
 send(404,{});
 }catch(e){send(e.status||500,{error:e.status?e.message:'Falha ao processar o registro'})}
}).listen(process.env.PORT||8080,'0.0.0.0');


