function perguntarAlinhamento(pedido, confirmadoPor) {
 const instrucoes=pedido.split(/\n(?:Pergunta anterior do fluxo|Complemento do pedido):/iu)[0];
 const exigencia=/(?:^|[.!?\n]\s*)antes de (?:começar|iniciar)(?: o planejamento)?,?\s+(?:falar|fale|alinhar|alinhe|conversar|converse) com (?:a |o )?([\p{L}-]+)(?=[.!?\n]|$)/iu.exec(instrucoes);
 if(!exigencia)return null;
 const pessoa=exigencia[1];
 if(confirmadoPor?.toLocaleLowerCase('pt-BR')===pessoa.toLocaleLowerCase('pt-BR'))return null;
 return {tipoPendencia:'contexto',alinhamentoCom:pessoa,texto:'O briefing pede uma conversa com '+pessoa+' antes de começar. O alinhamento já aconteceu? Se sim, conte o que ficou combinado para o planejamento.'};
}
function confirmaConversa(resposta,pessoa) {
 const interlocutor=/\b(?:conversei|conversamos|falei|falamos|alinhei|alinhamos) com (?:a |o )?([\p{L}-]+)/iu.exec(resposta)?.[1];
 if(interlocutor&&!['ela','ele',pessoa.toLocaleLowerCase('pt-BR')].includes(interlocutor.toLocaleLowerCase('pt-BR')))return false;
 return /^(?:sim\b|(?:já )?(?:conversei|conversamos|falei|falamos|alinhei|alinhamos)\b|alinhamento (?:feito|realizado|concluído)\b)/iu.test(resposta.trim())&&
  !/\b(?:ainda não|não (?:falei|falamos|conversei|conversamos|aconteceu|alinhamos|foi (?:feito|realizado))|vou (?:falar|conversar|alinhar)|vamos (?:falar|conversar|alinhar))\b/iu.test(resposta);
}
module.exports={perguntarAlinhamento,confirmaConversa};
