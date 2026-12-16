import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
export function retomarEnsaios(dir='/data/ciclo-privado-v2'){
 const marca=path.join(dir,'autorizar-ciclo.json');
 if(!fs.existsSync(marca))return;
 const arquivo=path.join(dir,'lote-processo.json');
 let anterior={};
 try{anterior=JSON.parse(fs.readFileSync(arquivo))}catch{}
 if(anterior.pid){
  try{if(fs.readFileSync('/proc/'+anterior.pid+'/cmdline','utf8').split('\0')[1]==='/app/carteira-teste/lote.cjs')return}catch{}
 }
 if(fs.existsSync(path.join(dir,'lote-concluido.json')))return;
 const tentativas=(anterior.tentativas||[]).filter(t=>Date.now()-t<3600000);
 if(tentativas.length>=3)return;
 const log=fs.openSync(path.join(dir,'lote.log'),'a');
 try{
  const child=spawn(process.execPath,['/app/carteira-teste/lote.cjs'],{detached:true,stdio:['ignore',log,log]});
  fs.writeFileSync(arquivo,JSON.stringify({pid:child.pid,tentativas:[...tentativas,Date.now()],deploy:process.env.RAILWAY_DEPLOYMENT_ID,inicio:new Date()}));
  child.unref();
 }finally{fs.closeSync(log)}
}
