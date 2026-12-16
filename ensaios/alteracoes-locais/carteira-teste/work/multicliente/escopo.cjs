const roster=/deadlines do planejamento de cada conta|contas\s+respons[aá]vel\s+o que fazer|gest[aã]o de projetos\s*[-–—]\s*planejamento/i;
const clean=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const brands=require('./catalogo.json').map(p=>({id:p.id,name:clean(p.name)})).filter(p=>p.name.length>=4&&!['clinica','palavra','selma','carla','ótica','otica','fabiana'].includes(p.name));
const jointId='id:mtfd7XcnB6AAAAAAAAn7eA',jointRev='0165a6dd6b5edbf000000018dfd2220';
const profileQuote='Contexto identificado com base no briefing enviado pela ZHEN e na reunião inicial - diagnóstico é preliminar.\nA ZHEN Architectural Systems, também operando como POLARIS, é uma fabricante chinesa de sistemas de alumínio de alto desempenho, com portfólio que inclui esquadrias, sistemas de fachadas e caixilharia de alto padrão.';
function joint(p,d){return p.id==='c12'&&d.id===jointId}
function projectDocument(p,d){
 if(d.task&&String(d.estado)==='40'){
  const limite='Tarefa cancelada. Use como histórico do pedido. O cancelamento não comprova aprovação do conteúdo, publicação ou compromisso de execução.';
  if(!d.limite?.includes(limite))return {...d,limite:[d.limite,limite].filter(Boolean).join(' ')};
 }
 if(!joint(p,d)||d.rev!==jointRev||!profileQuote.split('\n').every(line=>d.excerpt?.includes(line)))return d;
 return {...d,excerpt:profileQuote,kind:'perfil da ZHEN em proposta conjunta',limite:'Trecho atribuído à ZHEN no diagnóstico preliminar. O escopo comercial proposto, a execução e a aprovação continuam pendentes.'};
}
function conflitoDeContaNaTarefa(p,d){
 // A última coluna do título pode identificar a conta da peça dentro do cadastro de outra conta.
 if(d.task&&(p.id==='c54'||p.id==='c31')){
  const partes=String(d.title||'').split(/[|│]/u);
  const assinatura=partes.length>1?clean(partes.at(-1)):'';
  if((p.id==='c54'&&assinatura==='selma cosso')||(p.id==='c31'&&assinatura==='instituto selma cosso')){
   return 'a conta indicada no final do título diverge do cadastro da tarefa; confirmar o vínculo editorial';
  }
 }
}
function excluded(p,d){
 const title=clean(d.title),excerpt=clean((d.excerpt||'').slice(0,1200));
 const conflito=conflitoDeContaNaTarefa(p,d);
 if(conflito)return conflito;
 if(!d.task){
  const rotulo=String(d.excerpt||'').match(/(?:^|\n)\s*cliente\s*:[ \t]*([^\r\n]{2,100})(?:\r?\n|$)/iu)?.[1];
  const identidade=clean(rotulo);
  if(identidade&&!/^(?:area responsavel|nome do cliente|cliente|a definir)$/.test(identidade)){
   const aliases={c18:['Lar Mãos Pequenas'],c19:['APM','Associação Paulista de Medicina'],c15:['Flow']};
   const opcoes=[p.name,...(aliases[p.id]||[])].map(v=>clean(v).replace(/ /g,''));
   if(!opcoes.includes(identidade.replace(/ /g,'')))return 'o campo Cliente do documento identifica outro nome; vínculo com esta conta a confirmar';
  }
 }
 if(/^_chat\.txt$/i.test(d.title))return 'exportação de conversa pessoal sem seleção editorial';
 if(/guide instruction|smart object|double click on (?:the )?layer|place your design here|how to use (?:the |this )?mockup|photoshop.{0,35}mockup/.test(title+' '+excerpt)||/^guide(?: pdf)?$/.test(title)&&/layer|design|photoshop/.test(excerpt))return 'instruções de uso de arquivo de design';
 if(/product catalog price list/.test(title))return 'catálogo comercial de terceiro com identidade editorial a conferir';
 if(d.task)return '';
 const other=brands.find(b=>b.id!==p.id&&(' '+title+' ').includes(' '+b.name+' ')&&!clean(p.name).includes(b.name)&&!(b.id==='c16'&&title.includes(clean(p.name))));
 if(other&&!(joint(p,d)&&d.rev===jointRev&&d.excerpt===profileQuote))return 'o título menciona outro cadastro da carteira; conferir relação editorial';
 if(p.id==='c55'&&/\bapm\b/.test(title)&&!/iesapm/.test(title))return 'material da APM usado como referência no Instituto; alcance a confirmar';
 if(p.id==='c8'&&(/\bfabr(?:ic|iz)io\b/.test(title)||/^(?:estrategia|planejamento) fabr(?:ic|iz)io\b/.test(excerpt)))return 'documento identificado como Fabrizio; relação entre os cadastros pendente';
 return '';
}
function scoped(p,packet,brief){
 const citadas=require('./tarefas-citadas.cjs').tarefasCitadas(brief);
 const omitted=[];const seen=new Set();
 const conflitos=new Map();
 for(const d of packet.sources||[]){
  const motivo=conflitoDeContaNaTarefa(p,d);
  if(motivo)conflitos.set(d.task,motivo);
 }
 const sources=(packet.sources||[]).map(d=>projectDocument(p,d)).filter(d=>{
  const {belongs,adOps}=require('./fontes.cjs');
  const inFolder=belongs(p,d.path);
  const inDossier=p.dossier&&d.path?.startsWith(p.dossier+'/TAREFAS/')&&Number.isSafeInteger(d.task);
  if(!inFolder&&!inDossier||roster.test(d.title+' '+d.excerpt)){omitted.push({id:d.id,titulo:d.title,razao:!inFolder&&!inDossier?'fora da raiz confirmada':'documento de operação multicliente'});return false}
  const reason=conflitos.get(d.task)||excluded(p,d);if(reason){omitted.push({id:d.id,titulo:d.title,razao:reason,...(conflitos.has(d.task)?{task:d.task,contaDivergente:true}:{})});return false}
  if(brief&&d.task&&adOps(d.title)&&!adOps(brief)&&!citadas.has(String(d.task))){omitted.push({id:d.id,titulo:d.title,razao:'tarefa de mídia paga fora do briefing'});return false}
  const identidade=d.id||d.path;
  const key=d.hashTextoExtraido&&!d.task?'documento '+d.hashTextoExtraido:
   identidade?JSON.stringify([d.task||'',identidade,d.rev||'',d.excerpt||'']):null;
  if(key&&seen.has(key)){omitted.push({id:d.id,titulo:d.title,razao:d.hashTextoExtraido?'texto extraído idêntico ao de outro documento':'mesma referência e mesmo trecho'});return false}
  if(key)seen.add(key);return true;
 });
 const includedIds=new Set(sources.map(s=>s.id).filter(Boolean));
 return {...packet,sources,excluidos:[...(packet.excluidos||[]),...omitted].filter(x=>!includedIds.has(x.id))};
}
function tarefasComContaDivergente(packet){
 const p={id:packet.client};
 const ids=new Set();
 for(const d of packet.dropbox?.sources||[]){
  if(conflitoDeContaNaTarefa(p,d))ids.add(String(d.task));
 }
 for(const d of packet.dropbox?.excluidos||[]){
  if(d.contaDivergente&&d.task)ids.add(String(d.task));
 }
 for(const t of packet.ekyte?.tasks||[]){
  if(conflitoDeContaNaTarefa(p,{task:t.id,title:t.title}))ids.add(String(t.id));
 }
 return ids;
}
function documentosEditoriais(packet,divergentes=tarefasComContaDivergente(packet)){
 return (packet.dropbox?.sources||[]).map((d,i)=>({...d,key:'D'+(i+1)})).filter(d=>!divergentes.has(String(d.task)));
}
module.exports={scoped,excluded,joint,projectDocument,tarefasComContaDivergente,documentosEditoriais};
