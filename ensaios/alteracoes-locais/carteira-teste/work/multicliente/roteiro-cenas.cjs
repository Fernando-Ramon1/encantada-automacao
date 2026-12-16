const {escrever:ask,object,string,array}=require('../consulta-editorial.cjs');
function usaCenas(pedido){
 return !/\bsem (?:locução|narração|falas?|diálogo)|\b(?:s[oó]|somente|apenas) (?:a |as |o )?(?:locução|narração|falas?|texto da locução|texto falado)\b/iu.test(pedido);
}
function fatosDoCaso(pedido,fontes,inferir=ask){
 const disponiveis=fontes.filter(f=>!['cadastro de tarefa','métrica','instrução da equipe'].includes(f.tipo));
 if(!disponiveis.length)return [];
 const passagens=disponiveis.flatMap(f=>require('./afirmacoes.cjs').units(f.trecho).flatMap(t=>t.split(/\s+(?=-\s*\d+\s*-|[-•]\s+\p{Lu})/u)).map((trecho,i)=>({chave:f.id+'.'+(i+1),id:f.id,titulo:f.titulo,trecho})));
 if(!passagens.length)return [];
 const opcao={type:'string',enum:passagens.map(p=>p.chave)};
 const dados=inferir('Identifique as passagens que descrevem o que foi registrado sobre o caso específico do pedido. Confira a identidade pelo título e pelo texto. Selecione seus identificadores. Exclua sugestões editoriais, generalidades, promessas e exemplos de outros projetos. Se não houver prova do caso, devolva lista vazia. '+JSON.stringify({pedido,passagens}),object({fatos:array(opcao)}));
 const selecionadas=new Set(dados.fatos);
 return passagens.filter(p=>selecionadas.has(p.chave)).map(({id,titulo,trecho})=>({id,titulo,trecho}));
}
function entrevistaAberta(pedido){
 if(!/\b(?:entrevista(?:r|s)?|entrevistad[oa]s?|depoimentos?)\b/iu.test(pedido))return false;
 if(/\b(?:deixe|deixar|reserve) as respostas (?:para|pra) (?:a |o |as |os )?(?:entrevistad[oa]s?|el[ae]s?)\b|\b(?:sem (?:escrever|antecipar|inventar|sugerir)|não (?:escreva|antecipe|invente|sugira)) (?:as )?respostas\b/iu.test(pedido))return true;
 // Recuperar uma conversa já gravada exige conservar o que foi dito.
 if(/\b(?:transcriç(?:ão|ões)|(?:entrevista|conversa) (?:já )?gravada|perguntas e respostas|respostas (?:reais|gravadas|da entrevista))\b/iu.test(pedido))return false;
 return /\bperguntas? (?:para|pra|da) (?:a |uma |essa |esta |nossa )?(?:entrevista(?:r)?|depoimento)\b|\b(?:entrevista|depoimento) com perguntas\b/iu.test(pedido);
}
function problemasDaEntrevista(pedido,cenas){
 if(!entrevistaAberta(pedido))return [];
 return cenas.flatMap((c,i)=>{
  const fala=String(c?.pergunta??c?.fala??'').trim(),acao=String(c?.acao||'');
  const resposta=/(?:^|[\n?]\s*)(?:resposta|entrevistad[oa]|depoente)\s*:/iu;
  const relato=/\b(?:eu (?:vi|fundei|vivi|decidi|enfrentei|comecei)|nós (?:vimos|quisemos|queríamos|vivemos|fundamos)|(?:fundamos|tínhamos|começamos|decidimos))\b/iu;
  const antesDaPergunta=fala.split(/(?<=[.!])\s+/u).slice(0,-1).join(' ');
  const problemas=[];
  if(!fala.endsWith('?')||resposta.test(fala)||relato.test(antesDaPergunta))problemas.push({campo:'fala'+(i+1),problema:'resposta antecipada em entrevista',texto:fala,pergunta:'Cena '+(i+1)+' · A equipe pediu as perguntas da entrevista. Confira a fala atribuída à pessoa e deixe que ela responda. · '+fala});
  const depoimentoNaAcao=[...acao.matchAll(/[“"‘']([^”"’']+)[”"’']/gu)].some(m=>{
   const antes=acao.slice(0,m.index).split(/[.!?\n]/u).at(-1);
   const atribuida=/\b(?:refletindo|recordando|relembrando|lembrando|afirma|declara|relata|diz|pensa|comenta|confessa)\b/iu.test(antes);
   const pessoal=/\b(?:eu|nós|vi|vimos|fundamos|tínhamos|queríamos|me perguntei)\b/iu.test(m[1]);
   return atribuida&&pessoal;
  });
  if(resposta.test(acao)||depoimentoNaAcao)problemas.push({campo:'acao'+(i+1),problema:'resposta antecipada na orientação de gravação',texto:acao,pergunta:'Cena '+(i+1)+' · A orientação de gravação contém uma resposta da pessoa entrevistada. · '+acao});
  return problemas;
 });
}
function criterioDeEntrevista(pedido){
 if(entrevistaAberta(pedido))return 'As falas são perguntas para uma entrevista ainda por gravar. Confira se cada pergunta permite à pessoa contar sua experiência e se cada cena desenvolve uma questão distinta. Examine as premissas à luz do briefing. Identifique relatos atribuídos, motivos presumidos e gestos encenados. O entrevistador pode orientar a conversa e o operador pode escolher enquadramento, som e luz.';
}
function trechoDaEntrevistaPedida(pedido,texto){
 if(!texto||!entrevistaAberta(pedido)||/\b(?:compare|ambos|as duas entrevistas|os dois vídeos|todos os vídeos)\b/iu.test(pedido))return texto;
 const normal=s=>s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const pessoa=normal(pedido).match(/\b(?:ouvir|entrevistar) (?:a |o )?([\p{L}]+)/u)?.[1];
 if(!pessoa)return texto;
 const linhas=texto.split(/\r?\n/u),itens=[];
 for(const [i,linha] of linhas.entries())if(/^\s*(?:[-•]\s*)?(?:v[ií]deo|reel|episódio)\s+\d+\s*[:·-]/iu.test(linha))itens.push(i);
 if(itens.length<2)return texto;
 const briefing=' '+normal(pedido)+' ';
 const encontrados=itens.filter(i=>{
  const palavras=normal(linhas[i]).split(' ');
  return palavras.includes(pessoa)&&palavras.some((_,k)=>k+5<=palavras.length&&briefing.includes(' '+palavras.slice(k,k+5).join(' ')+' '));
 });
 if(encontrados.length!==1)return texto;
 const inicio=encontrados[0],fim=itens[itens.indexOf(inicio)+1]??linhas.length;
 return linhas.filter((linha,i)=>i<itens[0]||(i>=inicio&&i<fim)||(!itens.includes(i)&&/\b(?:todos os v[ií]deos|os v[ií]deos[^.!?]{0,60}\bsempre)\b/iu.test(linha))).join('\n');
}
function fonteDoTemaDaEntrevista(titulo,refs){
 const normal=s=>String(s||'').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
 const tema=normal(titulo);
 if(!/^(?:a (?:ideia|história|origem)|o início) de\s/iu.test(tema)||tema.split(' ').length<5||/[?!:;]/u.test(tema))return;
 for(const f of refs){
  if(!f.text||!f.id||['cadastro de tarefa','instrução da equipe','métrica'].includes(f.type))continue;
  for(const linha of f.text.split(/\r?\n/u)){
   if(/\b(?:cancelad[oa]s?|descartad[oa]s?|não haverá|não será|sem (?:entrevista|depoimento))(?!\p{L})/iu.test(linha))continue;
   const assunto=normal(linha).match(/\b(?:depoimento|entrevista)\b[^.!?]{0,140}?\bsobre (?:como (?:foi|surgiu) )?([^.!?]+)[.!?]?$/u)?.[1];
   if(assunto===tema)return {id:f.id,quote:linha.trim()};
  }
 }
}
function conferirDirecaoDaEntrevista(pedido,cenas,fontes){
 if(!entrevistaAberta(pedido)||!cenas.length)return [];
 const problemas=[];
 if(/\b(?:gravação|vídeo|formato|enquadramento)\s+vertical\b|\b9\s*:\s*16\b/iu.test(pedido)&&
    !cenas.some(c=>/\b(?:vertical|retrato)\b|\b9\s*:\s*16\b/iu.test(c.acao))){
  problemas.push({cena:'1',campo:'acao',trecho:cenas[0].acao,motivo:'O pedido especifica gravação vertical. Falta informar a orientação de câmera.'});
 }
 for(const [i,c] of cenas.entries()){
  const premissa=/\b(?:como|quando|onde|por que) (?:você|a senhora|o senhor) ((?:percebeu|identificou|reconheceu|sentiu) (?:a necessidade|a falta|a urgência) de\s+[^?.!]+)/iu.exec(c.pergunta)
   ||/\bcomo (?:você|a senhora|o senhor) se lembra do momento em que ((?:viu|ouviu|encontrou|descobriu)\s+[^?.!]+)/iu.exec(c.pergunta);
  if(!premissa)continue;
  const normal=s=>String(s||'').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
  const entrevistado=normal(pedido).match(/\b(?:ouvir|entrevistar) (?:a |o )?([\p{L}]+)/u)?.[1];
  // Uma pergunta reproduzida pela fonte também pode carregar uma premissa sem comprovação.
  const declaracao=entrevistado&&entrevistado+' '+normal(premissa[1]);
  if(declaracao&&fontes.some(f=>f.id&&!['cadastro de tarefa','instrução da equipe','métrica'].includes(f.tipo??f.type)&&
   normal(f.trecho??f.text).match(/[^.!?]+(?:[.!?]|$)/gu)?.some(s=>s.trim().replace(/^a |^o /u,'').replace(/[.!]$/u,'')===declaracao)))continue;
  problemas.push({cena:String(i+1),campo:'pergunta',trecho:c.pergunta,motivo:'A pergunta atribui uma experiência à pessoa. Confira a passagem que a documenta ou deixe a pessoa contar o que aconteceu.'});
 }
 return problemas;
}
function preparar(pedido,inferir=ask){
 const palavras=['','uma','duas','três','quatro','cinco','seis','sete','oito','nove','dez'];
 const m=pedido.toLowerCase().match(/\b(\d+|uma|duas|três|quatro|cinco|seis|sete|oito|nove|dez)\s+cenas?\b/u);
 const quantidade=m?(Number(m[1])||palavras.indexOf(m[1])):0;
 const entrevista=entrevistaAberta(pedido);
 const cena=entrevista?object({acao:string,pergunta:string}):object({acao:string,fala:string});
 const slots=quantidade>0&&quantidade<=24?Object.fromEntries(Array.from({length:quantidade},(_,i)=>['cena'+(i+1),cena])):null;
 const documental=/\b(?:obra (?:da|do|na|no)|case (?:da|do)|caso real|(?:projeto|trabalho) (?:realizado|executado|entregue))\b/iu.test(pedido);
 const dataPedida=/\b(?:quando|cronograma|datas?|prazo|período (?:da|de)|mês (?:da|de)|previsão de (?:término|conclusão))\b/iu.test(pedido);
 const previsaoDeTermino=texto=>/(?:conclusão|conclusao|término|termino|entrega|encerramento)[^.!?]{0,100}(?:previsão|previsao|previst[ao]|estimad[ao])|(?:previsão|previsao|previst[ao]|estimad[ao])[^.!?]{0,60}(?:conclusão|conclusao|término|termino|entrega|encerramento)/iu.test(texto);
 let fatos;
 return {redigir(contexto){
  if(entrevista&&contexto.fontes)contexto={...contexto,fontes:contexto.fontes.map(f=>({...f,trecho:trechoDaEntrevistaPedida(pedido,f.trecho)}))};
  if(documental){
   fatos??=fatosDoCaso(pedido,contexto.fontes,inferir);
   if(!fatos.length)return {titulo:'Roteiro aguardando referência do caso',abertura:'',corpo:'',final:'',pendencias:'Qual documento descreve o trabalho realizado neste caso? As fontes recuperadas não sustentam as cenas e falas sobre a execução.'};
   const fontesDeRedacao=dataPedida?fatos:fatos.filter(f=>!previsaoDeTermino(f.trecho));
   contexto={...contexto,fontes:fontesDeRedacao.length?fontesDeRedacao:fatos};
   if(dataPedida&&fatos.some(f=>previsaoDeTermino(f.trecho))&&/\b(?:quando (?:terminou|foi concluíd[ao])|data (?:real|efetiva|confirmada|exata) (?:de|da) (?:conclusão|entrega|finalização|término))\b/iu.test(pedido)){
    const efetiva=fatos.some(f=>!previsaoDeTermino(f.trecho)&&/(?:concluíd[ao]|terminou|entregue|finalizad[ao]|encerrad[ao])\s+em\s+(?:\d|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/iu.test(f.trecho));
    if(!efetiva)return {titulo:'Confirmar a data de conclusão',abertura:'',corpo:'',final:'',pendencias:'A documentação indica uma previsão. Qual registro confirma a data efetiva da conclusão solicitada?'};
   }
  }
  const shape=object({titulo:string,cenas:slots?object(slots):array(cena)});
  let erro='';
  for(let i=0;i<2;i++){
   const orientacao=documental?'As fontes são passagens do caso. A ação visual também afirma fatos se pedir para mostrar um dano, causa, intervenção ou resultado real. Só mostre ocorrências documentadas. Sugira enquadramentos neutros ou cartelas quando não houver registro visual. Na falta de detalhes, limite o roteiro ao que o briefing e as passagens sustentam. ':'';
   const direcionamento=entrevista?'Para cada cena, escreva a orientação de gravação e apenas a pergunta que o entrevistador fará em voz alta. Deixe a resposta em aberto. Na ação, descreva decisões de câmera, som ou enquadramento que o operador possa executar durante uma conversa real. A pessoa escolhe os próprios gestos, deslocamentos e expressões. Evite encenar sua emoção, presumir um momento decisivo ou repetir a mesma pergunta em cenas sucessivas. ':'Para cada cena proponha uma ação visual concreta e a fala correspondente em português. ';
   const r=inferir('Você é o funcionário de redação. Escreva um roteiro original filmável. '+direcionamento+'Respeite o tempo total do briefing, a quantidade pedida e use as fontes específicas. Em refação, mantenha as cenas e corrija as afirmações apontadas. Nunca invente gravações ou resultados. '+orientacao+erro+JSON.stringify(contexto),shape);
   const geradas=slots?Object.keys(slots).map(k=>r.cenas[k]):r.cenas;
   const registrar=require('./trilha-pedido.cjs').registrar;
   if(entrevista)registrar('Redação · IA','Entregou o roteiro de entrevista para conferência · tentativa '+(i+1),{
    titulo:r.titulo,corpo:geradas.map((c,n)=>'Cena '+(n+1)+'\nAção: '+(c?.acao||'')+'\nFala: '+(c?.pergunta||'')).join('\n\n')
   });
   if(entrevista&&problemasDaEntrevista(pedido,geradas).length){
    registrar('Conferência editorial automática',i===1?'Reteve o roteiro de entrevista':'Devolveu o roteiro de entrevista para refação',{'Motivo':'A fala contém uma resposta atribuída à pessoa entrevistada ou termina sem pergunta.'});
    if(i===1)return {titulo:r.titulo,abertura:'',corpo:'',final:'',pendencias:'A revisão do roteiro de entrevista encontrou uma resposta antecipada ou uma fala sem pergunta. Revisar antes da gravação.',requerRevisao:true};
    erro='Reescreva as perguntas que antecipam respostas ou deixam de perguntar. Confira também se atribuiu palavras ao depoente na orientação de gravação. ';
    continue;
   }
   if(entrevista&&geradas.length){
    const achado=object({cena:{type:'string',enum:geradas.map((_,n)=>String(n+1))},campo:{type:'string',enum:['acao','pergunta']},trecho:string,motivo:string});
    const conferencia=inferir('Revise esta entrevista antes da gravação. Registre cada problema com número da cena, campo, trecho literal da versão e motivo específico. Verifique se uma pergunta presume motivo, carência, encontro ou sentimento que o briefing e as fontes não documentam. Confira se as perguntas desenvolvem assuntos distintos. Nas ações, distinga enquadrar a pessoa de pedir que represente um gesto ou sentimento para a câmera. Orientar a posição da câmera e propor local de gravação são escolhas válidas. Se não houver problema, devolva a lista vazia. '+JSON.stringify({pedido:contexto.pedido,fontes:contexto.fontes,cenas:geradas}),object({problemas:array(achado)}),{papel:'Conferência editorial automática'});
    const problemas=[...conferencia.problemas,...conferirDirecaoDaEntrevista(pedido,geradas,contexto.fontes||[])];
    if(problemas.length){
     const achados=problemas.filter(a=>a.trecho?.trim()&&a.motivo?.trim()&&geradas[Number(a.cena)-1]?.[a.campo]?.includes(a.trecho));
     const reter=achados.length!==problemas.length||i===1;
     registrar('Conferência editorial automática',reter?'Reteve o roteiro de entrevista':'Devolveu o roteiro de entrevista para refação',Object.fromEntries(achados.map((a,n)=>['Trecho '+(n+1),'Cena '+a.cena+' · '+a.trecho+' · '+a.motivo])));
     if(reter)return {titulo:r.titulo,abertura:'',corpo:'',final:'',pendencias:'A entrevista precisa de revisão editorial. '+(achados.map(a=>'Cena '+a.cena+' · '+a.trecho+' · '+a.motivo).join('\n')||'A conferência não identificou a passagem exata.'),requerRevisao:true};
     erro='Refaça os pontos indicados e preserve o restante. '+JSON.stringify({versaoAnterior:geradas,achados})+' ';continue;
    }
   }
   const cs=entrevista?geradas.map(c=>({acao:c.acao,fala:c.pergunta})):geradas;
   if(documental&&cs.every(x=>x?.acao&&x?.fala)){
    const {apresentaPrevisaoComoRealizada}=require('./fidelidade.cjs');
    const falhas=[];
    for(const frase of [r.titulo,...cs.flatMap(c=>[c.acao,c.fala])]){
     if(fatos.some(f=>apresentaPrevisaoComoRealizada(f.trecho,frase)))falhas.push({frase,motivo:'A previsão não comprova a data de execução.'});
     const garantia=/\b(?:garant(?:e[m]?|indo|iu|em|iram)|assegur(?:a[m]?|ando|ou|aram))\s+([^.;!?]+)/iu.exec(frase);
     if(garantia&&!fatos.some(f=>f.trecho.toLocaleLowerCase('pt-BR').includes(garantia[0].trim().toLocaleLowerCase('pt-BR'))))falhas.push({frase,motivo:'Descreva a intervenção documentada. Uma garantia de resultado precisa de comprovação específica.'});
    }
    if(falhas.length){
     if(i===1)return {titulo:r.titulo,abertura:'',corpo:'',final:'',pendencias:'A refação manteve uma afirmação sem comprovação. Qual trecho da documentação sustenta esta passagem? '+falhas[0].frase};
     erro='Revise a versão anterior preservando as passagens válidas. '+(!dataPedida?'O pedido dispensa a data de conclusão. Omita esse detalhe em todas as cenas e use a intervenção documentada para desenvolver o roteiro. ':'')+JSON.stringify({anterior:r,problemas:falhas})+' ';
     continue;
    }
   }
   if(cs.length&&(!quantidade||cs.length===quantidade)&&cs.every(x=>x?.acao.trim()&&x?.fala.trim()))return {titulo:r.titulo,abertura:'',corpo:cs.map((c,i)=>'Cena '+(i+1)+'\nAção: '+c.acao.trim()+'\nFala: '+c.fala.trim()).join('\n\n'),final:''};
   erro='Preencha todas as cenas, ações e falas. ';
  }throw Error('Faltam cenas com ação e fala no roteiro.');
 }};
}
module.exports={preparar,usaCenas,fatosDoCaso,entrevistaAberta,problemasDaEntrevista,criterioDeEntrevista,conferirDirecaoDaEntrevista,fonteDoTemaDaEntrevista};
module.exports.trechoDaEntrevistaPedida=trechoDaEntrevistaPedida;
