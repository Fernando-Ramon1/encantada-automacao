const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const historico=require('./work/multicliente/historico.cjs');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function gravar(dir,n,valor){
 const p=path.join(dir,n),tmp=p+'.'+randomUUID();fs.writeFileSync(tmp,JSON.stringify(valor));fs.renameSync(tmp,p);
}
function fonte(cliente,id){
 return historico.catalog(cliente).find(f=>f.id===id);
}
function resumo(base){
 const nomes='janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
 const titulo=base.title.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const meses=nomes.flatMap((nome,i)=>new RegExp('\\b'+nome+'\\b').test(titulo)?[String(i+1).padStart(2,'0')]:[]);
 for(const m of titulo.matchAll(/\b20\d\d[-/](0[1-9]|1[012])\b/g))if(!meses.includes(m[1]))meses.push(m[1]);
 const texto=String(base.text||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const campo=texto.match(/(?:^|\n)\s*mes(?: de)? referencia\s*:\s*(\p{L}+)/u)?.[1];
 const i=nomes.indexOf(campo),mesExplicito=i===-1?'':String(i+1).padStart(2,'0');
 const conflito=mesExplicito&&meses.length&&!meses.includes(mesExplicito);
 return {id:base.id,titulo:base.title,origem:base.origin,coleta:base.at,
  geral:base.id.startsWith('orig-geral-'),tarefas:base.rows.length,
  avisoMes:conflito?'O nome do arquivo e o mês de referência no texto divergem. Confirme o período antes de usar.':'',
  meses:conflito?[]:meses.length?meses:mesExplicito?[mesExplicito]:[]};
}
function executar(dir,meta,escrever){
 const base=JSON.parse(fs.readFileSync(path.join(dir,'base-historica.json'),'utf8'));
 if(base.cliente!==meta.cliente||base.ator!==meta.ator||base.origem!==meta.origemPlano||hash(base.plano)!==meta.versaoBase)throw Error('A origem do planejamento diverge da escolhida no pedido.');
 const plano=base.plano;
 let v;
 try{v=historico.edit(plano,meta.pedido,escrever)}catch(e){
  if(!(e instanceof historico.FaltaContexto))throw e;
  return {titulo:plano.title,estado:'Precisa de esclarecimento',texto:e.message,planoAnterior:plano,origemPlano:meta.origemPlano,...(e.devolucoes?.length&&{devolucoes:e.devolucoes})};
 }
 const atualizado={...plano,text:v.text,rows:v.rows};
 const datasAlteradas=atualizado.rows.filter(r=>plano.rows.some(a=>a.id===r.id&&a.date!==r.date)).length;
 const mudancas=historico.mudancasDoTexto(plano.text,atualizado.text);
 return {titulo:plano.title,estado:'Para revisão humana',texto:v.summary,versao:hash(atualizado),planoAnterior:plano,planoAtual:atualizado,datasAlteradas,...(mudancas.length&&{mudancasDoTexto:mudancas}),...(v.campoEditado&&{campoEditado:v.campoEditado}),origemPlano:meta.origemPlano,fontes:[plano.origin+' · '+plano.source]};
}
module.exports={fonte,resumo,hash,gravar,executar};
