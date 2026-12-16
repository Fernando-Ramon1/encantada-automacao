const roster=/deadlines do planejamento de cada conta|contas\s+respons[aá]vel\s+o que fazer|gest[aã]o de projetos\s*[-–—]\s*planejamento/i;
const clean=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const brands=require('./catalogo.json').map(p=>({id:p.id,name:clean(p.name)})).filter(p=>p.name.length>=4&&!['clinica','palavra','selma','carla','ótica','otica','fabiana'].includes(p.name));
const jointId='id:mtfd7XcnB6AAAAAAAAn7eA',jointRev='0165a6dd6b5edbf000000018dfd2220';
const profileQuote='Contexto identificado com base no briefing enviado pela ZHEN e na reunião inicial - diagnóstico é preliminar.\nA ZHEN Architectural Systems, também operando como POLARIS, é uma fabricante chinesa de sistemas de alumínio de alto desempenho, com portfólio que inclui esquadrias, sistemas de fachadas e caixilharia de alto padrão.';
function joint(p,d){return p.id==='c12'&&d.id===jointId}
function projectDocument(p,d){
 if(!joint(p,d)||d.rev!==jointRev||!profileQuote.split('\n').every(line=>d.excerpt?.includes(line)))return d;
 return {...d,excerpt:profileQuote,kind:'perfil da ZHEN em proposta conjunta',limite:'Trecho atribuído à ZHEN no diagnóstico preliminar. O escopo comercial proposto, a execução e a aprovação continuam pendentes.'};
}
function excluded(p,d){
 const title=clean(d.title),excerpt=clean((d.excerpt||'').slice(0,1200));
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
 const omitted=[];const seen=new Set();
 const sources=(packet.sources||[]).map(d=>projectDocument(p,d)).filter(d=>{
  const {belongs,adOps}=require('./fontes.cjs');
  const inFolder=belongs(p,d.path);
  const inDossier=p.dossier&&d.path?.startsWith(p.dossier+'/TAREFAS/')&&Number.isSafeInteger(d.task);
  if(!inFolder&&!inDossier||roster.test(d.title+' '+d.excerpt)){omitted.push({id:d.id,titulo:d.title,razao:!inFolder&&!inDossier?'fora da raiz confirmada':'documento de operação multicliente'});return false}
  const reason=excluded(p,d);if(reason){omitted.push({id:d.id,titulo:d.title,razao:reason});return false}
  if(brief&&d.task&&adOps(d.title)&&!adOps(brief)&&!String(brief).includes(String(d.task))){omitted.push({id:d.id,titulo:d.title,razao:'tarefa de mídia paga fora do briefing'});return false}
  const key=(d.task?'tarefa '+d.task+' ':'')+(d.excerpt||'').slice(0,1200).trim().toLowerCase();if(seen.has(key)&&key.length>100){omitted.push({id:d.id,titulo:d.title,razao:'trecho duplicado na amostra'});return false}seen.add(key);return true;
 });
 const includedIds=new Set(sources.map(s=>s.id).filter(Boolean));
 return {...packet,sources,excluidos:[...(packet.excluidos||[]),...omitted].filter(x=>!includedIds.has(x.id))};
}
module.exports={scoped,excluded,joint,projectDocument};
