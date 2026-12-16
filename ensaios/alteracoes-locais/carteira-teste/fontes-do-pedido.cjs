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
function acrescentarDocumentos(base,consulta,perfil,pedido,projeto=base.project){
 if(base.client!==perfil.id||consulta.client!==perfil.id)throw Error('A consulta complementar precisa pertencer ao mesmo cliente da versão.');
 const caixa=base.dropbox||{},originais=caixa.sources||[];
 const novas=require('./work/multicliente/escopo.cjs').scoped(perfil,consulta.dropbox,pedido);
 const chave=d=>JSON.stringify([d.id||d.path,d.rev,d.excerpt]);
 const vistos=new Set(originais.map(chave)),sources=[...originais];
 const projetosDasTarefas=new Map((base.ekyte?.tasks||[]).map(t=>[String(t.id),String(t.project||'')]));
 for(const d of novas.sources){
  if(!d.rev||!d.excerpt||vistos.has(chave(d)))continue;
  if(projeto&&(d.project||d.task)&&String(d.project||projetosDasTarefas.get(String(d.task))||'')!==String(projeto))continue;
  sources.push({...d,usoNaConsulta:'Busca complementar da refação'});vistos.add(chave(d));
 }
 return {...base,dropbox:{...caixa,sources,excluidos:[...(caixa.excluidos||[]),...(novas.excluidos||[])],
  consultaComplementar:{em:consulta.at,estado:novas.state,notas:novas.notes||[]}}};
}
function registrarConsultas(pacote,retomada,registrar){
 for(const [chave,nome] of [['dropbox','Dropbox'],['ekyte','eKyte'],['reportei','Reportei'],['read_ai','Read.ai']]){
  const estado=pacote[chave]?.state||'Estado da consulta indisponível';
  if(retomada){
   registrar('Busca de referências',nome+(pacote[chave]?' · reaproveitou o registro deste pedido':' · ausente no registro deste pedido'),{
    'Estado na coleta original':estado,'Data do registro':pacote.at||'Sem data registrada'
   });
  }else registrar('Busca de referências',nome+' · '+estado);
 }
}
module.exports={obter,acrescentarDocumentos,registrarConsultas};
