const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function registrar(job,etapa,dados){
 if(!process.env.PILOT_STORE||! /^[a-f\d-]{36}$/i.test(job))return;
 const pasta=path.join(process.env.PILOT_STORE,'andamento-mensal',job);
 fs.mkdirSync(pasta,{recursive:true});
 const destino=path.join(pasta,etapa+'.json'),tmp=destino+'.'+crypto.randomUUID();
 fs.writeFileSync(tmp,JSON.stringify({job,etapa,em:new Date(),...dados}));fs.renameSync(tmp,destino);
}
module.exports={registrar};
