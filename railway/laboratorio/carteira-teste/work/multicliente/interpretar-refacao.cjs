const {ask,object,string}=require('../consulta-editorial.cjs');
const schema=object({operacao:{type:'string',enum:['trocar foto','editar foto existente','indeterminada']},trechoDoPedido:string,quadro:string,temArquivoNovo:{type:'boolean'},proximoPasso:{type:'string',enum:['pedir novo arquivo','preparar edição','pedir esclarecimento']},pergunta:string});
function interpretarRefacao(pedido,anexos,interpretar=ask){
 const rodadas=[];
 for(let i=0;i<2;i++){
  const r=interpretar('Interprete uma refação de arte. Identifique primeiro a alteração final desejada, ainda que falte um recurso para realizá-la. Separe essa intenção do próximo passo. O primeiro arquivo é a arte de origem, e cada anexo adicional foi efetivamente entregue. Distinga um arquivo prometido de um arquivo recebido. Quando a mudança está clara e falta material, peça apenas o material ausente. Copie o trecho literal que sustenta a interpretação. A pergunta fica vazia quando já for possível editar.\n'+JSON.stringify({pedido,anexos,revisao:rodadas.at(-1)?.pendencias}),schema);
  const citacao=r.trechoDoPedido.trim().length>3&&pedido.includes(r.trechoDoPedido.trim());
  const pendencias=[];
  if(!citacao)pendencias.push('A justificativa deve citar literalmente o pedido.');
  if(r.temArquivoNovo!==(anexos.length>1))pendencias.push('Confira a quantidade e a função dos anexos.');
  if(r.operacao==='trocar foto'&&r.proximoPasso!==(anexos.length>1?'preparar edição':'pedir novo arquivo'))pendencias.push('A ação seguinte precisa respeitar se a imagem de substituição já chegou.');
  if(r.proximoPasso==='pedir novo arquivo'&&(!r.pergunta.trim()||!/(?:arquiv|fot[oa]|imagem|anex|envi)/iu.test(r.pergunta)))pendencias.push('A pergunta deve solicitar o recurso que falta.');
  rodadas.push({resultado:r,pendencias});
  if(!pendencias.length)return {resultado:r,citacao,rodadas,retomar:r.operacao==='trocar foto'&&r.proximoPasso==='preparar edição'&&r.temArquivoNovo&&anexos.length===2};
 }
 return {resultado:rodadas.at(-1).resultado,citacao:false,rodadas,retomar:false};
}
module.exports={interpretarRefacao};
