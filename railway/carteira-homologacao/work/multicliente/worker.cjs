const fs=require('node:fs'),path=require('node:path');
const st=require('./store.cjs'),{generate,audit}=require('./editor.cjs'),{collect}=require('./fontes.cjs'),{directory}=require('./coletar.cjs');
function frozen(p,month,brief){
 const packet={client:p.id,month,brief,at:new Date().toISOString()};
 for(const name of ['dropbox','ekyte','reportei'])packet[name]=JSON.parse(fs.readFileSync(path.join(directory,p.id+'-'+name+'.json'),'utf8'));
 if(Object.values(packet).some(v=>v&&typeof v==='object'&&(v.client!==p.id||v.month!==month)))throw Error('Fonte de outro cliente ou mês');
 return packet;
}
async function run(id,collectSources=collect){
 const db=st.open();
 try{
 const claim=db.prepare("UPDATE jobs SET state='em execução' WHERE id=? AND state='aguardando'").run(id);if(!claim.changes)return;
 const job=JSON.parse(db.prepare('SELECT body FROM jobs WHERE id=?').get(id).body),p=st.profile(job.client),parent=st.read(db,'versions',p.id,job.parent||'');
 if(job.kind==='historico'){require('./historico.cjs').execute(db,job);return}
 if(job.kind==='avulsa'){await require('./avulsa.cjs').execute(db,job,p);return}
 if(parent)require('./editor.cjs').verify(parent.plan,parent.packet);
 const packet=parent?{...parent.packet}:(job.replay??job.test)?frozen(p,job.month,job.request):await collectSources(p,job.month,job.request);
 packet.arquivado=!!p.archived;
 if(!parent)packet.dropbox=require('./escopo.cjs').scoped(p,packet.dropbox,job.request);
 const backstage=require('./bastidores.cjs');
 if(backstage.requested(job.request))packet.dropbox=backstage.completeSources(p,packet,job.request);
 if(job.project&&!packet.ekyte?.projects?.some(v=>String(v.id)===job.project))throw Error('O projeto não foi confirmado no workspace do cliente.');
 const versions=st.list(db,'versions',p.id),validVersion=new Set();
 for(const v of versions){try{require('./editor.cjs').verify(v.plan,v.packet);validVersion.add(v.id)}catch{}}
 const byId=new Map(versions.map(v=>[v.id,v])),lineage=new Set();
 for(let ancestor=parent;ancestor&&!lineage.has(ancestor.id);ancestor=byId.get(ancestor.parent))lineage.add(ancestor.id);
 const months=new Map();
 for(const v of versions){
  const key=v.month+'/'+v.project;
  if(!validVersion.has(v.id)||v.test!==job.test||v.month>=job.month||months.has(key))continue;
  months.set(key,{versao:v.id,month:v.month,projeto:v.project||'mensal do cliente',uso:'comparação de temas, sem transferir regras entre projetos',ideas:v.plan.pecas.map(z=>[z.titulo,z.acao])});
 }
 Object.assign(packet,{name:p.name,project:job.project,previous:[...months.values()].sort((a,b)=>b.month.localeCompare(a.month)).slice(0,12),rules:st.activeRules(st.list(db,'feedback',p.id)).filter(r=>validVersion.has(r.version)&&r.test===job.test&&(r.scope==='cliente'||(r.project?r.project===job.project:lineage.has(r.version)))).map(r=>({id:r.id,regra:r.text,parecer:r.from})),conversation:[]});
 let ancestor=parent;for(let i=0;ancestor&&i<4;i++){packet.conversation.unshift({pedido:ancestor.request,resposta:ancestor.response});ancestor=st.read(db,'versions',p.id,ancestor.parent||'')}
 let result=generate(packet,parent,job.request);
 const onlyConversation=parent&&JSON.stringify(result.plan)===JSON.stringify(parent.plan);
 let assessment=(onlyConversation||result.orthography)?parent.audit:audit(packet,result.plan,parent,result.changed);
 const groups=(assessment.ritmoMensal||[]).filter(g=>!g.recorrenciaPedida);
 if(!parent&&groups.length){
  const targets=[...new Set(groups.flatMap(g=>g.pautas.slice(1).map(p=>p.numero)))];
  const revise='Revise as pautas '+targets.join(', ')+' para reduzir a repetição. Preserve datas, tarefas, temas, canais e formatos. Preserve também chamadas obrigatórias e séries pedidas. Quando a recorrência cumprir um compromisso, mantenha a ficha e explique. Nas demais, proponha outra ação coerente na copy, roteiro e imagem, sustentada pelas mesmas fontes. '+JSON.stringify(groups);
  const revised=generate(packet,{plan:result.plan},revise);
  result={...revised,changed:result.changed,response:result.response+'\n'+revised.response,primeiraProposta:result.plan,revisaoDoRitmo:groups};
  if(revised.changed.length)assessment=audit(packet,revised.plan);
 }
 const ledger=require('./afirmacoes.cjs'),refs=ledger.sources(packet,packet.brief||job.request,require('./editor.cjs').references(packet).planned);
 for(const piece of result.plan.pecas){
  if(parent&&!result.changed.includes(piece.numero)&&piece.conferencia)continue;
  const fields=Object.fromEntries(['titulo','copy','roteiro','imagem'].map(k=>[k,piece[k]]));
  const steps=require('./etapas.cjs'),labels=steps.stages(piece.titulo||'');
  let stageChecks=[];
  if(labels.length){
   const checked=steps.render(await steps.research(p,packet,labels),[job.request,piece.titulo].join('\n'));
   piece.propostaAntesDasEtapas={...fields};piece.verificacaoEtapas=checked.verificacaoEtapas;
   if(checked.verificacaoEtapas.hits.some(h=>!h.frase)){
    piece.titulo=fields.titulo=checked.titulo;piece.roteiro=fields.roteiro='';piece.imagem=fields.imagem='';
    piece.validar+=' '+checked.pendencias;
   }
   piece.copy=checked.corpo;delete fields.copy;
   stageChecks=checked.conferencia.map(c=>({...c,field:'copy'}));
  }
  const copyFields=Object.fromEntries(Object.entries(fields).filter(([name])=>name!=='imagem'));
  const changes=require('./revisao-linguagem.cjs').revise(copyFields,refs.map(s=>s.id));
  if(Object.keys(changes).length){Object.assign(fields,copyFields);Object.assign(piece,copyFields,{revisaoDeLinguagem:changes})}
  piece.conferencia=[...require('./auditoria-ficha.cjs').auditPlanPiece(piece,fields,refs),...stageChecks];
  piece.fontes=ledger.ids(piece.conferencia);
  piece.validar=piece.validar.replace(' Revisão necessária: há afirmações sem evidência suficiente na ficha.','');
 }
 if(parent&&require('./editor.cjs').wantsEdit(job.request)){
  const editorial=plan=>JSON.stringify([plan.estrategia,plan.leituraReportei,plan.pendencias,plan.pecas.map(p=>[p.numero,p.titulo,p.data,p.horario,p.canal,p.formato,p.publico,p.objetivo,p.acao,p.copy,p.roteiro,p.imagem,p.dependencias,p.validar])]);
  if(editorial(result.plan)===editorial(parent.plan))throw Error('A edição solicitada não alterou o planejamento. A versão anterior foi preservada.');
 }
 db.exec('BEGIN IMMEDIATE');
 try{const version=st.create(db,'versions',p.id,{...result,audit:assessment,packet,month:job.month,project:job.project,author:'IA',executor:{host:'Railway',modelo:result.orthography?'Revisão ortográfica literal':'Fluxo editorial privado no Railway',deployment:process.env.RAILWAY_DEPLOYMENT_ID},parent:job.parent,request:job.request,test:job.test,originJob:id});
 db.prepare('UPDATE jobs SET state=?,body=? WHERE id=?').run('concluído',JSON.stringify({...job,version:version.id}),id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }catch(e){const a=db.prepare('SELECT body FROM jobs WHERE id=?').get(id);if(a)db.prepare('UPDATE jobs SET state=?,body=? WHERE id=?').run('pendente',JSON.stringify({...JSON.parse(a.body),error:e.message}),id);throw e}finally{db.close()}
}
module.exports={run,frozen};
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1});
