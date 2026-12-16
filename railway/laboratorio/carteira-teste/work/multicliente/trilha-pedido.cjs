const fs=require('node:fs'),path=require('node:path');
function registrar(responsavel,acao,campos,revisaoLegenda,estrutura){
 const dir=process.env.TRILHA_DO_PEDIDO;
 if(dir&&process.env.FUNCIONARIO_EDITORIAL&&['Redação · IA','Planejamento · IA'].includes(responsavel))responsavel=process.env.FUNCIONARIO_EDITORIAL;
 if(dir)fs.appendFileSync(path.join(dir,'etapas.jsonl'),JSON.stringify({em:new Date().toISOString(),responsavel,acao,campos,revisaoLegenda,estrutura})+'\n');
}
function texto(p){
 return Object.fromEntries(['titulo','abertura','corpo','final','laminas','telas'].filter(k=>p[k]!=null).map(k=>[k,Array.isArray(p[k])?p[k].join('\n\n'):p[k]]));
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
 const campos={copy:'Copy',roteiro:'Roteiro',imagem:'Direção de imagem',titulo:'Título',situacaoDoMaterial:'Situação do material',vigenciaDoMaterial:'Vigência do material'};
 return conferencia.filter(c=>c.status==='pendente').map(c=>({campo:campos[c.field]||c.field,estado:c.status,passagem:c.claim,motivo:c.motivo}));
}
module.exports={registrar,texto,plano,mudancasNasPautas,pendenciasDaPauta};
