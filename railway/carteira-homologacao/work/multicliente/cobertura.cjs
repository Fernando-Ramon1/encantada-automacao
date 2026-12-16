const path=require('path'),fs=require('fs'),crypto=require('crypto');
const dir=process.env.ENCANTADA_MATRIZ||'./dados-ficticios/matriz';
function snapshot(){const f=path.join(dir,'matriz_incremental_atual.json');if(!fs.existsSync(f))return {rows:new Map(),revision:null};const bytes=fs.readFileSync(f),m=JSON.parse(bytes);return {rows:new Map(m.tarefas.map(r=>[+r.task_id,r])),revision:crypto.createHash('sha256').update(bytes).digest('hex'),at:m.atualizacao_automatica?.at_utc||m.snapshot_utc}}
function assess(task,s){const r=s.rows.get(+task);return {matriz:s.revision,consultadoEm:s.at,situacao:r?.situacao_observada||'sem registro',dados:r?.dados,anexos:r?.anexos,historicos:r?.historicos,completaNoEscopo:!!r&&!r.quarentena&&r.dados==='DADOS_COBERTURA_PROVADA_NO_ESCOPO'&&r.anexos==='TODOS_PROVADOS_ESCOPO_VISIVEL'&&r.historicos==='TODOS_PROVADOS_ESCOPO_VISIVEL'}}
module.exports={snapshot,assess};
