const normalizar=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function confirmouOpiniao(texto){
 texto=texto.replace(/\bnao (?:inclua|revele|mostre) (?:o gabarito|a resposta (?:certa|correta))\b/gu,'sem gabarito');
 if(/\b(?:nao (?:e|era) sem gabarito|com gabarito|(?:inclua|revele|mostre|quero) (?:o gabarito|a resposta (?:certa|correta)))\b/u.test(texto))return false;
 const partes=texto.match(/[^.!?\n]+[.!?]?/g)||[];
 return partes.some(s=>!s.endsWith('?')&&
  /\b(?:sem gabarito|(?:quero|use|usar|apenas|prefiro|sao) (?:as )?enquetes de opiniao|somente (?:as )?perguntas reflexivas|nao (?:tem|ha) (?:resposta certa|gabarito))\b/u.test(s)&&
  !/\b(?:talvez|nao quero|nao sei|nao (?:e|era|faca|use|deixe)|caso|se for|acho que)\b/u.test(s));
}
function perguntar(pedido,docs){
 const partes=normalizar(pedido).split('complemento do pedido:');
 const atual=partes.at(-1);
 const escolheuOpiniao=confirmouOpiniao(atual);
 const chaves=(partes.length>1?partes.slice(1):partes).map(s=>s.match(/\bgabarito(?: validado| confirmado)?\s*:\s*([\s\S]+)/u)?.[1]);
 if(escolheuOpiniao&&!chaves.at(-1))return;
 const ids=require('./tarefas-citadas.cjs').tarefasCitadas(pedido);
 for(const doc of docs){
  if(doc.kind!=='briefing anexado à tarefa'||!ids.has(String(doc.task)))continue;
  const linhas=normalizar(doc.excerpt).split(/(?<=[.!?])\s+|\n+/);
  const reflexiva=linhas.some(l=>/nao (?:ha|existem|possuem|tem) respostas? (?:certas?|corretas?) (?:ou|e) erradas?/.test(l));
  const pedeResposta=linhas.some(l=>/\b(?:apresentar|mostrar|exibir|revelar|incluir|trazer)\b.{0,180}\bresposta correta\b/.test(l)&&!/\b(?:nao|sem)\b/.test(l));
  if(!reflexiva||!pedeResposta)continue;
  if(chaves.some(Boolean)&&!escolheuOpiniao){
   const perguntas=enquetesDoAnexo('Perguntas e alternativas da tarefa '+doc.task,[doc]);
   const respostas=new Map(),conflitos=new Set();
   for(const gabarito of chaves.filter(Boolean)){
    const nestaResposta=new Set();
    for(const m of gabarito.matchAll(/(?:^|[,;\n]\s*|\be\s+)(?:questao\s*)?(\d+)\s*[-.:)=]?\s*([a-h])\b(?=\s*(?:[,;.\n]|\be\b|$))/gu)){
    const numero=Number(m[1]),letra=m[2];
    if(!nestaResposta.has(numero))conflitos.delete(numero);
    else if(respostas.get(numero)!==letra)conflitos.add(numero);
    nestaResposta.add(numero);
    respostas.set(numero,letra);
    }
   }
   const faltam=perguntas.flatMap((e,i)=>{
    const letra=respostas.get(i+1);
    return !letra||letra.charCodeAt(0)-97>=e.alternativas.length||conflitos.has(i+1)?[i+1]:[];
   });
   if(perguntas.length&&!faltam.length&&respostas.size===perguntas.length)continue;
   if(faltam.length)return {fonte:doc,texto:'Para montar o quiz na ordem das perguntas do anexo, qual é a alternativa validada para '+faltam.join(', ')+'? Envie o complemento no formato “Gabarito: número e letra”. As demais respostas já informadas serão consideradas.'};
  }
  return {fonte:doc,texto:'No briefing da tarefa '+doc.task+', as perguntas são de opinião. Em outro trecho, ele pede revelar a resposta correta no Story seguinte. Qual orientação vale para esta peça? Se a ideia for um quiz, quais são as respostas validadas?'};
 }
}
function enquetesDoAnexo(pedido,docs){
 const texto=normalizar(pedido);
 if(!/perguntas e (?:as )?(?:alternativas|opcoes)/.test(texto)||/\b(?:selecione|escolha|apenas (?:uma|duas|tres)|amostra|somente as do dia)\b/.test(texto))return [];
 const enquetes=[];
 const tarefas=require('./tarefas-citadas.cjs').tarefasCitadas(texto);
 for(const [indice,d] of docs.entries()){
  if(d.kind!=='briefing anexado à tarefa'||!tarefas.has(String(d.task)))continue;
  const blocos=d.excerpt.split(/\r?\n\s*\r?\n/u);
  let dia='';
  for(const bloco of blocos){
   const linhas=bloco.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
   const cabecalho=linhas.find(l=>/^perguntas\b/iu.test(l)&&/\bdia\s+\d{1,2}\/\d{1,2}/iu.test(l));
   if(cabecalho)dia=cabecalho.match(/\bdia\s+(\d{1,2}\/\d{1,2})/iu)[1];
   const marcador=/^(?:[A-H]\)|\d+[.)])\s+(.+)$/u;
   const fim=linhas.findIndex(l=>l.endsWith('?'));
   if(fim<0)continue;
   const alternativas=[];
   for(const linha of linhas.slice(fim+1)){
    const m=marcador.exec(linha);
    if(!m)break;
    alternativas.push(m[1]);
   }
   if(alternativas.length<2)continue;
   const antes=linhas.slice(0,fim+1);
   const inicio=antes.slice(0,-1).findLastIndex(l=>/^\d+[.)]\s|:$/.test(l));
   const pergunta=antes.slice(inicio+1).join(' ').replace(/^\d+[.)]\s+/,'');
   if(pergunta)enquetes.push({pergunta,alternativas,...(dia?{dia}:{}),fonte:d.key||'D'+(indice+1)});
  }
 }
 return enquetes;
}
function montarEnquetesPreservadas(pedido,enquetes){
 const orientacao=normalizar(pedido).split('complemento do pedido:').at(-1);
 const manter=/(?:^|[.!;,]\s*)\s*(?:pode\s+)?(?:preserve|mantenha|mantenham|mantenham-se|mantem|manter|preservar)\s+(?:as\s+)?perguntas e (?:as\s+)?(?:alternativas|opcoes)\b/u.test(orientacao);
 if(!enquetes.length||!confirmouOpiniao(orientacao)||!manter)return null;
 if(/\b(?:abertura|introducao|convite|encerramento|legenda|adapte|reescreva|acrescente|adicione|inverta|remova|reordene|traduza|sticker extra|tela extra)\b/u.test(normalizar(pedido)))return null;
 const individual=/\b(?:data|dia)\b[^.!?]{0,55}\b(?:cada (?:uma das )?(?:tela|pergunta)|todos os stories|todas as telas)\b/u.test(orientacao);
 return enquetes.map((e,i)=>[e.dia&&(individual||e.dia!==enquetes[i-1]?.dia)?'Dia '+e.dia:null,e.pergunta,...e.alternativas.map((a,i)=>String.fromCharCode(65+i)+') '+a)].filter(Boolean).join('\n'));
}
function conferirPreservacao(enquetes,telas){
 const literal=t=>t.normalize('NFC').replace(/[\u200e\u200f]/gu,'').replace(/\s+/gu,' ').trim();
 const falhas=[];
 if(telas.length!==enquetes.length)falhas.push('A sequência reservada deve conter exatamente '+enquetes.length+' telas de enquete.');
 let ultima=-1,dia='';
 for(const e of enquetes){
  const indice=telas.findIndex((t,i)=>i>ultima&&literal(t).includes(literal(e.pergunta)));
  if(indice<0){falhas.push('Pergunta ausente ou fora da ordem original: '+e.pergunta);continue}
  for(const tela of telas.slice(ultima+1,indice+1)){
   const data=tela.match(/(?:^|\n)\s*(?:dia\s+)?(\d{1,2}\/\d{1,2})(?=\s|$|[:·–-])/iu);
   if(data)dia=data[1];
  }
  if(e.dia&&dia!==e.dia)falhas.push('Identifique a sequência de '+e.dia+' antes da pergunta: '+e.pergunta);
  const originais=telas[indice].split(/\r?\n/u).map(literal).filter(Boolean);
  const linhas=originais.map(l=>literal(l.replace(/^(?:[A-H]|\d+)[.)]\s*/u,'')));
  const pergunta=linhas.indexOf(literal(e.pergunta));
  if(pergunta<0||linhas.slice(0,pergunta).some(l=>! /^(?:dia\s+)?\d{1,2}\/\d{1,2}$/iu.test(l)))falhas.push('Preserve a pergunta completa, sem comentários nem respostas antecipadas: '+e.pergunta);
  if(pergunta>=0&&linhas.length-pergunta-1!==e.alternativas.length)falhas.push('A tela da pergunta “'+e.pergunta+'” deve conter exatamente '+e.alternativas.length+' alternativas e nenhum gabarito.');
  let posicao=-1;
  for(const [n,a] of e.alternativas.entries()){
   const i=linhas.findIndex((l,j)=>j>posicao&&l===literal(a));
   if(i<0)falhas.push('Preserve o texto e a ordem da alternativa na pergunta “'+e.pergunta+'”: '+a);
   else{
    posicao=i;
    const rotulo=/^([A-H]|\d+)[.)]\s*/u.exec(originais[i])?.[1];
    if(rotulo&&rotulo!==String(n+1)&&rotulo!==String.fromCharCode(65+n))falhas.push('Confira a identificação da alternativa '+(n+1)+' na pergunta “'+e.pergunta+'”.');
   }
  }
  ultima=indice;
 }
 return falhas;
}
function conferirEnquetes(enquetes,telas){
 const limpo=t=>normalizar(t).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const conteudo=telas.map(t=>' '+limpo(t)+' ');
 const falhas=[];
 for(const e of enquetes){
  const tela=conteudo.find(t=>t.includes(' '+limpo(e.pergunta)+' '));
  if(!tela){falhas.push('Preservar a pergunta do briefing em uma tela: '+e.pergunta);continue}
  const faltantes=e.alternativas.filter(a=>!tela.includes(' '+limpo(a)+' '));
  if(faltantes.length)falhas.push('Preservar as opções da pergunta “'+e.pergunta+'”: '+faltantes.join(' / '));
 }
 return falhas;
}
function conflitoNoParecer(pedido,parecer,campos){
 if(!campos.transcricoesConferidas?.length||!confirmouOpiniao(normalizar(pedido).split('complemento do pedido:').at(-1)))return;
 const sequencias=Object.entries(campos.telasPorData||{});
 const datasComoCliente=/\b(?:ha|existe) repeticao d[oe] (?:mesmo )?cliente\s*\((\d{1,2}\/\d{1,2}) e (\d{1,2}\/\d{1,2})\)/u.exec(normalizar(parecer));
 if(datasComoCliente&&!/\bnao\s+$/u.test(normalizar(parecer).slice(0,datasComoCliente.index))&&
  datasComoCliente.slice(1).every(dia=>sequencias.some(([d])=>d===dia))){
  return 'O parecer identificou os dois cabeçalhos de data como cliente repetido. As datas constam no anexo e na entrega, com '+sequencias.map(([dia,n])=>n+' telas em '+dia).join(' e ')+'. Confira as perguntas de cada sequência e a quantidade de alternativas registrada por tela.';
 }
 const transcritas=campos.perguntasPorTela||[];
 const contagens=/\btelas? (\d+)(?:\s*(?:a|ate|[-–])\s*(\d+))? (?:tem|contem|apresenta[m]?) (\d+) (?:alternativas|opcoes)\b/gu;
 const textoDoParecer=normalizar(parecer);
 for(const m of textoDoParecer.matchAll(contagens)){
  const inicioDaOracao=textoDoParecer.slice(0,m.index).split(/[.!?;:\n]/u).at(-1);
  const pergunta=/^[^.!?;\n]*\?/u.test(textoDoParecer.slice(m.index));
  if(pergunta||/\b(?:se|talvez|hipotese|incorreto|errado|falso|engano)\b/u.test(inicioDaOracao))continue;
  const primeira=Number(m[1]),ultima=Number(m[2]||m[1]);
  const diferentes=transcritas.filter(p=>p.tela>=primeira&&p.tela<=ultima&&p.quantidadeDeAlternativas!==Number(m[3]));
  if(diferentes.length)return 'O parecer atribui uma quantidade de alternativas incompatível com a transcrição conferida ('+diferentes.map(p=>'tela '+p.tela+': '+p.quantidadeDeAlternativas).join('; ')+'). Consulte cada tela antes de descrever o intervalo.';
 }
 const local=/\ba mesma pergunta\b[^.!?]{0,120}\btela (\d+) do dia (\d{1,2}\/\d{1,2})\b/u.exec(normalizar(parecer));
 if(local&&/\brepeticao\b/u.test(normalizar(parecer))){
  const origem=transcritas.find(p=>p.tela===Number(local[1])&&p.dia===local[2]);
  if(origem&&transcritas.filter(p=>normalizar(p.pergunta)===normalizar(origem.pergunta)).length===1){
   return 'A pergunta da tela '+origem.tela+' de '+origem.dia+' aparece uma única vez na entrega conferida: '+origem.pergunta+' Para apontar repetição de ideia, cite as duas telas e explique o que perguntam em comum. Confira também se a equipe solicitou preservar o texto do anexo. Identifique no pedido a exigência de qualquer conteúdo adicional antes de devolver a peça por esse motivo.';
  }
 }
 if(sequencias.length&&/\b(?:ha |existe )?repeticao do mesmo cliente\s*\([^)]*\d{1,2}\/\d{1,2}[^)]*\) em todas as telas\b/u.test(normalizar(parecer))){
  return 'O parecer contou datas como clientes. A conferência das perguntas e alternativas no anexo encontrou '+sequencias.map(([dia,n])=>dia+' ('+n+' telas)').join(', ')+'. Reavalie o pedido à luz da distribuição documentada e indique qualquer divergência real, inclusive em outros aspectos da entrega.';
 }
 for(const frase of normalizar(parecer).split(/[.!?;\n]/u)){
  if(/\b(?:nao|evite|corrigir|substituir|transformar|parece|parecer|indevidamente|ao inves|em vez)\b/u.test(frase))continue;
  if(/\b(?:adequad[oa]s? (?:ao contexto de |para )|no contexto de |funcionam? como |trata-se de |(?:a sequencia|o material|a entrega) e )(?:(?:um|uma) )?quiz\b/u.test(frase)){
   return 'O pedido confirmou enquetes de opinião sem gabarito. O parecer as descreve como quiz. Confira as telas efetivamente entregues e indique a passagem exata se houver um gabarito.';
  }
 }
}
module.exports={perguntar,enquetesDoAnexo,conferirEnquetes,montarEnquetesPreservadas,conferirPreservacao,conflitoNoParecer};
