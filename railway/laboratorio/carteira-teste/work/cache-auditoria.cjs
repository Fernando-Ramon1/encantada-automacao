const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
function arquivo(dir,input){
 if(!dir)return;
 const hash=createHash('sha256').update(process.env.RAILWAY_DEPLOYMENT_ID||'local').update('\0').update(input).digest('hex');
 return path.join(dir,'auditoria-'+hash+'.json');
}
function completa(resposta,chaves){
 return resposta&&typeof resposta==='object'&&!Array.isArray(resposta)&&chaves.every(k=>Object.hasOwn(resposta,k));
}
function ler(destino,chaves){
 if(!destino)return;
 try{const resposta=JSON.parse(fs.readFileSync(destino,'utf8'));if(completa(resposta,chaves))return resposta}
 catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
}
function gravar(destino,resposta,chaves){
 if(!destino||!completa(resposta,chaves))return;
 const tmp=destino+'.'+randomUUID()+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(resposta));fs.renameSync(tmp,destino);
}
module.exports={arquivo,completa,ler,gravar};
