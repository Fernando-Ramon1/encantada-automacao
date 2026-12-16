const {ask,object,string}=require('../consulta-editorial.cjs');
function editarFechamento(prev,pedido,regras,infer=ask){
 const entrada={pedido,titulo:prev.titulo,abertura:prev.abertura,corpo:prev.corpo,fechamentoAnterior:prev.final,regras};
 let motivo='',tentativas=[];
 for(let i=0;i<2;i++){
  const {final}=infer('Reescreva apenas o fechamento da peça em português. Escolha primeiro uma expressão concreta, copiada literalmente do texto público, e formule uma pergunta curta que use essa expressão ou retome a mesma ideia. Use uma ideia específica da abertura ou do corpo para que a pergunta continue o assunto da peça. Preserve a ação e o público. Respeite qualquer tema explicitamente pedido. Não introduza assunto de outra campanha, nem afirmações novas. Entregue somente o fechamento e siga as condições de forma do pedido. '+JSON.stringify({...entrada,revisao:motivo}),object({final:string}));
  const parecer=infer('Compare a sugestão com o texto completo da peça e com o pedido. Ela continua o assunto concreto do corpo e cumpre a alteração solicitada? Uma pergunta hipotética sobre um cuidado já citado pode ser coerente. Diferencie um cenário condicional de uma afirmação factual nova. Avalie o assunto, não exija que toda a lista seja repetida. A afinidade geral com a marca não basta. Aceite mudança de assunto apenas se foi solicitada expressamente. Explique a relação concreta ou o desvio. '+JSON.stringify({pedido,abertura:prev.abertura,corpo:prev.corpo,sugestao:final}),object({coerente:{type:'boolean'},motivo:string}));
  tentativas.push({final,parecer});
  const forma=!/pergunta/iu.test(pedido)||String(final).trim().endsWith('?');
  if(final?.trim()&&final!==prev.final&&forma&&parecer.coerente)return {final,conferenciaDeContinuidade:tentativas};
  motivo=parecer.motivo+' Confira também a forma solicitada.';
 }
 return {final:prev.final,conferenciaDeContinuidade:tentativas,ajustePendente:'O novo fechamento precisa de revisão. A última proposta foi preservada no histórico.'};
}
module.exports={editarFechamento};
