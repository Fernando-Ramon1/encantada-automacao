const {units,select,acceptable}=require('./afirmacoes.cjs');
const {object,string}=require('../consulta-editorial.cjs');

function trechosDaFonte(fonte){
 if(fonte.type==='legenda transcrita'){
  return require('./trechos-legenda.cjs').trechosLegenda(fonte.text).map(t=>t.fala);
 }
 return units(fonte.text);
}

function provasDasFrases(unidades,fontes){
 const candidatos=fontes.flatMap(fonte=>trechosDaFonte(fonte).map((trecho,i)=>({
  id:fonte.id+'#'+(i+1),title:fonte.title,text:trecho,type:fonte.type,fonte
 })));
 const campos={},opcoes={},trechos=new Map();
 for(const [i,unidade] of unidades.entries()){
  const k='u'+i;
  const permitidos=candidatos.filter(c=>acceptable(unidade.claim,c.fonte,c.text));
  const selecao=select(permitidos,unidade.claim,5);
  for(const c of selecao)trechos.set(c.id,{chave:c.id,id:c.fonte.id,tipo:c.type,trecho:c.text});
  opcoes[k]=selecao.map(c=>c.id);
  campos[k]=object({decisao:{type:'string',enum:['editorial','ajuste de redação','pendente',...opcoes[k]]},motivo:string});
 }
 return {campos:object(campos),opcoes,trechos};
}

function contextoDoGrupo(campos,pendenciasDaEquipe,unidades,provas,chaves){
 const opcoes=Object.fromEntries(chaves.map(k=>[k,provas.opcoes[k]]));
 const ids=new Set(Object.values(opcoes).flat());
 return {campos,pendenciasDaEquipe,unidades:chaves.map(k=>({chave:k,...unidades[Number(k.slice(1))]})),opcoes,trechos:[...ids].map(id=>provas.trechos.get(id))};
}
function lerPareceres(resposta,provas){
 return Object.fromEntries(Object.entries(resposta).map(([k,r])=>{
  const prova=provas.opcoes[k]?.includes(r.decisao)&&provas.trechos.get(r.decisao);
  return [k,prova?{status:'sustentada',id:prova.id,trecho:prova.trecho,motivo:r.motivo}:{status:['editorial','ajuste de redação'].includes(r.decisao)?r.decisao:'pendente',id:'',trecho:'',motivo:r.motivo}];
 }));
}
module.exports={provasDasFrases,lerPareceres,contextoDoGrupo};
