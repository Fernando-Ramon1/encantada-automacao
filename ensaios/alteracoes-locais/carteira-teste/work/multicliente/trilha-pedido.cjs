const fs=require('node:fs'),path=require('node:path');
function registrar(responsavel,acao,campos,revisaoLegenda,estrutura){
 const dir=process.env.TRILHA_DO_PEDIDO;
 if(dir&&process.env.FUNCIONARIO_EDITORIAL&&['Redação · IA','Planejamento · IA'].includes(responsavel))responsavel=process.env.FUNCIONARIO_EDITORIAL;
 if(dir)fs.appendFileSync(path.join(dir,'etapas.jsonl'),JSON.stringify({em:new Date().toISOString(),responsavel,acao,campos,revisaoLegenda,estrutura})+'\n');
}
function texto(p){
 return Object.fromEntries(['titulo','abertura','corpo','final','laminas','telas'].filter(k=>p[k]!=null).map(k=>[k,Array.isArray(p[k])?p[k].join('\n\n'):p[k]]));
}
function manteveTextoDaLegenda(anterior,refacao){
 return ['titulo','abertura','corpo','final'].every(k=>!Object.hasOwn(refacao,k)||anterior[k]===refacao[k]);
}
function plano(p,packet){
 const campos={Estratégia:p.estrategia||''};
 if(packet){
  if(p.leituraReportei)campos['Leitura do Reportei']=p.leituraReportei;
  if(p.pendencias?.length)campos['Pendências do mês']=p.pendencias.join('\n');
  const {fichas}=require('../../calendario-entrega.cjs').calendarioEntrega(p,packet);
  for(const f of fichas)campos['Pauta '+f.numero]=[
   [f.data,f.horario,f.titulo].filter(Boolean).join(' · '),
   ...f.detalhes.map(d=>d.rotulo+' — '+d.texto)
  ].join('\n');
  return campos;
 }
 for(const f of p.pecas)campos['Pauta '+f.numero]=[f.data,f.horario,f.titulo,f.publico,f.objetivo,f.canal,f.formato,f.acao,f.copy,f.roteiro,f.imagem,f.validar].filter(Boolean).join('\n');
 return campos;
}
function mudancasNasPautas(anterior,candidata,numeros){
 const alteracoes=[];
 for(const numero of numeros){
  const antes=anterior.pecas.find(p=>p.numero===numero),depois=candidata.pecas.find(p=>p.numero===numero);
  if(!antes||!depois)continue;
  for(const campo of ['titulo','objetivo','acao','copy','roteiro','imagem','validar']){
   if(antes[campo]===depois[campo])continue;
   alteracoes.push({numero,campo,antes:antes[campo]||'',candidata:depois[campo]||''});
  }
 }
 return {comparacaoDaPauta:{emRevisao:true,alteracoes}};
}
function pendenciasDaPauta(conferencia){
 const campos={copy:'Copy',roteiro:'Roteiro',imagem:'Direção de imagem',titulo:'Título',validar:'A validar',situacaoDoMaterial:'Situação do material',vigenciaDoMaterial:'Vigência do material'};
 return conferencia.filter(c=>c.status==='pendente').map(c=>({campo:campos[c.field]||c.field,estado:c.status,passagem:c.claim,motivo:c.motivo,
  ...(c.referenciaInterna&&{tipoPendencia:'falta redigir o roteiro'})}));
}
function compararEdicao(anterior,candidata,campos,duvidas,restantes){
 const alteracoes=campos.filter(k=>anterior[k]!==candidata[k]).map(campo=>({campo,antes:anterior[campo],candidata:candidata[campo]}));
 const novas=restantes.filter(c=>!duvidas.some(a=>a.field===c.field&&a.claim===c.claim));
 const aplicada=alteracoes.length>0&&restantes.length<duvidas.length&&!novas.length;
 return {comparacaoDaEdicao:{aplicada,alteracoes},
  ...(novas.length&&{'Motivo da devolução':'A candidata introduziu outra passagem sem comprovação. Confira os trechos abaixo.'}),
  'Passagens pendentes antes':duvidas.length,'Passagens pendentes na refação':restantes.length,
  ...(restantes.length?{passagens:pendenciasDaPauta(restantes)}:{})};
}
function passagensDoRoteiro(checks,fontes){
 return checks.map(c=>{
  const registro={campo:c.field,passagem:c.claim,estado:c.status};
  if(c.redacaoSolicitadaNoBriefing)registro.redacaoSolicitadaNoBriefing=c.redacaoSolicitadaNoBriefing;
  if(c.motivo)registro.motivo=c.motivo;
  if(c.status==='sustentada'){
   registro.fonte=c.id;registro.trecho=c.quote;
   if(c.camposComPassagem?.length)registro.camposComPassagem=c.camposComPassagem;
   const origem=require('./provas-ficha.cjs').fonteDaPassagem(fontes,c);
   if(origem?.title)registro.documento=origem.title;
  }
  return registro;
 });
}
module.exports={registrar,texto,manteveTextoDaLegenda,plano,mudancasNasPautas,pendenciasDaPauta,compararEdicao,passagensDoRoteiro};
