import fs from 'node:fs';
import path from 'node:path';
export function lerExecutor(dir, vivo=pid=>{try{return fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0')[1]==='/app/carteira-teste/bateria.cjs'}catch{return false}}){
 const arquivo=path.join(dir,'atual.json');
 if(!fs.existsSync(arquivo))return {estado:'sem execução registrada'};
 const r=JSON.parse(fs.readFileSync(arquivo));
 if(r.estado==='terminado')return {estado:'terminado',em:r.em};
 if(r.estado==='interrompido'||!Number.isInteger(r.pid)||!vivo(r.pid))return {estado:'executor interrompido',cliente:r.cliente,tipo:r.tipo,inicio:r.inicio};
 const status={estado:'em execução',cliente:r.cliente,tipo:r.tipo,inicio:r.inicio};
 if(r.tipo==='mensal'&&/^[a-f\d-]{36}$/i.test(r.job||'')){
  const pasta=path.join(dir,'banco-ensaio','andamento-mensal',r.job);
  if(fs.existsSync(pasta)){
   const etapas=fs.readdirSync(pasta).filter(n=>/^(calendario|redacao|conferencia-\d+)\.json$/.test(n)).flatMap(n=>{try{const e=JSON.parse(fs.readFileSync(path.join(pasta,n)));return e.job===r.job?[e]:[]}catch{return []}});
   const cal=etapas.find(e=>e.etapa==='calendario');
   if(cal)status.mensal={mes:cal.mes,calendario:cal.pautas,redigidas:etapas.find(e=>e.etapa==='redacao')?.fichas||0,conferidas:etapas.filter(e=>e.etapa.startsWith('conferencia-')).length};
  }
 }
 return status;
}
