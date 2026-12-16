import {parentPort,workerData,Worker} from 'node:worker_threads';
import {usoDosPedidos} from './uso-ensaios.mjs';
if(parentPort)parentPort.postMessage(usoDosPedidos(workerData));
let pendente,atualizado=0,dados;
export async function consultarUso(){
 if(dados&&Date.now()-atualizado<60000)return dados;
 if(!pendente)pendente=new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:'/data'});
  w.once('message',v=>{dados=v;atualizado=Date.now();resolve(v)});
  w.once('error',reject);w.once('exit',code=>{if(code)reject(Error('Leitura de medições interrompida.'))});
 }).finally(()=>{pendente=null});
 return pendente;
}
