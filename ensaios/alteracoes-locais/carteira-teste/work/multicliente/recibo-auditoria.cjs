const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {auditPlanPiece}=require('./auditoria-ficha.cjs');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const politica=[
 './auditoria-ficha.cjs','./provas-ficha.cjs','./refacao-documental.cjs','./afirmacoes.cjs',
 './medidas.cjs','./fidelidade.cjs','./pendencia-operacional.cjs','./revisao-linguagem.cjs',
 './trechos-legenda.cjs','./bruto-informado.cjs','./calendario-etapas.cjs','./redacao-conta.cjs',
 './fontes.cjs','./historicos.cjs','./escopo.cjs','./tarefas-citadas.cjs','./material-da-proposta.cjs','./data-da-comemoracao.cjs','../consulta-editorial.cjs',
 '../../infer.mjs','../../formato-inferencia.mjs'
].map(f=>sha(fs.readFileSync(path.join(__dirname,f))));
function auditar(job,peca,campos,fontes,revisar=auditPlanPiece){
 const store=process.env.PILOT_STORE;
 if(!store||! /^[a-f\d-]{36}$/i.test(job))return revisar(peca,campos,fontes);
 const pasta=path.join(store,'conferencias-por-pedido',job);
 const contexto={numero:peca.numero,data:peca.data,fontes:peca.fontes||[],tarefa:peca.tarefa,validar:peca.validar,titulo:peca.titulo,formato:peca.formato,nomeNoCronograma:peca.cronograma?.nome,pautaBaseDaData:peca.cronograma?.pautaBaseDaData,episodioDeOrigem:peca.episodioDeOrigem,materialInformado:peca.materialInformado};
 const chave=sha(JSON.stringify([politica,process.env.RAILWAY_DEPLOYMENT_ID,process.env.DELEGACAO_EDITORIAL,process.env.CICLO_CLIENTE,process.env.RESERVA_EDITORIAL,contexto,campos,fontes]));
 const destino=path.join(pasta,chave+'.json');
 if(fs.existsSync(destino)){
  let r;try{r=JSON.parse(fs.readFileSync(destino))}catch{}
  if(r?.pedido===job&&r.entrada===chave&&Array.isArray(r.conferencia)&&sha(JSON.stringify(r.conferencia))===r.hash)return r.conferencia;
 }
 const conferencia=revisar(peca,campos,fontes);
 fs.mkdirSync(pasta,{recursive:true});
 const tmp=destino+'.'+crypto.randomUUID();
 fs.writeFileSync(tmp,JSON.stringify({pedido:job,entrada:chave,hash:sha(JSON.stringify(conferencia)),em:new Date(),conferencia}));
 fs.renameSync(tmp,destino);
 return conferencia;
}
module.exports={auditar};
