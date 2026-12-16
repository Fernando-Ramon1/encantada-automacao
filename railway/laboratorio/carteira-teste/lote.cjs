const fs=require('fs'),{spawnSync}=require('child_process'),path=require('path');
const dir='/data/ciclo-privado-v2';
for(const etapa of ['bateria','complementos','interpretar-arte','interpretar-arte-r2']){
 const inicio=new Date();
 const r=spawnSync(process.execPath,[path.join(__dirname,etapa+'.cjs')],{stdio:'inherit'});
 if(r.status!==0)throw Error(etapa+' interrompida com '+(r.signal||r.status));
 fs.writeFileSync(path.join(dir,'etapa-'+etapa+'.json'),JSON.stringify({inicio,fim:new Date()}));
}
fs.writeFileSync(path.join(dir,'lote-concluido.json'),JSON.stringify({fim:new Date()}));
