const fs=require('node:fs'),path=require('node:path');
const st=require('./store.cjs'),{generate,audit}=require('./editor.cjs'),{collect}=require('./fontes.cjs'),{directory}=require('./coletar.cjs');
const trilha=require("./trilha-pedido.cjs");
function frozen(p,month,brief){
 const packet={client:p.id,month,brief,at:new Date().toISOString()};
 for(const name of ['dropbox','ekyte','reportei'])packet[name]=JSON.parse(fs.readFileSync(path.join(directory,p.id+'-'+name+'.json'),'utf8'));
 if(Object.values(packet).some(v=>v&&typeof v==='object'&&(v.client!==p.id||v.month!==month)))throw Error('Fonte de outro cliente ou mês');
 return packet;
}
async function run(id,collectSources=collect,mesesDaEquipe=[],reserva=null,conferirHistorico){
 const db=st.open();
 try{
 const claim=db.prepare("UPDATE jobs SET state='em execução' WHERE id=? AND state='aguardando'").run(id);if(!claim.changes)return;
 const job=JSON.parse(db.prepare('SELECT body FROM jobs WHERE id=?').get(id).body),p=st.profile(job.client),parent=st.read(db,'versions',p.id,job.parent||'');
 if(job.kind==='historico'){require('./historico.cjs').execute(db,job);return}
 if(job.kind==='avulsa'){await require('./avulsa.cjs').execute(db,job,p);return}
 if(parent)require('./editor.cjs').verify(parent.plan,parent.packet);
 let packet=parent?{...parent.packet}:(job.replay??job.test)?frozen(p,job.month,job.request):await collectSources(p,job.month,job.request);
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
 for(const mes of mesesDaEquipe)months.set(mes.month+'/'+mes.projeto,mes);
 for(const v of versions){
  const key=v.month+'/'+(v.project||'mensal do cliente');
  if(!validVersion.has(v.id)||v.test!==job.test||v.month>=job.month||months.has(key))continue;
  months.set(key,{versao:v.id,month:v.month,projeto:v.project||'mensal do cliente',uso:'comparação de temas, sem transferir regras entre projetos',ideas:v.plan.pecas.map(z=>[z.titulo,z.acao])});
 }
 Object.assign(packet,{name:p.name,project:job.project,previous:[...months.values()].sort((a,b)=>b.month.localeCompare(a.month)).slice(0,12),rules:st.activeRules(st.list(db,'feedback',p.id)).filter(r=>validVersion.has(r.version)&&r.test===job.test&&(r.scope==='cliente'||(r.project?r.project===job.project:lineage.has(r.version)))).map(r=>({id:r.id,regra:r.text,parecer:r.from})),conversation:[]});
 let ancestor=parent;for(let i=0;ancestor&&i<4;i++){packet.conversation.unshift({pedido:ancestor.request,resposta:ancestor.response});ancestor=st.read(db,'versions',p.id,ancestor.parent||'')}
 if(reserva){
  const reservas=require('../../reserva-editorial.cjs');
  if(reserva.cliente!==p.id)throw Error('Reserva de outro cliente no planejamento.');
  packet=parent?reservas.filtrarBaseDaRefacao(packet,reserva,parent.id,trilha.registrar,parent.packet):reservas.filtrar(packet,reserva);
 }
 trilha.registrar("Planejamento · IA","Preparando o calendário");
 const bruto=parent&&!reserva?await require('./bruto-informado.cjs').conferirBruto(p,job.request):undefined;
 let result=generate(packet,parent,job.request,{autor:job.who,pedido:process.env.CICLO_PEDIDO_ID||id,...(bruto?{bruto}:{})});
 const onlyConversation=parent&&JSON.stringify(result.plan)===JSON.stringify(parent.plan);
 trilha.registrar("Planejamento · IA","Primeira proposta",trilha.plano(result.plan,packet));
 if(!parent&&conferirHistorico)await conferirHistorico(p,packet,result.plan.pecas,reserva);
 const ledger=require('./afirmacoes.cjs'),refs=ledger.sources(packet,packet.brief||job.request,require('./editor.cjs').references(packet).planned);
 if(!parent){
  const {conferirEdicaoEvento}=require('./pendencia-operacional.cjs');
  const {escrever,object,string}=require('../consulta-editorial.cjs');
  for(const ficha of result.plan.pecas){
   const motivos=conferirEdicaoEvento(ficha,refs,p.name);
   if(!motivos.length||ficha.tarefa)continue;
   const campos=['titulo','objetivo','acao','copy','roteiro','imagem','validar'];
   const antes=Object.fromEntries(campos.map(k=>[k,ficha[k]]));
   const fontes=ledger.select(refs,[job.request,ficha.titulo].join(' '),4).map(s=>({fonte:s.id,trecho:s.text.slice(0,1100)}));
   const proposta=escrever('Revise esta pauta para cumprir o briefing sem pressupor que haverá evento no mês. O histórico pode inspirar um conteúdo útil para o público, mesmo que a feira não aconteça. Escreva a peça que a equipe poderia efetivamente usar. Preserve o canal, o formato, o público e a data. Mantenha o que depender de confirmação no campo validar. '+JSON.stringify({pedido:job.request,ficha,problemas:motivos,fontes}),object(Object.fromEntries(campos.map(k=>[k,string]))));
   const candidata={...ficha,...proposta};
   if(!proposta.titulo.trim()||!proposta.copy.trim()||conferirEdicaoEvento(candidata,refs,p.name).length)continue;
   Object.assign(ficha,proposta,{revisaoEvento:{antes,motivos}});
   trilha.registrar('Planejamento · IA','Refez a pauta '+ficha.numero+' após conferir a edição do evento',trilha.plano(result.plan,packet));
  }
 }
 trilha.registrar("Auditoria editorial automática","Conferindo as pautas");
 let assessment=(onlyConversation||result.orthography||result.somenteRegistroDeMaterial)?parent.audit:audit(packet,result.plan,parent,result.changed);
 let motivoDaNovaTentativa;
 const conferenciasDePertinencia=[];
 for(let tentativa=1;!parent&&tentativa<=2;tentativa++){
  const groups=(assessment.ritmoMensal||[]).filter(g=>!g.recorrenciaPedida);
  if(!groups.length)break;
  for(const g of groups){
   if(!g.trechosForaDoAssunto)require('./ritmo-mensal.cjs').conferirAssuntoDoTrecho(g,result.plan.pecas,require('../consulta-editorial.cjs').ask);
   if(g.pertinenciaAConferir?.length&&!conferenciasDePertinencia.includes(g))conferenciasDePertinencia.push(g);
  }
  const escopo=require('./ritmo-mensal.cjs').escopoDaRefacao(groups,result.plan.pecas);
  const targets=escopo.numeros;
  if(!targets.length)break;
  const orientacao=groups.every(g=>g.campo==='copy')?'Ajuste somente a copy das fichas indicadas. Siga o parecer de cada pauta e conserve os demais campos. Desenvolva o assunto próprio da ficha, sem atribuir fala ou fato sem fonte.':'Quando a recorrência cumprir um compromisso, mantenha a ficha e explique. Nas demais, proponha outra ação coerente na copy, roteiro e imagem, sustentada pelas mesmas fontes.';
  const revise='Revise as pautas '+targets.join(', ')+' para reduzir a repetição. Preserve datas, tarefas, temas, canais e formatos. Preserve também chamadas obrigatórias e séries pedidas. '+orientacao+' Para as pautas da lista somenteCopy, devolva apenas a correção da copy. '+JSON.stringify({somenteCopy:escopo.somenteCopy,parecerPorPauta:escopo.motivos,resultadoDaTentativaAnterior:motivoDaNovaTentativa});
 trilha.registrar("Planejamento · IA","Refazendo as pautas "+targets.join(", ")+" por repetição",escopo.motivos);
  const calendarioAnterior={id:id+'/ritmo/'+(tentativa-1),plan:result.plan,audit:assessment};
  const revised=generate(packet,{plan:result.plan},revise,{escopoDoRitmo:escopo});
  if(revised.changed.length){
   const alteracoes=trilha.mudancasNasPautas(result.plan,revised.plan,revised.changed);
   trilha.registrar('Auditoria editorial automática','Conferindo a refação por repetição',alteracoes);
  }
  const conferida=revised.changed.length?audit(packet,revised.plan,calendarioAnterior,revised.changed):assessment;
  const saldo=require('./ritmo-mensal.cjs').compararRepeticoes(groups,conferida.ritmoMensal||[]);
  const perdidos=require('./ritmo-mensal.cjs').combinadosPerdidos(assessment.ritmoMensal||[],result.plan.pecas,revised.plan.pecas);
  const mantidos=groups.flatMap(g=>g.trechosForaDoAssunto||[]).filter(t=>revised.plan.pecas.find(p=>p.numero===t.numero)?.copy?.includes(t.trecho));
  if(mantidos.length){
   motivoDaNovaTentativa='A passagem de outro assunto continua na versão proposta: '+mantidos.map(t=>'pauta '+t.numero+' · '+t.trecho).join(' / ');
   trilha.registrar('Auditoria editorial automática','Manteve o calendário anterior',{Motivo:motivoDaNovaTentativa});
   if(revised.changed.length)trilha.registrar('Planejamento · IA','Tentativa de refação recusada',trilha.plano(revised.plan,packet));
   continue;
  }
  if(!saldo.melhorou||perdidos.length){
   motivoDaNovaTentativa=perdidos.length?'A tentativa removeu uma chamada combinada. Preserve: '+perdidos.join(' · '):saldo.agravadas.length?'A tentativa aumentou as repetições em '+saldo.agravadas.join(', ')+'.':'As pautas continuam com as mesmas repetições. Altere a passagem apontada ou a ação repetida da ficha.';
   if(revised.changed.length)trilha.registrar('Planejamento · IA','Tentativa de refação recusada',trilha.plano(revised.plan,packet));
   trilha.registrar('Auditoria editorial automática','Manteve o calendário anterior',{Motivo:motivoDaNovaTentativa});
   continue;
  }
  motivoDaNovaTentativa=undefined;
  result={...revised,changed:result.changed,response:result.response+'\n'+revised.response,primeiraProposta:result.primeiraProposta||result.plan,revisaoDoRitmo:groups};
  assessment=conferida;
  trilha.registrar('Auditoria editorial automática','Conferiu a redução da repetição',{'Comparação entre as fichas':saldo.reduzidas.join('\n')});
  trilha.registrar('Planejamento · IA','Calendário após a refação',trilha.plano(revised.plan,packet));
 }
 const escopoDoCalendario=require('./editor.cjs').context(packet);
 const {nomesDoCalendario}=require('./calendario-etapas.cjs');
 for(const [indiceDaFicha,original] of result.plan.pecas.entries()){
  let piece=original;
  const legendas=require('./bruto-informado.cjs').legendasDaPauta(piece,result.plan.pecas);
  if(parent)piece=result.plan.pecas[indiceDaFicha]=require('./bruto-informado.cjs').reconciliarCitacoes(piece,legendas,parent.plan);
  if(result.somenteRegistroDeMaterial)continue;
  if(parent&&!result.changed.includes(piece.numero)&&piece.conferencia)continue;
  const fichaAnterior=parent?.plan.pecas.find(p=>p.numero===piece.numero);
  const camposEditaveis=['copy','roteiro','imagem'].filter(k=>!fichaAnterior||fichaAnterior[k]!==piece[k]);
  if(fichaAnterior&&camposEditaveis.length)delete piece.refacaoDocumental;
 trilha.registrar("Auditoria editorial automática","Conferindo a pauta "+piece.numero);
  const fields=Object.fromEntries(['titulo','copy','roteiro','imagem'].map(k=>[k,piece[k]]));
  const steps=require('./etapas.cjs'),labels=steps.stages(piece.titulo||'');
  let stageChecks=[];
  if(labels.length&&!result.camposDoComplemento){
   const checked=steps.render(await steps.research(p,packet,labels),[job.request,piece.titulo].join('\n'));
   piece.propostaAntesDasEtapas={...fields};piece.verificacaoEtapas=checked.verificacaoEtapas;
   if(checked.verificacaoEtapas.hits.some(h=>!h.frase)){
    piece.titulo=fields.titulo=checked.titulo;piece.roteiro=fields.roteiro='';piece.imagem=fields.imagem='';
    piece.validar+=' '+checked.pendencias;
   }
   piece.copy=checked.corpo;delete fields.copy;
   stageChecks=checked.conferencia.map(c=>({...c,field:'copy'}));
  }
  const copyFields=Object.fromEntries(Object.entries(fields).filter(([name])=>name!=='imagem'&&(!result.camposDoComplemento||result.camposDoComplemento.includes(name))));
  const revisoesPendentes=(piece.revisoesDeRedacaoPendentes||[]).filter(r=>result.camposDoComplemento&&!result.camposDoComplemento.includes(r.campo));
  const changes=require('./revisao-linguagem.cjs').revise(copyFields,refs.map(s=>s.id),undefined,revisoesPendentes);
  if(piece.revisoesDeRedacaoPendentes?.length){
   const aviso='Revisão editorial pendente em '+piece.revisoesDeRedacaoPendentes.map(r=>r.campo).join(', ')+'.';
   piece.validar=piece.validar.replace(aviso,'').trim();
  }
  if(revisoesPendentes.length){
   piece.revisoesDeRedacaoPendentes=revisoesPendentes;
   piece.validar=[piece.validar,'Revisão editorial pendente em '+revisoesPendentes.map(r=>r.campo).join(', ')+'.'].filter(Boolean).join(' ');
  }else delete piece.revisoesDeRedacaoPendentes;
  if(Object.keys(changes).length){Object.assign(fields,copyFields);Object.assign(piece,copyFields,{revisaoDeLinguagem:changes})}
  const {situacoesDoMaterial,vigenciasDoMaterial}=require('./pendencia-operacional.cjs');
  const situacoes=situacoesDoMaterial(piece.validar),vigencias=vigenciasDoMaterial(piece.validar);
  const camposDaConferencia={...fields,...(situacoes.length&&{situacaoDoMaterial:situacoes.join('\n')}),...(vigencias.length&&{vigenciaDoMaterial:vigencias.join('\n')})};
  const fontesDaFicha=[...refs,...legendas];
  const episodioDeOrigem=require('./bruto-informado.cjs').episodioDaPauta(piece,result.plan.pecas);
  if(episodioDeOrigem)piece.episodioDeOrigem=episodioDeOrigem;else delete piece.episodioDeOrigem;
  piece.conferencia=[...require('./recibo-auditoria.cjs').auditar(process.env.CICLO_PEDIDO_ID||id,piece,camposDaConferencia,fontesDaFicha),...stageChecks];
  if(!result.orthography&&!stageChecks.length){
   const briefing=parent?[...new Set([packet.brief,job.request].filter(Boolean))].join('\n'):packet.brief||job.request;
   const refacao=require('./refacao-documental.cjs').refazerAposConferencia({ficha:piece,episodioDeOrigem,campos:camposDaConferencia,camposEditaveis,briefing,refs:fontesDaFicha,
    auditar:(...args)=>require('./recibo-auditoria.cjs').auditar(process.env.CICLO_PEDIDO_ID||id,...args)});
   if(refacao){
    piece.refacaoDocumental=refacao;
    if(refacao.aplicada)Object.assign(piece,refacao.depois,{conferencia:refacao.conferencia});
    else piece.conferencia=require('./refacao-documental.cjs').conferenciaDaVersaoMantida(refacao,camposDaConferencia);
    const alteracoes=Object.entries(refacao.antes).filter(([campo,antes])=>antes!==refacao.depois[campo])
     .map(([campo,antes])=>({campo,antes,candidata:refacao.depois[campo]}));
    trilha.registrar('Auditoria editorial automática',refacao.aplicada?'Aplicou a correção após reconferir a pauta '+piece.numero:'Manteve a versão anterior da pauta '+piece.numero+' após conferir a candidata',{
     ...(refacao.motivo&&{'Motivo da devolução':refacao.motivo}),
     ...(alteracoes.length&&{comparacaoDaPauta:{aplicada:refacao.aplicada,alteracoes}})
    });
   }
  }
  const creditos=!result.camposDoComplemento||result.camposDoComplemento.includes('roteiro')?require('./auditoria-ficha.cjs').aplicarAjustesDeCredito(piece,packet.brief||job.request):[];
  if(creditos.length)trilha.registrar('Auditoria editorial automática','Retirou exemplo de identificação da pauta '+piece.numero,{ajustes:creditos});
  require('./andamento-mensal.cjs').registrar(id,'conferencia-'+piece.numero,{numero:piece.numero,afirmacoes:piece.conferencia.length,pendentes:piece.conferencia.filter(c=>c.status==='pendente').length});
  const {bloqueioDaFicha,conferirMesDaPauta,conferirEdicaoEvento}=require('./pendencia-operacional.cjs');
  const bloqueios=[...bloqueioDaFicha(piece.validar),...conferirMesDaPauta(piece,packet.brief||job.request),...conferirEdicaoEvento(piece,refs,p.name),...nomesDoCalendario(piece,escopoDoCalendario,packet.brief||job.request)];
  const citacaoPendente=require('./auditoria-ficha.cjs').pendenciaDeCitacao(piece,fontesDaFicha);
  const duracao=require('./duracao-roteiro.cjs').conferir(piece.formato,piece.roteiro);
  if(duracao)bloqueios.push(duracao.motivo);
  if(citacaoPendente)bloqueios.push(citacaoPendente);
  if(bloqueios.length)piece.bloqueioOperacional={estado:'Aguardar confirmação antes de usar a peça',motivos:bloqueios};
  else delete piece.bloqueioOperacional;
  for(const c of piece.conferencia){
   const origem=legendas.find(l=>l.id===c.id);
   if(c.status==='sustentada'&&origem)Object.assign(c,{revisaoDaTranscricao:origem.rev,caminhoDaTranscricao:origem.caminho,arquivoDaTranscricao:origem.arquivo,arquivoBruto:origem.arquivoBruto,revisaoBruto:origem.revisaoBruto});
  }
  piece.fontes=ledger.ids(piece.conferencia);
  const faltantes=require('./revisao-linguagem.cjs').dadosEmAberto(piece.copy);
  if(piece.dadosEmAberto?.length)piece.validar=piece.validar.replace('Copy incompleta. Confirmar antes de finalizar: '+piece.dadosEmAberto.join(', ')+'.','').trim();
  if(faltantes.length){
   piece.dadosEmAberto=faltantes;
   const aviso='Copy incompleta. Confirmar antes de finalizar: '+faltantes.join(', ')+'.';
   if(!piece.validar.includes(aviso))piece.validar=[piece.validar,aviso].filter(Boolean).join(' ');
  }else delete piece.dadosEmAberto;
  piece.validar=piece.validar.replace(' Revisão necessária: há afirmações sem evidência suficiente na ficha.','');
  const passagens=trilha.pendenciasDaPauta(piece.conferencia);
  const instrucoesInternas=passagens.filter(p=>p.tipoPendencia==='falta redigir o roteiro').length;
  trilha.registrar('Auditoria editorial automática','Terminou a conferência da pauta '+piece.numero,{
   'Trechos conferidos':piece.conferencia.length,
   'Trechos com evidência pendente':passagens.length-instrucoesInternas,
   ...(instrucoesInternas&&{'Instruções internas que ainda precisam virar roteiro':instrucoesInternas}),
   passagens,
   'Campos que precisam de revisão de texto':revisoesPendentes.map(r=>r.campo).join(', '),
   'Informações a confirmar':faltantes.join(', '),
   'Pendências operacionais':bloqueios.join('\n')
  });
 }
 if(parent&&require('./editor.cjs').wantsEdit(job.request)){
  const editorial=plan=>JSON.stringify([plan.estrategia,plan.leituraReportei,plan.pendencias,plan.pecas.map(p=>[p.numero,p.titulo,p.data,p.horario,p.canal,p.formato,p.publico,p.objetivo,p.acao,p.copy,p.roteiro,p.imagem,p.dependencias,p.validar,p.materialInformado])]);
  if(editorial(result.plan)===editorial(parent.plan))throw Error('A edição solicitada não alterou o planejamento. A versão anterior foi preservada.');
 }
 if(!parent){
  const leitura=require('./leitura-relatorio.cjs').leituraMensal(packet,result.plan);
  result.leituraReporteiProposta=result.plan.leituraReportei;
  result.indicadoresReportei=leitura;
  result.plan.leituraReportei=leitura.texto;
  trilha.registrar("Auditoria editorial automática","Conferiu a leitura do Reportei",leitura);
 }
 require('./ritmo-mensal.cjs').conferirAcoesFinais(result.plan.pecas,assessment.ritmoMensal);
 require('./ritmo-mensal.cjs').conferirCopyFinal(result.plan.pecas,[packet.brief,...(packet.rules||[]).map(r=>r.regra)],conferenciasDePertinencia);
 trilha.registrar("Auditoria editorial automática","Calendário após a revisão",trilha.plano(result.plan,packet));
 db.exec('BEGIN IMMEDIATE');
 try{const version=st.create(db,'versions',p.id,{...result,audit:assessment,packet,month:job.month,project:job.project,author:'IA',executor:{host:'Railway',modelo:result.orthography?'Revisão ortográfica literal':'Fluxo editorial privado no Railway',deployment:process.env.RAILWAY_DEPLOYMENT_ID},parent:job.parent,request:job.request,test:job.test,originJob:id});
 db.prepare('UPDATE jobs SET state=?,body=? WHERE id=?').run('concluído',JSON.stringify({...job,version:version.id}),id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }catch(e){const a=db.prepare('SELECT body FROM jobs WHERE id=?').get(id);if(a)db.prepare('UPDATE jobs SET state=?,body=? WHERE id=?').run('pendente',JSON.stringify({...JSON.parse(a.body),error:e.message}),id);throw e}finally{db.close()}
}
module.exports={run,frozen};
if(require.main===module){process.env.CICLO_PEDIDO_ID=process.argv[2];run(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})}
