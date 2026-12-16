// Candidata experimental. Não altera as regras fixas nem concede aprovação.
const texto={type:'string'},lista=items=>({type:'array',items});
const objeto=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const schema=objeto({
 acertos:lista(texto),
 erros:lista(objeto({tipo:{type:'string',enum:['omissão','afirmação sem sustentação','contradição','problema editorial']},trechoAtual:texto,origem:{type:'string',enum:['briefing','critério','fonte']},trechoOrigem:texto,justificativa:texto,orientacao:texto})),
 sugestoes:lista(texto),limitacoes:lista(texto),perguntasEssenciais:lista(texto)
});
const instrucao=`Revise a versão final conforme o pedido, as regras fixas recebidas e as fontes. Separe erros que tornam necessária uma refação, sugestões editoriais opcionais, limites da conferência e informações essenciais ausentes. Preserve o alcance da tarefa: uma referência de outra tarefa oferece contexto, não uma obrigação de incluir seu tema. Um critério de qualidade continua aplicável, mas a devolução exige explicar o prejuízo concreto na peça atual; a possibilidade de escrever de outro jeito não demonstra defeito. Não exija que cada frase seja exclusiva da marca. Avalie a contribuição do conjunto. Não transforme falta de dados de concorrentes, desempenho futuro ou nota de especialista em defeito textual sem demonstrar por que impede o pedido atual.
Para cada erro copie o trecho atual literal; em omissão deixe-o vazio e identifique o requisito ausente. Copie em trechoOrigem a passagem literal do briefing, critério ou fonte aplicável. Para afirmação sem sustentação, a passagem do pedido ou critério identifica a exigência de fundamentação; sua citação não comprova a afirmação: explique o que foi procurado nas fontes e não está documentado. Não use apontamentos anteriores como prova automática. Não forneça texto substituto. Na orientação descreva a correção necessária sem introduzir fatos, generalizar efeitos, fortalecer promessas ou perder condições da fonte. Registre o que deve ser preservado. Sugestões não bloqueiam a entrega. Pergunte apenas por informação indispensável à redação que a base disponível não responde. Não atribua aprovação humana nem trate histórico como regra permanente.`;
function preparar(entrada){
 const i=entrada.prompt.indexOf('{"briefing":'),f=entrada.prompt.indexOf('\nFormato dos campos:');
 if(i<0||f<i)throw Error('Entrada gerencial não reconhecida');
 const dados=JSON.parse(entrada.prompt.slice(i,f)),linha=entrada.prompt.indexOf('\n');
 return {dados,entrada:{...entrada,prompt:entrada.prompt.slice(0,linha+1)+instrucao+'\nDados: '+JSON.stringify(dados),schema}};
}
function conferir(dados,r){
 const atuais=JSON.stringify(dados.campos),fontes=JSON.stringify([...(dados.fontes||[]),...(dados.fontesDeContexto||[])]),falhas=[];
 if(!r.acertos.some(x=>x.trim())&&!r.erros.length&&!r.perguntasEssenciais.some(x=>x.trim()))falhas.push('Parecer sem avaliação da entrega');
 for(const k of ['acertos','sugestoes','limitacoes','perguntasEssenciais'])if(r[k].some(x=>!x.trim()))falhas.push('Item vazio em '+k);
 for(const [i,e] of r.erros.entries()){
  if(!e.justificativa.trim()||!e.orientacao.trim())falhas.push('Erro '+i+' sem justificativa ou orientação');
  if(e.tipo==='omissão'?!!e.trechoAtual:(!e.trechoAtual.trim()||!atuais.includes(JSON.stringify(e.trechoAtual).slice(1,-1))))falhas.push('Trecho atual inválido no erro '+i);
  const origem=e.origem==='briefing'?dados.briefing:e.origem==='critério'?[dados.criterio,dados.verificar].join('\n'):fontes;
  const citacao=e.origem==='fonte'?JSON.stringify(e.trechoOrigem).slice(1,-1):e.trechoOrigem;
  if(!e.trechoOrigem.trim()||!origem?.includes(citacao))falhas.push('Origem não localizada no erro '+i);
 }
 return {decisao:falhas.length?'conferir parecer':r.perguntasEssenciais.length?'perguntar':r.erros.length?'pedir ajuste':'seguir para revisão humana',falhas,parecer:r,limite:'Citações literais validam localização, não a interpretação semântica. Encaminhamento não é aprovação.'};
}
function resumir(r){
 const secoes=[['Acertos',r.acertos],['Ajustes necessários',r.erros.map(e=>[e.trechoAtual?'Trecho: '+e.trechoAtual:'Omissão',e.justificativa,e.orientacao].join(' · '))],['Sugestões opcionais',r.sugestoes],['Limites da conferência',r.limitacoes],['Informação essencial',r.perguntasEssenciais]];
 return secoes.filter(([,itens])=>itens.length).map(([titulo,itens])=>titulo+':\n'+itens.join('\n')).join('\n\n');
}
function revisarNoWorker(prompt,esquema,dados,inferir,registrar=()=>{}){
 const props=Object.fromEntries(Object.entries(esquema.properties).filter(([k])=>!['decisao','parecer'].includes(k)));
 const forma=objeto({...props,analise:schema});
 const pedido=prompt+'\n'+instrucao+'\nRegistre a análise estruturada em analise. Preserve os campos de identificação da ficha, edição ou email solicitados, quando existirem.';
 let resposta=inferir(pedido,forma),validacao=conferir(dados,resposta.analise);
 const tentativas=[{resposta:structuredClone(resposta),validacao:structuredClone(validacao)}];
 registrar({tentativa:1,...tentativas[0]});
 if(validacao.falhas.length){
  resposta=inferir(pedido+'\nA análise anterior ficou incompleta ou teve citações inválidas. Reavalie a entrega e use passagens literais dos insumos: '+JSON.stringify(validacao.falhas),forma);
  validacao=conferir(dados,resposta.analise);
  tentativas.push({resposta:structuredClone(resposta),validacao:structuredClone(validacao)});
  registrar({tentativa:2,...tentativas[1]});
 }
 if(validacao.falhas.length){const erro=Error('Parecer gerencial inconclusivo: '+validacao.falhas.join('; '));erro.tentativasGerenciais=tentativas;throw erro}
 return {...resposta,decisao:validacao.decisao==='seguir para revisão humana'?validacao.decisao:'pedir ajuste',parecer:resumir(resposta.analise),estadoFundamentado:validacao.decisao,tentativasGerenciais:tentativas};
}
module.exports={schema,instrucao,preparar,conferir,resumir,revisarNoWorker};
