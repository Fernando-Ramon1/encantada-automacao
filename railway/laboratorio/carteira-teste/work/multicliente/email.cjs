function pedeEmail(pedido){
 const texto=String(pedido||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const canal='e-?mail(?:s)?\\b';
 const objeto='(?:(?:o texto |uma copy |a copy )?(?:de |do |para |em )?(?:um |uma |o |a )?)';
 const acao='(?:escreva|escrever|redija|redigir|crie|criar|faca|faz|elabore|monte|produza|prepare|preparar|preciso de|quero|adaptar|adapte|transformar|transforme)';
 const pedidoDireto=new RegExp('^(?:um |uma |copy (?:de |para )?)?'+canal+'|\\b'+acao+'\\s+'+objeto+canal+'|\\b(?:criacao|redacao|preparacao)(?: e (?:a )?[a-z]+)? (?:de|do) (?:um )?'+canal,'u');
 return texto.split(/[.!?;\n]+/u).some(t=>pedidoDireto.test(t.trim())&&!/\b(?:nao|sem)\s+(?:quero\s+)?(?:quero|preciso|faca|faz|elabore|monte|produza|escrev\w*|redig\w*|redij\w*|cri\w*|prepar\w*)\s+.{0,35}e-?mail/u.test(t));
}
function continuaEmail(pedido,anterior){
 if(pedeEmail(pedido))return true;
 return anterior?.formato==='email'&&!/\b(?:transforme|adapte|converta|transformar|adaptar)\b[^.!?\n]{0,60}\b(?:em|para) (?:um[a]? )?(?:legenda|stories|post|carrossel|roteiro|reel)\b/iu.test(pedido);
}
const orientacao='Formato de entrega: e-mail. Em titulo escreva o assunto. Em abertura escreva o texto de prévia da caixa de entrada. Em corpo escreva a mensagem ao destinatário. Em final escreva o encerramento ou a chamada à ação quando couber. Devolva cada campo sem seu rótulo. Os quatro campos vão para o destinatário. A equipe recebe as orientações operacionais em separado.';
function camposAusentes(v){
 return [['titulo','assunto'],['abertura','prévia da caixa de entrada'],['corpo','mensagem ao destinatário']]
  .filter(([k])=>!String(v[k]||'').trim()).map(([,nome])=>'Falta '+nome+' no e-mail.');
}
function separar(pedido){
 const partes=String(pedido||'').trim().split(/(?<=[.!?;])\s+|[\r\n]+/u).filter(Boolean);
 const operacao=[],mensagem=[];
 for(const parte of partes){
  const interna=/^\s*(?:a equipe (?:deve|precisa|vai)\b.*\b(?:lista|base de contatos|disparo|segmentação|fluxo de envio)\b|(?:é |este é )?um (?:teste|ensaio) interno\b|(?:contatos|destinatários)\b.*\b(?:excluídos|excluídas|removidos|removidas) do (?:fluxo|disparo)|(?:configurar|configure|excluir|exclua|remover|remova)\b.*\b(?:lista|contatos|disparo|segmentação|fluxo)\b)/iu.test(parte);
  (interna?operacao:mensagem).push(parte.trim());
 }
 return {mensagem:mensagem.join(' '),operacao};
}
function conferir(v){
 const falhas=camposAusentes(v);
 const publico=[v.titulo,v.abertura,v.corpo,v.final].filter(Boolean).join('\n');
 if(/^\s*(?:pend[eê]ncias?|nota (?:para a equipe|interna))\s*:/imu.test(publico))falhas.push('Uma nota interna foi inserida no texto do e-mail.');
 if(/\[\s*(?:CTA|texto do botão|inserir (?:link|botão))\b/iu.test(publico))falhas.push('O texto ao destinatário contém uma instrução de montagem. Escreva a chamada em linguagem direta e deixe o destino do botão na conferência da equipe.');
 const normal=t=>String(t||'').toLowerCase().replace(/\bfinal (?:da|de) semana\b/gu,'fim da semana');
 const briefingPublico=normal(separar(v.request).mensagem);
 for(const frase of publico.split(/(?<=[.!?])\s+|\n+/u)){
  const condicoes=[
   ['gratuidade',/\b(?:gratuit[oa]s?|sem (?:custo|cobrança))\b/iu],
   ['flexibilidade de horário',/\b(?:horários? (?:são |é )?(?:flexível|flexíveis)|conforme sua disponibilidade)\b/iu],
   ['garantia de vaga',/\b(?:garantir que sua vaga|vaga (?:está |será )?garantida)\b/iu]
  ];
  for(const [nome,expressao] of condicoes){
   if(!expressao.test(frase))continue;
   const sustentada=(v.conferencia||[]).some(c=>c.status==='sustentada'&&c.claim===frase.trim()&&expressao.test(c.quote||''));
   if(!sustentada&&!briefingPublico.includes(normal(frase.trim())))falhas.push('Conferir '+nome+' antes de oferecer essa condição ao leitor: '+frase.trim());
  }
  const prazo=normal(frase).match(/\baté\s+(?:(?:o )?fim da semana|amanhã|hoje|(?:a próxima |a |o dia |dia )?(?:segunda|terça|quarta|quinta|sexta)(?:-feira)?|(?:(?:o )?(?:próximo )?dia )?\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?| de (?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?: de \d{4})?))(?![\p{L}\d/])/iu)?.[0];
  if(prazo&&!briefingPublico.includes(prazo)&&!(v.conferencia||[]).some(c=>c.status==='sustentada'&&c.claim===frase.trim()&&normal(c.quote).includes(prazo))){
   falhas.push('O prazo oferecido ao destinatário precisa de uma fonte: '+frase.trim());
  }
 }
 if(/(?:^|[.!?\n]\s*)\s*(?:regra de (?:envio|segmentação)|configuração (?:do fluxo|de disparo)|segmentação (?:do público|da base))\s*:/imu.test(publico)||
    /\b(?:exclua|excluir|suprima|suprimir|remova|remover)\s+(?:da (?:lista|base|segmentação)|do (?:fluxo|disparo)|(?:os |todos os )?(?:contatos|destinatários) (?:que|com))\b/iu.test(publico)||
    /\bnão inclu(?:a|am|ir)\b[^.!?]{0,45}\bna (?:lista|base)\b/iu.test(publico)){
  falhas.push('A mensagem ao destinatário contém instruções de segmentação ou disparo. Leve a orientação para a equipe.');
 }
 if(separar(v.request).operacao.some(t=>/ensaio interno|teste interno/iu.test(t))&&/\b(?:ensaio|teste) interno\b/iu.test(publico))falhas.push('A informação sobre o ensaio interno apareceu na mensagem ao destinatário.');
 const frases=[v.corpo,v.final].filter(Boolean).join('\n').split(/(?<=[.!?])\s+|\n+/u);
 const pedidosDeUmaPergunta=frases.filter(s=>/\b(?:responda[m]?|responder|enviem?|enviar|compartilhe[m]?|compartilhar|conte[m]?)\b/iu.test(s)&&/\b(?:pergunta|dúvida|questão)\b/iu.test(s));
 const assunto=s=>s.toLowerCase().match(/\b(?:sobre|em relação (?:a|ao|à)|quanto (?:a|ao|à))\s+([^.!?;]+)/u)?.[1]?.trim();
 const repetidos=pedidosDeUmaPergunta.filter((a,i)=>pedidosDeUmaPergunta.slice(0,i).some(b=>{
  const temaA=assunto(a),temaB=assunto(b);
  return temaA&&temaB?temaA===temaB:[a,b].every(t=>/\b(?:principal|mais (?:relevante|importante))\b/iu.test(t));
 }));
 // Um lembrete genérico pode retomar a pergunta sem repetir seu assunto.
 const perguntaNoCorpo=pedidosDeUmaPergunta.some(t=>String(v.corpo||'').includes(t));
 const lembrete=String(v.final||'').trim();
 const retomada=/^(?:fique[m]? à vontade para |(?:por favor,? )?)(?:enviar|mandar|envie[m]?|mande[m]?) (?:a |sua |a sua )resposta(?:[.!?]|$|\s+[—–-]\s+)/iu;
 if(perguntaNoCorpo&&retomada.test(lembrete))repetidos.push(lembrete);
 if(repetidos.length&&!/\b(?:repita|reitere|reforce)\b.{0,35}\b(?:convite|pedido|cta)\b/iu.test(v.request||'')){
  falhas.push('Revise o convite repetido para responder à mesma pergunta: '+repetidos.join(' / '));
 }
 return falhas;
}
function atoEditorial(trecho){
 if(/^prezad(?:[oa](?:\([oa]\))?)s?\s+[\p{L}-]+(?:\([oa]\))?,$/iu.test(String(trecho).trim()))return true;
 return /^(?:olá|oi|bom dia|boa tarde|boa noite|atenciosamente|um abraço|obrigad[oa]s?(?: pel[ao] (?:atenção|retorno|resposta))?|agradecemos (?:a atenção|o retorno|sua resposta)|(?:por favor,? )?(?:responda[m]?|compartilhe[m]?|envie[m]?) (?:a |sua |a sua |uma )?(?:principal )?(?:pergunta|dúvida|questão)(?: por (?:aqui|e-mail))?)[.!?,]?$/iu.test(String(trecho).trim());
}
function retirarPrazoAvulso(v){
 if(/\b(?:prazo|data limite|último dia|até quando)\b/iu.test(separar(v.request).mensagem))return [];
 const problemas=new Set(conferir(v).filter(f=>f.startsWith('O prazo oferecido')).map(f=>f.slice(f.indexOf(': ')+2)));
 const retirados=[];
 for(const k of ['corpo','final']){
  const trechos=String(v[k]||'').split(/(?<=[.!?])\s+|\n+/u);
  const excluir=s=>problemas.has(s)&&/^(?:o prazo\b|a data limite\b|o último dia\b)/iu.test(s);
  const restantes=trechos.filter(s=>!excluir(s));
  if(restantes.length===trechos.length||(k==='corpo'&&!restantes.some(s=>s.trim())))continue;
  retirados.push(...trechos.filter(excluir).map(trecho=>({campo:k,trecho})));
  v[k]=String(v[k]).split('\n').map(linha=>linha.split(/(?<=[.!?])\s+/u).filter(s=>!excluir(s.trim())).join(' ')).join('\n').trim();
 }
 return retirados;
}
function retirarPromessaIntrodutoria(v){
 const prefixo='Conferir garantia de vaga antes de oferecer essa condição ao leitor: ';
 const falhas=conferir(v).filter(f=>f.startsWith(prefixo)).map(f=>f.slice(prefixo.length));
 const alteracoes=[];
 for(const campo of ['corpo','final']){
  if(!v[campo])continue;
  v[campo]=v[campo].replace(/[^.!?\n]+[.!?]?/gu,original=>{
   const frase=original.trim();
   if(!falhas.includes(frase))return original;
   const partes=/^Para garantir que (?:a )?sua vaga seja (?:mantida|reservada),\s*(basta\s+[^,;!?]+[.]?)$/iu.exec(frase);
   if(!partes)return original;
   const revisada=partes[1][0].toLocaleUpperCase('pt-BR')+partes[1].slice(1);
   alteracoes.push({campo,antes:frase,depois:revisada});
   return original.replace(frase,revisada);
  });
 }
 return alteracoes;
}
function localizarCitacao(item,trecho){
 const normal=t=>String(t||'').normalize('NFC').trim().replace(/\s+/gu,' ');
 const citacao=normal(trecho);
 return Boolean(citacao&&[item.titulo,item.abertura,item.corpo,item.final].some(t=>normal(t).includes(citacao)));
}
module.exports={pedeEmail,continuaEmail,orientacao,conferir,separar,atoEditorial,retirarPrazoAvulso,retirarPromessaIntrodutoria,localizarCitacao};
