const {snapshot,assess,reconciliar}=require('./cobertura.cjs');
function pedeHistoricoDaTarefa(brief,task){
 const ids=String(brief||'').match(/\b\d+\b/gu)||[];
 return ids.includes(String(task))&&/\b(?:refa[çc][aã]o|refa[çc]a|refazer|feedback|parecer|ajustes? solicitados?|hist[oó]rico(?:s)?|vers[aã]o anterior|texto anterior)\b/iu.test(brief);
}
async function attach(p,sources,call,brief=''){
 const tarefasDoDossie=sources.filter(s=>s.task&&s.path?.startsWith(p.dossier+'/TAREFAS/'+s.task+'_'));
 const matrix=snapshot(p.id,undefined,tarefasDoDossie.map(s=>s.task));
 for(const s of sources.filter(s=>s.task)){
  s.cobertura=assess(s.task,matrix);s.revisoes=[];
  if(!s.path?.startsWith(p.dossier+'/TAREFAS/'+s.task+'_'))throw Error('Dossiê fora do cliente ou da tarefa.');
  const dir=s.path.slice(0,s.path.lastIndexOf('/'));
  const files=[];let page=await call('list_folder',{path:dir,recursive:false,max_results:600});
  for(;;){files.push(...page.entries);if(!page.has_more)break;page=await call('list_folder',{cursor:page.cursor})}
  const checkpoint=files.filter(f=>/^CHECKPOINT_INVENTARIO_\d{8}_V\d+\.json$/iu.test(f.name)).sort((a,b)=>b.name.localeCompare(a.name,'pt-BR',{numeric:true}))[0];
  if(checkpoint){
   try{
    const metadata=async()=>(await call('get_file_metadata',{path_or_file_id:checkpoint.file_id})).file;
    const antes=await metadata();
    if(!antes?.rev||antes.path_display!==dir+'/'+checkpoint.name)throw Error('Arquivo fora da tarefa.');
    const r=JSON.parse((await call('fetch',{id:checkpoint.file_id})).text),depois=await metadata();
    if(depois?.rev!==antes.rev||depois.path_display!==antes.path_display||Number(r.task_id??r.task)!==s.task)throw Error('Identidade da revisão sem confirmação.');
    const data=r.date||checkpoint.name.replace(/^CHECKPOINT_INVENTARIO_(\d{4})(\d{2})(\d{2})_V\d+\.json$/iu,'$1-$2-$3');
    if(/^\d{4}-\d\d-\d\d$/.test(data)&&(!matrix.at||data>=matrix.at.slice(0,10))){
     s.cobertura=reconciliar(s.cobertura,{situacao:r.status,data,arquivo:checkpoint.file_id,revisao:antes.rev,limite:r.limits||r.limitations});
    }
   }catch{
    s.limiteHistorico='Checkpoint de inventário pendente de conferência.';
    s.cobertura=reconciliar(s.cobertura,{situacao:s.limiteHistorico,arquivo:checkpoint.file_id});
   }
  }
  if(typeof s.limiteDaColeta==='string')s.cobertura=reconciliar(s.cobertura,{situacao:s.limiteDaColeta,arquivo:s.id,revisao:s.rev,...(s.cobertura.ultimaVerificacao?{inventario:s.cobertura.ultimaVerificacao}:{})});
  const recibos=files.filter(f=>/^(?:DROPBOX_RECEIPT_|FORM_HISTORY_RECEIPT_)/u.test(f.name)).sort((a,b)=>b.name.localeCompare(a.name));
  const selecionados=pedeHistoricoDaTarefa(brief,s.task)?recibos:recibos.slice(0,3);
  s.recibosDoHistorico={localizados:recibos.length,selecionados:selecionados.length};
  for(const f of selecionados){
   try{const receipt=JSON.parse((await call('fetch',{id:f.file_id})).text);
    if(Number(receipt.task_id)!==s.task)continue;
    const reciboDeHistorico=f.name.startsWith('FORM_HISTORY_RECEIPT_');
    const doisArquivos=reciboDeHistorico&&receipt.status==='TWO_FILES_CONTENT_HASH_VERIFIED';
    if(reciboDeHistorico&&!doisArquivos&&receipt.status!=='THREE_FILES_CONTENT_HASH_VERIFIED'){s.limiteHistorico='O recibo de histórico não confirma os arquivos desta coleta.';continue}
    const recorded=receipt.files?.map(a=>({...a,file_id:a.file_id||a.id,revision:a.revision||a.rev})).find(a=>/_TRANSCRIPTION(?:_|\.json$)/u.test(a.name)&&files.some(x=>x.file_id===a.file_id&&x.name===a.name));
    if(!recorded?.revision)continue;
    const meta=(await call('get_file_metadata',{path_or_file_id:recorded.file_id})).file;
    if(meta.rev!==recorded.revision||meta.path_display!==dir+'/'+recorded.name)continue;
    if(recorded.content_hash&&meta.content_hash&&recorded.content_hash!==meta.content_hash)continue;
    const raw=JSON.parse((await call('fetch',{id:recorded.file_id})).text);
    const depois=(await call('get_file_metadata',{path_or_file_id:recorded.file_id})).file;
    if(depois?.rev!==meta.rev||depois.path_display!==meta.path_display)throw Error('A transcrição mudou durante a leitura.');
    if(+raw.task_id!==s.task||+raw.form_id!==+receipt.form_id||!Array.isArray(raw.events))continue;
    if(raw.workspace_id!=null&&p.workspace!=null&&String(raw.workspace_id)!==String(p.workspace)){s.limiteHistorico='A transcrição identifica outra conta no eKyte.';continue}
    if(reciboDeHistorico&&(!doisArquivos||receipt.events_count!=null)&&raw.events.length!==receipt.events_count){s.limiteHistorico='A contagem dos eventos diverge do recibo do histórico.';continue}
    if(s.revisoes.some(h=>h.transcricao===recorded.file_id&&h.rev===meta.rev))continue;
    const events=raw.events.map(e=>typeof e==='string'?e:JSON.stringify(e));
    s.revisoes.push({formulario:raw.form_id,recibo:f.file_id,transcricao:recorded.file_id,rev:meta.rev,eventos:events,limite:receipt.coverage||raw.coverage||receipt.scope||(doisArquivos?'Transcrição e histórico visível com recibo de dois arquivos. O fim da lista não foi comprovado neste recibo.':'Visibilidade parcial')});
   }catch(e){s.limiteHistorico='Falha na conferência de recibo ou transcrição.'}
  }
 }
 return sources;
}
function historicoCurto(h){
 // Nas transcrições antigas, alguns pares de bytes UTF-8 foram lidos como Latin-1.
 const legivel=s=>typeof s==='string'?s.replace(/[ÃÂ][\u0080-\u00bf]/gu,par=>Buffer.from(par,'latin1').toString('utf8')):s;
 const todos=(h.eventos||[]).map(raw=>{
  let e=raw;
  try{if(typeof raw==='string')e=JSON.parse(raw)}catch{return raw}
  if(!e?.header)return e?.date_time_displayed&&!e.date_display?{...e,date_display:e.date_time_displayed}:e;
  const cabecalho=/^([^\n]{1,80}?) (editou o item (.+?)) (\d\d\/\d\d\/\d{4} \d\d:\d\d)$/u.exec(legivel(e.header));
  return {...e,actor:e.actor||cabecalho?.[1],action:e.action||cabecalho?.[2],field:e.field||cabecalho?.[3],date_display:e.date_display||cabecalho?.[4]};
 });
 const amostras=todos.map((e,i)=>{
  if(!e||typeof e!=='object')return {i,texto:String(e),ordemData:''};
  const bloco=String(e.source_event_block||'').split(/\r?\n/u)
   .filter(l=>!/^\s*\d+\s+(?:container|image|text\s+[+-])\s*$/u.test(l))
   .map(l=>l.replace(/^\s*\d+\s+(?:text\s+|link Description:\s*)/u,'').trim()).filter(Boolean).join(' ');
  const alteracoes=[e.removed_text&&'Retirado: '+e.removed_text,e.added_text&&'Adicionado: '+e.added_text].filter(Boolean).join(' · ');
  const diferenca=String(e.visible_diff_transcription||'');
  const marcacoes=Array.from(diferenca.matchAll(/^\s*\d+ text ([+-])\s*\r?\n\s*\d+ text ([^\n]*)/gmu),m=>(m[1]==='-'?'Retirado: ':'Adicionado: ')+m[2].trim());
  const texto=legivel(String(e.text||e.value||e.content||alteracoes||marcacoes.join(' · ')||bloco||diferenca));
  const partes=/^(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d):(\d\d)$/u.exec(e.date_display||'');
  const ordemData=partes?[partes[3],partes[2],partes[1],partes[4],partes[5]].join(''):'';
  return {i,texto,ordemData};
 });
 const relevantes=amostras.filter(({i,texto})=>/refa[çc][aã]o|ajuste|reprov|aprov|corre[çc][aã]o/iu.test([legivel(todos[i]?.action),texto].join(' ')));
 relevantes.sort((a,b)=>b.ordemData.localeCompare(a.ordemData)||b.i-a.i);
 const indices=new Set([0,todos.length-1,...relevantes.slice(0,3).map(x=>x.i)]);
 const eventos=amostras.filter(({i})=>todos.length<=5||indices.has(i)).map(({i,texto})=>{
  const e=todos[i];
  if(!e||typeof e!=='object')return texto.slice(0,160);
  return {ordem:e.order,autor:legivel(e.actor),data:e.date_display,acao:legivel(e.action),campo:legivel(e.field),trecho:texto.replace(/<[^>]*>/gu,' ').slice(0,170)};
 });
 return {formulario:h.formulario,recibo:h.recibo,transcricao:h.transcricao,revisao:h.rev,limite:h.limite?.slice(0,160),eventos,total:todos.length};
}
module.exports={attach,historicoCurto,pedeHistoricoDaTarefa};
