import fs from 'node:fs';
import path from 'node:path';
import {versaoDeArte} from './troca-de-foto.mjs';
function somarTokens(item,entrada,saida){
 item.tokens+=entrada+saida;
 item.tokensEntrada=(item.tokensEntrada??0)+entrada;
 item.tokensSaida=(item.tokensSaida??0)+saida;
}
function somarTempos(item,filaMs,execucaoMs){
 item.comTempos=(item.comTempos??0)+1;
 item.filaMs=(item.filaMs??0)+filaMs;
 item.execucaoMs=(item.execucaoMs??0)+execucaoMs;
}
function leiturasReutilizadas(dir){
 const arquivo=path.join(dir,'etapas.jsonl');
 if(!fs.existsSync(arquivo))return;
 const recibos=new Set();
 let consultas=0;
 for(const linha of fs.readFileSync(arquivo,'utf8').split('\n')){
  if(!linha.includes('"auditoria-'))continue;
  let e;try{e=JSON.parse(linha)}catch{continue}
  if(!/^(?:Reutilizou a conferência das mesmas afirmações deste pedido$|Consultou a leitura anterior da mesma frase deste pedido$|Retomou a comparação já concluída destas pautas$|Recuperou a conferência salva · )/u.test(e.acao))continue;
  const recibo=e.campos?.['Recibo da leitura']||e.campos?.['Recibo do mesmo pedido']||e.campos?.Recibo;
  if(!/^auditoria-[0-9a-f]{64}\.json$/u.test(recibo))continue;
  recibos.add(recibo);consultas++;
 }
 if(consultas)return {consultas,recibosDistintos:recibos.size};
}
export function usoDosEnsaios(dir,pedidos){
 const porDemanda={},total={chamadas:0,comMedicao:0,semVinculo:0,tokens:0};
 if(!fs.existsSync(dir))return {porDemanda,total};
 for(const nome of fs.readdirSync(dir).filter(n=>n.endsWith('.json'))){
 let r;try{r=JSON.parse(fs.readFileSync(path.join(dir,nome)))}catch{continue}
 total.chamadas++;
 const medido=Number.isFinite(r.entradaMedida)&&Number.isFinite(r.saidaMedida);
 if(medido){total.comMedicao++;total.tokens+=r.entradaMedida+r.saidaMedida}
 if(!r.job){total.semVinculo++;continue}
 if(pedidos&&(!pedidos.has(r.job)||pedidos.get(r.job).cliente!==r.cliente))continue;
 const item=porDemanda[r.job]??={chamadas:0,comMedicao:0,tokens:0};
 item.chamadas++;
 let papel;
 if(pedidos&&typeof r.papel==='string'&&r.papel.trim()){
  const papeis=item.porPapel??=[];
  papel=papeis.find(p=>p.nome===r.papel);
  if(!papel){papel={nome:r.papel,chamadas:0,medidas:0,tokens:0};papeis.push(papel)}
  papel.chamadas++;
  if(medido){papel.medidas++;somarTokens(papel,r.entradaMedida,r.saidaMedida)}
 }
 if(medido){
  item.comMedicao++;somarTokens(item,r.entradaMedida,r.saidaMedida);
 }
 if(pedidos&&r.fase==='concluída'&&Number.isFinite(r.filaMs)){
  const duracao=Date.parse(r.em)-Date.parse(r.inicio);
  if(duracao>=r.filaMs&&r.filaMs>=0){
   somarTempos(item,r.filaMs,duracao-r.filaMs);
   if(papel)somarTempos(papel,r.filaMs,duracao-r.filaMs);
   const partes=['carregarMs','atePrimeiroTokenMs','gerarRestanteMs'];
   if(partes.every(k=>Number.isFinite(r[k])&&r[k]>=0)){
    const etapas=item.etapas??={chamadas:0,carregarMs:0,atePrimeiroTokenMs:0,gerarRestanteMs:0};
    etapas.chamadas++;
    for(const k of partes)etapas[k]+=r[k];
   }
  }
 }
 }
 return {porDemanda,total};
}
export function usoDosPedidos(root){
 const pasta=path.join(root,'pedidos-area-de-trabalho'),pedidos=new Map();
 if(!fs.existsSync(pasta))return [];
 for(const nome of fs.readdirSync(pasta).filter(n=>/^[a-f0-9-]{36}$/.test(n))){
  const dir=path.join(pasta,nome);
  const arquivo=path.join(dir,'pedido.json');if(!fs.existsSync(arquivo))continue;
  const p=JSON.parse(fs.readFileSync(arquivo,'utf8'));if(p.id!==nome)continue;
  const saida=path.join(dir,'resultado.json');
  const resultado=fs.existsSync(saida)?JSON.parse(fs.readFileSync(saida,'utf8')):null;
  const estado=p.tipo==='arte'?versaoDeArte(dir,resultado).estado:resultado?.estado||'Em andamento';
  const agentes=new Map(),log=path.join(dir,'chamadas-equipe.jsonl');
  if(fs.existsSync(log))for(const linha of fs.readFileSync(log,'utf8').split('\n').filter(Boolean)){
   let e;try{e=JSON.parse(linha)}catch{continue}
   if(e.demanda!==nome||!e.papel||!e.area)continue;
   const chave=e.area+' · '+e.papel,a=agentes.get(chave)||{papel:chave,chamadas:0,medidas:0,tokens:0};
   a.chamadas++;
   if(Number.isFinite(e.entrada)&&Number.isFinite(e.saida)){a.medidas++;somarTokens(a,e.entrada,e.saida)}
   if(e.estado==='ok'&&[e.filaMs,e.execucaoMs].every(ms=>Number.isFinite(ms)&&ms>=0)){
    somarTempos(a,e.filaMs,e.execucaoMs);
   }
   agentes.set(chave,a);
  }
  let ultimaAtividade;
  const registro=path.join(dir,'atividade-modelo.json');
  if(!resultado&&fs.existsSync(registro)){
   try{
    const a=JSON.parse(fs.readFileSync(registro,'utf8'));
    if(Number.isFinite(Date.parse(a.em))&&['em fila','carregando modelo','preparando contexto','lendo entrada','gerando','falha','concluída'].includes(a.fase)){
     ultimaAtividade={em:a.em,fase:a.fase,papel:a.papel};
     if(a.fase==='em fila'&&Number.isSafeInteger(a.chamadasAntes)&&a.chamadasAntes>=0)ultimaAtividade.chamadasAntes=a.chamadasAntes;
    }
   }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
  }
  const decorrido=Date.parse(resultado?.fim)-Date.parse(p.em);
  pedidos.set(nome,{id:nome,cliente:p.cliente,nome:p.nome,tipo:p.tipo,ator:p.ator,em:p.em,estado,ultimaAtividade,leiturasReutilizadas:leiturasReutilizadas(dir),agentes:[...agentes.values()],...(Number.isFinite(decorrido)&&decorrido>=0?{tempoAteResultadoMs:decorrido}:{})});
 }
 const {porDemanda}=usoDosEnsaios(path.join(root,'ciclo-privado-v2','medicao'),pedidos);
 return [...pedidos.values()].map(p=>({...p,uso:porDemanda[p.id]||null})).sort((a,b)=>b.em.localeCompare(a.em));
}
