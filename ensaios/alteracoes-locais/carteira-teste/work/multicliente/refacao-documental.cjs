const {escrever,object,string}=require('../consulta-editorial.cjs');
const {select}=require('./afirmacoes.cjs');
const {issues,dadosEmAberto,rotulosDoRoteiro}=require('./revisao-linguagem.cjs');

function nomeAntesDaCitacao(prefixo){
 return /\b(?:Dr|Dra|Prof|Profa)\.\s+([\p{Lu}][\p{L}-]+(?:[ \t]+(?:(?:d[aeo]s?)[ \t]+)?[\p{Lu}][\p{L}-]+){1,5})(?:,\s*[^:!?."“‘']{1,160})?\s*:\s*$/u.exec(prefixo)?.[1];
}
function introduzFalaNaCena(prefixo){
 const trecho=prefixo.trim();
 if(/\b(?:hipotétic[oa]|fictíci[oa]|ficcional|exemplo ilustrativo|fala proposta|poderia dizer|imagine|caso haja|se houver|confir(?:a|me) se)\b/iu.test(trecho))return false;
 return /\b(?:ele|ela|participante|entrevistad[oa]|médic[oa])\b[^.!?]{0,200}\b(?:dizendo|afirmando|contando)(?:\s+apenas)?\s*:\s*$/iu.test(trecho);
}
function substituiCitacaoPorFiccao(passagem,titulo){
 if(!/\b(?:post|peça|card)\s+de\s+citação\b/iu.test(titulo||''))return false;
 for(const m of passagem.matchAll(/\b(?:apresenta(?:r)?|inclu(?:i|ir)|usa(?:r)?|inser(?:e|ir)|cria(?:r)?)\s+(?:um[a]?\s+)?(?:depoimento|fala|relato|citação)\s+(?:fictíci[oa]|inventad[oa]|ficcional)\b/giu)){
  if(!/\b(?:não|sem|evit\w*|proibid[oa])(?:\s+\p{L}+){0,3}\s*$/iu.test(passagem.slice(0,m.index)))return true;
 }
 return false;
}
function falaSemTranscricao(passagem,fontes){
 const normalizar=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
 for(const m of passagem.matchAll(/["“‘']([^"”’'\n]{4,})["”’']/gu)){
  const contexto=passagem.slice(0,m.index).split(/[.!?\n]/u).at(-1);
  const atribuida=/\b(?:diz|disse|afirma|afirmou|conta|contou|declara|declarou|fala|voz|depoimento|entrevistad[oa]|paciente|m[eé]dic[oa])\b[^:]{0,100}:\s*$/iu.test(contexto);
  const nomeDepois=/^\s*[—–-]\s*(?:(?:Dr|Dra|Prof|Profa)\.\s*)?[\p{Lu}][\p{L}-]+\s+[\p{Lu}][\p{L}-]+/u.test(passagem.slice(m.index+m[0].length));
  const direta=/\bcita[çc][ãa]o direta(?: del[ea]| d[oa] participante)?\s*:\s*$/iu.test(contexto);
  if((atribuida||direta||nomeDepois||introduzFalaNaCena(contexto)||nomeAntesDaCitacao(passagem.slice(0,m.index)))&&!fontes.some(f=>normalizar(f).includes(normalizar(m[1]))))return true;
 }
 return false;
}

function fontesDaPeca(fontes,peca){
 const episodio=/\b(?:ep\.?|episódio)\s*(\d+)\b/iu;
 const numero=String(peca||'').match(episodio)?.[1];
 if(!numero)return fontes;
 return fontes.flatMap(f=>{
  const trechos=fontesParaFala([f],peca);
  if(trechos.length){
   const text=trechos.join('\n');
   return [text===f.text?f:{...f,text}];
  }
  if(!episodio.test(f.title)&&!episodio.test(f.text)&&/conceito|manifesto|identidade|tom de voz/iu.test(f.title))return [f];
  return [];
 });
}
function fontesParaFala(fontes,peca,briefing){
 const episodio=/\b(?:ep\.?|episódio)\s*0*(\d+)\b/giu;
 const alvo=String(peca||'').matchAll(episodio).next().value?.[1];
 if(!alvo)return [briefing,...fontes.map(f=>f.text)].filter(Boolean);
 const fontesDoRelato=[];
 for(const f of [...fontes,{title:'Pedido da equipe',text:briefing}]){
  if(!f.text)continue;
  const numeros=t=>Array.from(String(t||'').matchAll(episodio),m=>Number(m[1]));
  const doTitulo=numeros(f.title);
  if(doTitulo.length&&!doTitulo.includes(Number(alvo)))continue;
  let pertence=(doTitulo.length===1&&doTitulo[0]===Number(alvo))||(f.type==='legenda transcrita'&&!doTitulo.length&&!numeros(f.text).length);
  let trecho=[];
  for(const linha of f.text.split(/\r?\n/u)){
   const ns=numeros(linha);
   if(ns.length){
    if(trecho.length)fontesDoRelato.push(trecho.join('\n'));
    trecho=[];pertence=ns.every(n=>n===Number(alvo));
   }
   if(pertence)trecho.push(linha);
  }
  if(trecho.length)fontesDoRelato.push(trecho.join('\n'));
 }
 return fontesDoRelato;
}
function conferenciaDaVersaoMantida(refacao,campos){
 const mantida=[...refacao.parecerAnterior];
 for(const item of refacao.conferencia){
  if(item.status!=='pendente'||!item.claim||!campos[item.field]?.includes(item.claim))continue;
  const original=campos[item.field],candidato=refacao.depois[item.field]??original;
  if(candidato!==original){
   const localizar=t=>t.split(/\r?\n/u).filter(l=>l.includes(item.claim));
   const antes=localizar(original),depois=localizar(candidato);
   if(antes.length!==1||depois.length!==1||antes[0]!==depois[0])continue;
  }
  const anterior=mantida.findIndex(c=>c.field===item.field&&c.claim===item.claim);
  if(anterior<0)mantida.push(item);
  else if(mantida[anterior].status!=='pendente')mantida[anterior]=item;
 }
 return mantida;
}
function manterIntervaloDaCena(original,proposta){
 const intervalo=/^\[\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}\]/u;
 const rotulo=original.trim().match(intervalo)?.[0];
 if(!rotulo||!proposta.trim())return proposta;
 const texto=proposta.trim(),horario=texto.match(intervalo)?.[0];
 const conteudo=texto.slice(horario?.length||0).trim();
 const normal=t=>t.replace(/\s+/g,'').replace(/[–—]/g,'-');
 if(!conteudo||horario&&normal(horario)!==normal(rotulo)||/\[\d{1,2}:\d{2}/u.test(conteudo))return '';
 if(/(?:^|[.!?\n]\s*)(?:montagem sugerida|imagem direcionada|direcionamento de imagem|roteiro completo)\s*:/iu.test(conteudo))return '';
 return rotulo+' '+conteudo;
}
function refazerPassagens({ficha,campos,briefing,refs,auditar,episodioDeOrigem,parecerDaTentativa,camposEditaveis=['copy','roteiro','imagem'],redigir=escrever,registrar=require('./trilha-pedido.cjs').registrar}){
 function separaTratamentoDoNome(c){
  const texto=campos[c.field],inicio=texto.indexOf(c.claim);
  const quebra=(antes,depois)=>/\b(?:Sr|Sra|Srta|Dr|Dra|Prof|Profa)\.\s*$/iu.test(antes)&&/^\s*\p{Lu}[\p{L}-]+/u.test(depois);
  return quebra(texto.slice(0,inicio),c.claim)||quebra(c.claim,texto.slice(inicio+c.claim.length));
 }
 const alvos=ficha.conferencia.filter(c=>c.status==='pendente'&&camposEditaveis.includes(c.field)&&
  c.claim&&!briefing.includes(c.claim)&&campos[c.field]?.includes(c.claim)&&campos[c.field].indexOf(c.claim)===campos[c.field].lastIndexOf(c.claim)&&!separaTratamentoDoNome(c));
 if(!alvos.length)return;
 const originais=Object.fromEntries([...new Set(alvos.map(c=>c.field))].map(c=>[c,campos[c]]));
 const unidades=alvos.map(({field,claim,motivo},i)=>({chave:'u'+i,campo:field,passagem:claim,motivo}));
 const pauta='pauta '+ficha.numero;
 registrar('Auditoria editorial automática','Devolveu a '+pauta+' para refação documental',Object.fromEntries(unidades.map(u=>[u.campo+' · '+u.chave,[u.passagem,u.motivo].filter(Boolean).join('\n')])));
 const peca=ficha.cronograma?.nome||ficha.titulo;
 const origem=episodioDeOrigem||peca;
 const fontes=select(fontesDaPeca(refs,origem),[briefing,peca,episodioDeOrigem].filter(Boolean).join(' '),8);
 const numero=origem?.match(/\b(?:ep\.?|episódio)\s*(\d+)\b/iu)?.[1];
 const materialCondicional=t=>/mediante a entrega do bruto|aguardando (?:o |material )?bruto/iu.test(t);
 const aguardaBruto=ficha.cronograma?.observacoes?.some(materialCondicional)||
  (numero&&fontesParaFala(fontes,origem).some(materialCondicional));
 function vizinhasConferidas(u){
  if(u.campo!=='copy')return;
  const {units}=require('./afirmacoes.cjs');
  const texto=campos.copy,inicio=texto.indexOf(u.passagem);
  const vizinhas={anterior:units(texto.slice(0,inicio)).at(-1),seguinte:units(texto.slice(inicio+u.passagem.length))[0]};
  const preservadas=Object.entries(vizinhas).filter(([,frase])=>{
   if(!frase)return false;
   const registros=ficha.conferencia.filter(c=>c.field==='copy'&&c.claim===frase);
   return registros.length&&registros.every(c=>['sustentada','editorial'].includes(c.status));
  });
  return preservadas.length?Object.fromEntries(preservadas):undefined;
 }
 const solicitar=(grupo,segundaTentativa=false)=>{
  const unidades=grupo.map(u=>({
   chave:u.chave,campo:u.campo,
   pendenciaDaRevisao:u.motivo?.split(u.passagem).join('a passagem anterior'),
   frasesVizinhasMantidas:vizinhasConferidas(u),
   posicaoNoCampo:campos[u.campo].indexOf(u.passagem)===0?'início':campos[u.campo].endsWith(u.passagem)?'fim':'meio',
   secao:u.campo==='roteiro'?u.passagem.match(/^(?:abertura|desenvolvimento|fechamento|conclusão|cena\s+\d+)\s*:/iu)?.[0]:undefined
  }));
  const pedido={briefing,peca,episodioDeOrigem,data:ficha.data,formato:ficha.formato,unidades,...(parecerDaTentativa&&{parecerSobreTentativaRecusada:parecerDaTentativa}),fontes:fontes.map(f=>({id:f.id,titulo:f.title,texto:f.text}))};
  const instrucao='Crie do zero os trechos de uma pauta do calendário. Cada chave pede uma passagem para aquele campo e posição. Redija a copy para o público. Para roteiro, indique uma ação de montagem; para imagem, uma direção visual realizável. Quando o cronograma aguarda material bruto, escreva uma orientação condicional que permita à equipe escolher a fala e a imagem após examinar o material. Atribua nomes, experiências e cenários somente quando a fonte os vincular a esta peça específica. Preserve o rótulo da seção quando fornecido. As passagens serão inseridas diretamente na peça.';
  const montagem=aguardaBruto?' O cronograma condiciona esta peça à entrega do bruto. Para imagem e roteiro, escreva uma única instrução curta dirigida ao editor. Indique o que ele deve conferir no arquivo e como selecionar o trecho ou quadro real. Só descreva o que acontece na gravação quando uma transcrição ou descrição deste episódio o demonstrar. Não escreva diálogos para os participantes.':'';
  const continuidade=unidades.some(u=>u.frasesVizinhasMantidas)?' As frases vizinhas mantidas já integram a copy. Escreva somente o trecho intermediário ou de borda solicitado, mantendo a continuidade e evitando repetir a abertura ou a ideia das vizinhas.':'';
  return redigir(instrucao+montagem+continuidade+(segundaTentativa?' A revisão solicitou uma redação nova, fundamentada exclusivamente no material documentado.':'')+' '+JSON.stringify(pedido),object(Object.fromEntries(grupo.map(u=>[u.chave,string]))));
 };
 const resposta=solicitar(unidades),tentativas=[{...resposta}];
 const normalizar=s=>String(s||'').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/[^\p{L}\d]+/gu,' ').trim();
 const manteve=(u)=>normalizar(resposta[u.chave]).startsWith(normalizar(u.passagem)+' ')||normalizar(resposta[u.chave])===normalizar(u.passagem);
 const fontesDeFala=fontesParaFala(refs,origem,briefing);
 const fontesDoParticipante=fontesParaFala(refs.filter(r=>r.id!=='B'&&r.type!=='cadastro de tarefa'),origem);
 const atribuiRelatoSemRegistro=u=>{
  const {units}=require('./afirmacoes.cjs');
  const {pessoaQueRelata,comprovaRelato}=require('./auditoria-ficha.cjs');
  return units(resposta[u.chave]).some(frase=>{
   const pessoa=pessoaQueRelata(frase);
   return pessoa&&!fontesDoParticipante.some(texto=>comprovaRelato(pessoa,texto));
  });
 };
 const falaSemFonte=u=>{
  const trecho=String(resposta[u.chave]||'');
  return falaSemTranscricao(trecho,fontesDeFala)||substituiCitacaoPorFiccao(trecho,peca);
 };
 const cenaSemFonte=u=>{
  if(!aguardaBruto||!['roteiro','imagem'].includes(u.campo))return false;
  const {units}=require('./afirmacoes.cjs');
  const {narrativaDocumental}=require('./auditoria-ficha.cjs');
  return units(resposta[u.chave]).some(frase=>narrativaDocumental(u.campo,frase,ficha)&&
   !fontesDeFala.some(texto=>normalizar(texto).includes(normalizar(frase))));
 };
 const repeteAberturaVizinha=u=>{
  if(u.campo!=='copy')return false;
  const {units}=require('./afirmacoes.cjs');
  const original=campos[u.campo],inicio=original.indexOf(u.passagem);
  const candidatas=units(resposta[u.chave]),anterior=units(original.slice(0,inicio)).at(-1),seguinte=units(original.slice(inicio+u.passagem.length))[0];
  const abertura=frase=>normalizar(frase).split(' ').filter(t=>!['a','o','as','os','de','da','do','das','dos','em','um','uma','mais'].includes(t)).slice(0,3).join(' ');
  return [[anterior,candidatas[0]],[candidatas.at(-1),seguinte]].some(([a,b])=>a&&b&&abertura(a).split(' ').length===3&&abertura(a)===abertura(b));
 };
 const motivoDeRecusa=u=>manteve(u)?'A candidata repetiu a passagem sem fonte.':falaSemFonte(u)?'Fala atribuída sem transcrição correspondente.':atribuiRelatoSemRegistro(u)?'A candidata atribui uma experiência ao participante. O material da peça não identifica o relato dessa pessoa. Retire a atribuição ou peça a passagem à equipe.':cenaSemFonte(u)?'A candidata descreve uma cena como gravada sem registro da peça.':repeteAberturaVizinha(u)?'A abertura da passagem repete a da frase vizinha na copy. Redija a passagem com outra construção.':'';
 const recusaDaPassagem=u=>u.campo==='roteiro'&&resposta[u.chave]&&!manterIntervaloDaCena(u.passagem,resposta[u.chave])?'A substituição deve caber na cena indicada. Preserve seu intervalo e redija apenas o conteúdo desta cena.':motivoDeRecusa(u);
 const devolvidas=unidades.filter(recusaDaPassagem);
 if(devolvidas.length){
  registrar('Auditoria editorial automática','Pediu nova redação da '+pauta,Object.fromEntries(devolvidas.map(u=>[u.campo+' · '+u.chave,recusaDaPassagem(u)+'\n'+resposta[u.chave]])));
  const segunda=solicitar(devolvidas.map(u=>({...u,motivo:[u.motivo,recusaDaPassagem(u)].filter(Boolean).join(' ')})),true);
  tentativas.push({...segunda});
  for(const u of devolvidas)resposta[u.chave]=segunda[u.chave];
 }
 const depois={...originais};
 // Use offsets in the original field so a replacement cannot become the target of another edit.
 for(const campo of Object.keys(originais)){
  const original=originais[campo];
  let limite=original.length;
  const itens=unidades.filter(u=>u.campo===campo).sort((a,b)=>original.indexOf(b.passagem)-original.indexOf(a.passagem));
  for(const u of itens){
   const pos=original.indexOf(u.passagem),fim=pos+u.passagem.length;
   if(fim>limite)continue;
   limite=pos;
   const proposta=String(resposta[u.chave]||'').trim();
   const nova=campo==='roteiro'?manterIntervaloDaCena(u.passagem,rotulosDoRoteiro(proposta)):proposta;
   if(!nova||recusaDaPassagem(u)||dadosEmAberto(nova).length||issues(nova,refs.map(r=>r.id)).length)continue;
   depois[campo]=depois[campo].slice(0,pos)+nova+depois[campo].slice(fim);
  }
 }
 if(Object.keys(originais).every(c=>originais[c]===depois[c])){
  registrar('Planejamento · IA','Terminou a tentativa da '+pauta+' sem uma substituição utilizável');
  return {antes:originais,depois,tentativas,parecerAnterior:ficha.conferencia,conferencia:ficha.conferencia,aplicada:false,motivo:'A Redação tentou substituir os trechos indicados e nenhuma substituição passou na conferência inicial.'};
 }
 registrar('Planejamento · IA','Entregou a candidata da '+pauta+' para nova conferência',depois);
 const camposFinais={...campos,...depois};
 let conferencia=auditar({...ficha,...depois},camposFinais,refs);
 const falhas=itens=>itens.filter(c=>c.status==='pendente'||c.status==='ajuste de redação');
 const anteriores=falhas(ficha.conferencia);
 // A new judgment on a neighboring edit cannot resolve an unchanged passage with the same evidence.
 for(const anterior of anteriores){
  if(!anterior.claim||!camposFinais[anterior.field]?.includes(anterior.claim))continue;
  if(anterior.status==='ajuste de redação'&&conferencia.some(c=>c.field===anterior.field&&c.claim===anterior.claim&&c.status==='pendente'))continue;
  conferencia=conferencia.filter(c=>c.field!==anterior.field||c.claim!==anterior.claim);
  conferencia.push(anterior);
 }
 const atuais=falhas(conferencia);
 const agravada=atuais.find(c=>c.status==='pendente'&&anteriores.some(a=>a.field===c.field&&a.claim===c.claim&&a.status==='ajuste de redação')&&!anteriores.some(a=>a.field===c.field&&a.claim===c.claim&&a.status==='pendente'));
 const motivo=agravada?'A reconferência encontrou uma pendência de evidência em uma passagem antes marcada para ajuste de redação: '+agravada.claim:
  atuais.length>=anteriores.length?'A candidata manteve ou aumentou o número de passagens pendentes de evidência ou de ajuste editorial.':
  atuais.some(c=>!anteriores.some(a=>a.field===c.field&&a.claim===c.claim))?'A candidata introduziu uma passagem que requer nova conferência.':
  Object.keys(depois).some(c=>!conferencia.some(v=>v.field===c))?'Faltou conferir um campo da candidata.':'';
 return {antes:originais,depois,tentativas,parecerAnterior:ficha.conferencia,conferencia,aplicada:!motivo,...(motivo&&{motivo})};
}
function refazerAposConferencia(opcoes){
 const primeira=refazerPassagens(opcoes);
 if(!primeira||primeira.aplicada)return primeira;
 const camposAlterados=Object.keys(primeira.depois).filter(c=>primeira.antes[c]!==primeira.depois[c]);
 const problemas=primeira.conferencia.filter(c=>camposAlterados.includes(c.field)&&['pendente','ajuste de redação'].includes(c.status)&&c.motivo&&
  c.claim&&primeira.depois[c.field].includes(c.claim)&&!primeira.antes[c.field].includes(c.claim));
 const conferencia=conferenciaDaVersaoMantida(primeira,opcoes.campos);
 const editaveis=opcoes.camposEditaveis||['copy','roteiro','imagem'];
 const descobertas=conferencia.filter(c=>c.status==='pendente'&&editaveis.includes(c.field)&&c.claim&&c.motivo&&
  !opcoes.briefing.includes(c.claim)&&!opcoes.ficha.conferencia.some(a=>a.field===c.field&&a.claim===c.claim&&a.status==='pendente'));
 problemas.push(...descobertas);
 if(!problemas.length)return primeira;
 const parecer={motivo:primeira.motivo,passagens:problemas.map(c=>({campo:c.field,passagem:c.claim,motivo:c.motivo}))};
 const registrar=opcoes.registrar||require('./trilha-pedido.cjs').registrar;
 registrar('Auditoria editorial automática','Devolveu a candidata da pauta '+opcoes.ficha.numero+' com o parecer da reconferência',{'Motivo da devolução':primeira.motivo,'Passagens a rever':parecer.passagens.map(p=>p.passagem+' · '+p.motivo).join('\n')});
 const segunda=refazerPassagens({...opcoes,ficha:{...opcoes.ficha,conferencia},parecerDaTentativa:parecer});
 return {...segunda,primeiraTentativa:primeira};
}
module.exports={introduzFalaNaCena,nomeAntesDaCitacao,refazerPassagens,refazerAposConferencia,fontesDaPeca,fontesParaFala,falaSemTranscricao,substituiCitacaoPorFiccao,conferenciaDaVersaoMantida};
