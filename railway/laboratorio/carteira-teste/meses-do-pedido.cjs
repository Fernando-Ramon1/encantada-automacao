const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
function anteriores(dir,meta){
 const pasta=path.dirname(dir),candidatos=[];
 for(const ent of fs.readdirSync(pasta,{withFileTypes:true})){
  if(!ent.isDirectory()||ent.name===meta.id||!/^[0-9a-f-]{36}$/i.test(ent.name))continue;
  const origem=path.join(pasta,ent.name);
  let pedido,resultado;
  try{
   pedido=JSON.parse(fs.readFileSync(path.join(origem,'pedido.json'),'utf8'));
   if(pedido.id!==ent.name||pedido.cliente!==meta.cliente||pedido.ator!==meta.ator||pedido.tipo!=='mensal'||!pedido.mes||pedido.mes>=meta.mes)continue;
   resultado=JSON.parse(fs.readFileSync(path.join(origem,'resultado.json'),'utf8'));
   if(resultado.versao)candidatos.push({origem,pedido,resultado});
  }catch(e){if(e.code!=='ENOENT')console.warn('Histórico mensal ilegível',ent.name)}
 }
 candidatos.sort((a,b)=>b.pedido.mes.localeCompare(a.pedido.mes)||String(b.resultado.fim).localeCompare(String(a.resultado.fim)));
 const meses=new Map();
 for(const {origem,pedido,resultado} of candidatos){
  let db;
  try{
   db=new DatabaseSync(path.join(origem,'carteira.sqlite'),{readOnly:true});
   const linha=db.prepare('SELECT body FROM versions WHERE client=? AND id=?').get(meta.cliente,resultado.versao);
   const v=linha&&JSON.parse(linha.body),chave=pedido.mes+'/'+(v?.project||'');
   if(v?.packet?.client!==meta.cliente||v.month!==pedido.mes||meses.has(chave)||!v.plan?.pecas?.length)continue;
   meses.set(chave,{versao:resultado.versao,pedido:pedido.id,month:pedido.mes,projeto:v.project||'mensal do cliente',estado:resultado.estado,uso:'Comparação de temas de um pedido anterior do piloto. Aprovação pelo cliente não verificada.',ideas:v.plan.pecas.map(p=>[p.titulo,p.acao])});
   if(meses.size===12)break;
  }catch(e){console.warn('Versão mensal indisponível',pedido.id,e.code||e.name)}
  finally{db?.close()}
 }
 return [...meses.values()];
}
module.exports={anteriores};
