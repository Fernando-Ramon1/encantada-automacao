import fs from 'node:fs';
import path from 'node:path';
import {versaoDeArte} from './troca-de-foto.mjs';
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
 if(pedidos&&typeof r.papel==='string'&&r.papel.trim()){
  const papeis=item.porPapel??=[];
  let papel=papeis.find(p=>p.nome===r.papel);
  if(!papel){papel={nome:r.papel,chamadas:0,medidas:0,tokens:0};papeis.push(papel)}
  papel.chamadas++;
  if(medido){papel.medidas++;papel.tokens+=r.entradaMedida+r.saidaMedida}
 }
 if(medido){
  item.comMedicao++;item.tokens+=r.entradaMedida+r.saidaMedida;
  item.tokensEntrada=(item.tokensEntrada||0)+r.entradaMedida;
  item.tokensSaida=(item.tokensSaida||0)+r.saidaMedida;
 }
 if(pedidos&&r.fase==='concluída'&&Number.isFinite(r.filaMs)){
  const duracao=Date.parse(r.em)-Date.parse(r.inicio);
  if(duracao>=r.filaMs&&r.filaMs>=0){
   item.comTempos=(item.comTempos||0)+1;item.filaMs=(item.filaMs||0)+r.filaMs;
   item.execucaoMs=(item.execucaoMs||0)+duracao-r.filaMs;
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
   if(Number.isFinite(e.entrada)&&Number.isFinite(e.saida)){a.medidas++;a.tokens+=e.entrada+e.saida}
   agentes.set(chave,a);
  }
  pedidos.set(nome,{id:nome,cliente:p.cliente,nome:p.nome,tipo:p.tipo,ator:p.ator,em:p.em,estado,agentes:[...agentes.values()]});
 }
 const {porDemanda}=usoDosEnsaios(path.join(root,'ciclo-privado-v2','medicao'),pedidos);
 return [...pedidos.values()].map(p=>({...p,uso:porDemanda[p.id]||null})).sort((a,b)=>b.em.localeCompare(a.em));
}
