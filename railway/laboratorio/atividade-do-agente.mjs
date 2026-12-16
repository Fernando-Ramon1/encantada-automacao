import fs from 'node:fs';
import path from 'node:path';

export function registrarAtividadeDoAgente(pedido,papel,inicio){
 const dir=process.env.TRILHA_DO_PEDIDO;
 if(papel==='Nando'||!dir||pedido!==process.env.CICLO_PEDIDO_ID||path.basename(dir)!==pedido)return ()=>{};
 const destino=path.join(dir,'atividade-modelo.json'),tmp=destino+'.'+process.pid+'.tmp';
 return (fase,detalhes={})=>{
  fs.writeFileSync(tmp,JSON.stringify({inicio,em:new Date(),fase,papel,...detalhes}));
  fs.renameSync(tmp,destino);
 };
}
