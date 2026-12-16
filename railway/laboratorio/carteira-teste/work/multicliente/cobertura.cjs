const path=require('path'),fs=require('fs'),crypto=require('crypto');
const dir=process.env.ENCANTADA_MATRIZ||'./dados-ficticios/matriz';
function snapshot(cliente,diretorio=dir,tarefasDoDossie=[]){
 const arquivo=require('./cobertura-arquivada.json'),rows=new Map();
 if(!Object.hasOwn(arquivo.clientes,cliente))return {rows,revision:null};
 const f=path.join(diretorio,'matriz_incremental_atual.json');
 if(fs.existsSync(f)){
  const bytes=fs.readFileSync(f),m=JSON.parse(bytes);
  const ids=new Set([...Object.values(arquivo.clientes[cliente]).flat(),...tarefasDoDossie].map(Number));
  for(const r of m.tarefas)if(ids.has(+r.task_id))rows.set(+r.task_id,r);
  return {rows,revision:crypto.createHash('sha256').update(bytes).digest('hex'),at:m.atualizacao_automatica?.at_utc||m.snapshot_utc};
 }
 for(const [estado,ids] of Object.entries(arquivo.clientes[cliente])){
  for(const id of ids)rows.set(id,{task_id:id,...arquivo.estados[estado]});
 }
 return {rows,revision:arquivo.revision,at:arquivo.at,origem:'Matriz arquivada da coleta'};
}
function assess(task,s){const r=s.rows.get(+task);return {matriz:s.revision,consultadoEm:s.at,situacao:r?.situacao_observada||'sem registro',dados:r?.dados,anexos:r?.anexos,historicos:r?.historicos,completaNoEscopo:!!r&&!r.quarentena&&r.dados==='DADOS_COBERTURA_PROVADA_NO_ESCOPO'&&r.anexos==='TODOS_PROVADOS_ESCOPO_VISIVEL'&&r.historicos==='TODOS_PROVADOS_ESCOPO_VISIVEL'}}
function reconciliar(anterior,estado){
 if(!/(?:\bparci(?:al|ais)\b|\bincomplet[oa]s?\b|\bpendentes?\b|\bsem (?:conferência|revalidação)\b)/iu.test(estado?.situacao||''))return anterior;
 return {...anterior,completaNaMatriz:anterior.completaNaMatriz??anterior.completaNoEscopo,completaNoEscopo:false,ultimaVerificacao:estado};
}
module.exports={snapshot,assess,reconciliar};
