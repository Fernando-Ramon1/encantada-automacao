const fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function obter(dir,meta,perfil,mes,brief,consultar){
 const arquivo=path.join(dir,'fontes-consultadas.json'),chave=digest([meta.id,meta.ator,meta.reserva||'',perfil.id,mes,brief]);
 function ler(){
  const r=JSON.parse(fs.readFileSync(arquivo,'utf8'));
  if(r.chave!==chave||r.pacote?.client!==perfil.id||r.pacote.month!==mes||digest(r.pacote)!==r.hash)throw Error('O recibo de fontes não corresponde ao pedido. A versão foi preservada.');
  return r.pacote;
 }
 if(fs.existsSync(arquivo))return {pacote:ler(),retomada:true};
 const pacote=await consultar();
 if(pacote?.client!==perfil.id||pacote.month!==mes)throw Error('As fontes consultadas não correspondem ao cliente e mês deste pedido.');
 const tmp=arquivo+'.'+randomUUID()+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify({chave,hash:digest(pacote),pacote}));
 try{fs.linkSync(tmp,arquivo);return {pacote,retomada:false}}
 catch(e){if(e.code!=='EEXIST')throw e;return {pacote:ler(),retomada:true}}
 finally{fs.unlinkSync(tmp)}
}
module.exports={obter};
