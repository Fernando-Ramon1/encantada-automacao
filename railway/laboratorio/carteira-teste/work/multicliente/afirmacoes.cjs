const {ask,object,string}=require('../consulta-editorial.cjs');
const {medidas}=require('./medidas.cjs');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const tokens=s=>new Set((norm(s).match(/[a-z0-9]{3,}/g)||[]).filter(x=>!['para','uma','das','dos','que','com','por','como','sobre','mais','sua','seu','este','esta','nas','nos','pelo','pela'].includes(x)));
const overlap=(a,b)=>[...a].filter(x=>b.has(x)).length;
const segmentador=new Intl.Segmenter('pt-BR',{granularity:'sentence'});
function units(text){
 return String(text||'').split(/\r?\n[ \t]*\r?\n/u).flatMap(paragrafo=>{
  const partes=[];
  const citacoes=Array.from(paragrafo.matchAll(/“[^”]+”|‘[^’]+’|"[^"]+"|(?<![\p{L}\p{N}])'[^']+'(?![\p{L}\p{N}])/gu),m=>[m.index,m.index+m[0].length]);
  for(const {segment,index} of segmentador.segment(paragrafo)){
   const anterior=partes.at(-1)||'';
   const nomeAposTitulo=/\b(?:Sr|Sra|Srta|Dr|Dra|Prof|Profa)\.\s*$/iu.test(anterior)&&/^\s*(?:\p{Lu}|\[(?:[Nn]ome|[Pp]articipante)\b)/u.test(segment);
   const numeroDoEpisodio=/\bEp\.\s*$/iu.test(anterior)&&/^\s*\d+\b/u.test(segment);
   const inicialDoNome=/(?:Dr|Dra|Prof|Profa)\.\s+(?:\p{Lu}[\p{L}-]+\s+){1,3}(?:\p{Lu}\.\s*){1,3}$/u.test(anterior)&&/^\s*\p{Lu}[\p{Ll}-]+/u.test(segment);
   const continuaCitacao=citacoes.some(([inicio,fim])=>inicio<index&&index<fim);
   const assinatura=/^\s*[—–-]\s*\p{Lu}/u.test(segment)&&/[”’"']\s*$/u.test(anterior);
   if(assinatura||continuaCitacao||(!anterior.endsWith('\n')&&(nomeAposTitulo||numeroDoEpisodio||inicialDoNome)))partes[partes.length-1]+=segment;
   else partes.push(segment);
  }
  return partes.map(s=>s.trim()).filter(Boolean);
 });
}
function contextoDaPassagem(texto,trecho){
 if(!trecho||trecho.includes('\n'))return;
 const pos=texto.indexOf(trecho);
 if(pos<0||texto.indexOf(trecho,pos+1)>=0)return;
 const fim=pos+trecho.length,quebra=texto.indexOf('\n',fim);
 const antes=units(texto.slice(texto.lastIndexOf('\n',pos-1)+1,pos)).at(-1);
 const depois=units(texto.slice(fim,quebra<0?texto.length:quebra))[0];
 if(!antes&&!depois)return;
 return {antes:antes?.length<=400?antes:undefined,depois:depois?.length<=400?depois:undefined};
}
function sources(packet,brief,allowedTasks,project=packet.project){
 const divergentes=require('./escopo.cjs').tarefasComContaDivergente(packet);
 const trecho=texto=>String(texto||'').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mail]').replace(/\r\n?/g,'\n').replace(/[^\S\n]+/gu,' ').trim();
 const add=(id,type,title,text)=>({id,type,title,text:trecho(text)});
 const relatorio=packet.reportei;
 function historicoDaTarefa(d){
  if(!require('./historicos.cjs').pedeHistoricoDaTarefa(brief,d.task)||String(d.estado)==='40')return;
  const tarefa=(allowedTasks||[]).find(t=>String(t.id)===String(d.task));
  if(project&&String(d.project||tarefa?.project||'')!==String(project))return;
  const conferidos=(d.revisoes||[]).filter(h=>h.formulario&&h.transcricao&&h.recibo&&h.rev&&h.eventos?.length);
  if(!conferidos.length)return;
  return {tarefa:d.task,uso:'Contexto deste pedido. A pessoa identificada editou o campo. Uma edição isolada não comprova aprovação, preferência permanente nem a razão da mudança.',formularios:conferidos.map(require('./historicos.cjs').historicoCurto)};
 }
 const plataformas=[...new Set((relatorio?.sources||[]).filter(s=>s.metrics?.length).map(s=>s.platform).filter(Boolean))];
 const linhas=(relatorio?.sources||[]).flatMap(s=>(s.metrics||[]).map(([k,v])=>trecho([s.platform,k,v,relatorio.start,relatorio.end].join(' · '))));
 return [add('B','instrução da equipe','Pedido',brief),
 ...(packet.dropbox?.sources||[]).map((d,i)=>({...add('D'+(i+1),d.task?'briefing de tarefa':'documento',d.title,d.excerpt),task:d.task,mesDaPeca:packet.month,caminho:d.path,data:d.date,estado:d.estado,limite:d.limite,
  historicoDoPedido:historicoDaTarefa(d),condicoesRegistradas:(d.formularios||[]).flatMap(f=>f.trechos.filter(t=>t.uso==='texto registrado').flatMap(t=>units(t.texto))).filter(t=>/\b(?:quando|se)\s+(?:for(?:em)?\s+)?(?:previst|necessári|aplicáv|exigid)/i.test(t))})),
 ...(packet.read_ai?.excerpts||[]).map(m=>add(m.key,'relato transcrito',m.title,m.text)),
 ...(allowedTasks||packet.ekyte?.tasks||[]).filter(t=>t.situation!==40&&!divergentes.has(String(t.id))).map(t=>add('T'+t.id,'cadastro de tarefa',t.title,t.title)),
 ...(relatorio?.id&&linhas.length?[{id:'R'+relatorio.id,type:'métrica',title:'Reportei · '+plataformas.join(', '),text:linhas.join('\n'),plataformas}]:[])].filter(s=>s.text&&!divergentes.has(String(s.task)));
}
function select(refs,brief,limit=8){
 const query=tokens(brief);
 const ordenadas=refs.map((s,i)=>({s,i,score:overlap(query,tokens(s.title))*3+overlap(query,tokens(s.text))+(s.task&&brief.includes(String(s.task))?30:0)+(s.id.startsWith('T')&&brief.includes(s.id.slice(1))?15:0)+(s.type!=='métrica'&&s.title&&norm(brief).includes(norm(s.title.replace(/\.[^.]+$/,'')))?14:0)}))
 .filter(o=>o.score>0&&o.s.id!=='B').sort((a,b)=>b.score-a.score||a.i-b.i).map(o=>o.s);
 const contextos=require('./fontes.cjs').termosDoAssunto(brief,true);
 const porContexto=contextos.map(t=>{
  const termos=norm(t)==='varejo'?['varejo','lojas','loja']:[norm(t)];
  const temTermo=s=>termos.some(k=>(' '+norm(s).replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+k+' '));
  return ordenadas.find(s=>s.type==='documento'&&units(s.text).some(l=>l.length>=65&&temTermo(l)))||
   ordenadas.find(s=>s.type!=='cadastro de tarefa'&&temTermo(s.title));
 }).filter(Boolean);
 const explicitas=ordenadas.filter(s=>s.task&&brief.includes(String(s.task)));
 const seen=new Set();
 return [...explicitas,...porContexto,...ordenadas].filter(s=>{if(seen.has(s.id))return false;seen.add(s.id);return true}).slice(0,limit);
}
// Cada expressão representa uma afirmação distinta que a passagem precisa sustentar.
const protectedTerms=[
 /\bunic\w*\b/u,/\bexclusiv\w*\b/u,/\bprimeir\w*\b/u,/\bmelhor\w*\b/u,/\blider\w*\b/u,/\brar[oa]s?\b/u,
 /\b(?:garant|assegur)\w*\b/u,/\bcomprov\w*\b/u,
 /\bselos?\b/u,/\bcertific\w*\b/u,/\bpremi\w*\b/u,/\baprov\w*\b/u,/\bautoriz\w*\b/u
];
const conviteParaCampanha=/\b(?:participe[m]?|apoie[m]?|contribua[m]?)\s+(?:(?:da|com a|para a|com|na|a)\s+)?nossa campanha\b/iu;
function declaraConsentimentoSempre(texto){
 const frase=norm(texto);
 if(frase.trim().endsWith('?')||/\b(?:nem|nao e verdade que) sempre\b|\b(?:verifique[m]?|confira[m]?|pergunte[m]?) se\b/u.test(frase))return false;
 return /\b(?:fotos?|imagens?|videos?|fotografias?)\b/u.test(frase)&&/\bsempre (?:ha|existe|temos|obtemos) (?:o |a )?(?:consentimento|autorizacao)\b/u.test(frase);
}
function niveisDeSelo(texto){
 const niveis=[];
 for(const selo of texto.matchAll(/\bselos?\s+/gu)){
  const descricao=texto.slice(selo.index+selo[0].length).split(/[.!?;\n]|\b(?:selos?|premios?|certificacoes|certificacao)\b/u,1)[0];
  const direto=/^(?:de\s+)?(ouro|prata|bronze|platina|diamante)\b/u.exec(descricao);
  const nomeado=/^[\w+ -]{0,50},?\s*\b(?:categoria|nivel|classe)\s+(?:de\s+)?(ouro|prata|bronze|platina|diamante)\b/u.exec(descricao);
  const nivel=direto||nomeado;
  if(nivel)niveis.push(nivel[1]);
 }
 return niveis;
}
function trocaAmbienteDaAplicacao(claim,quote,source){
 const aplicacao=/^(?:em|no|nos|na|nas|para)\s+(?:o |a |os |as )?(concessionarias?|(?:showrooms?|lojas?) de (?:veiculos|automoveis)|escritorios?|(?:espacos?|ambientes?) corporativos?|varejo|lojas?)\b/u.exec(norm(claim));
 return Boolean(aplicacao&&ambienteDivergente(aplicacao[1],quote,source.title));
}
function ambienteDivergente(caso,quote,title=''){
 const ambientes=[/concessionari|showrooms? de (?:veiculos|automoveis)|lojas? de (?:veiculos|automoveis)/u,/escritorio|(?:espacos?|ambientes?|projetos?) corporativos?/u,/varejo|varejista|\blojas?\b/u];
 const esperado=ambientes.find(re=>re.test(norm(caso)));
 if(!esperado)return false;
 const trecho=norm(quote),titulo=norm(title);
 if(esperado.test(trecho))return false;
 if(ambientes.some(re=>re!==esperado&&re.test(trecho)))return true;
 return !esperado.test(titulo)&&ambientes.some(re=>re!==esperado&&re.test(titulo));
}
function evidenciaParaConclusao(claim,quote){
 const t=norm(claim).trim();
 const conclusao=/^(?:(?:ess[ae]s?|est[ae]s?|[oa]s?) )?(?:disparidades?|diferencas?|percentuais|percentual|numeros?|dados?|resultados?) (?:mostram?|demonstram?|comprovam?|provam?|indicam?|revelam?) (?:que\s|(?=(?:(?:a|uma) )?desigualdade\b))/u.exec(t);
 if(!conclusao||t.endsWith('?'))return true;
 const afirmacao=t.slice(conclusao[0].length);
 const alocacao=/\b(?:oportunidades?|projetos?)\b/u;
 const desigual=/\b(?:desigua\w*|inequitativ\w*|inequidad\w*|nao\b[^.!?;]{0,45}\b(?:equidade|equitativ\w*|igual\w*|neutr[ao]s?))\b/u;
 return units(quote).some(frase=>{
  const q=norm(frase).replace(/^formulario \d+, campo \d+\s*·\s*/u,'').trim();
  if(q.endsWith('?')||/^(?:(?:objetivo|finalidade|orientacao)(?: da (?:pauta|peca))?\s*:\s*)?(?:conduzir|orientar|estimular|incentivar|convidar|sensibilizar|levar|vale (?:olhar|conferir|investigar))\s/u.test(q))return false;
  if(!alocacao.test(afirmacao)||!desigual.test(afirmacao))return true;
  // Uma estatística de composição da liderança não mede a distribuição de oportunidades.
  if(!alocacao.test(q)||/\b(?:nao (?:demonstra|comprova|permite concluir|houve|ha|existe|foi (?:observada|identificada|registrada))|sem (?:evidencia de|desigualdade))\b/u.test(q))return false;
  const percentuais=[...q.matchAll(/\b(\d+(?:[,.]\d+)?)\s*%/gu)].map(m=>Number(m[1].replace(',','.')));
  const contagens=[...q.matchAll(/\b(\d+)\s+(?:dos?\s+|das?\s+)?(?:projetos?|oportunidades?)\b/gu)].map(m=>Number(m[1]));
  return desigual.test(q)||/\b(?:mais|menos|maior|menor)\s+(?:acesso|oportunidades?|projetos?|participacao)\b/u.test(q)||
   (/\b(?:receb\w+|atribuid\w+|assum\w+|distribuid\w+)\b/u.test(q)&&(new Set(percentuais).size>=2||new Set(contagens).size>=2));
 });
}
function acceptable(claim,source,quote){
 if(!quote||!source.text.includes(quote)||!evidenciaParaConclusao(claim,quote))return false;
 if(trocaAmbienteDaAplicacao(claim,quote,source))return false;
 if(source.type==='legenda transcrita'){
  const {trechosLegenda,sustentaPassagem}=require('./trechos-legenda.cjs');
  if(!trechosLegenda(source.text).some(t=>sustentaPassagem(claim,quote,t)))return false;
 }
 // Um plano de campanha anterior documenta a ação daquela época. O convite operacional
 // para o mês da peça depende de vigência documentada para esse período.
 const pasta=source.caminho?.match(/\/(20\d\d)\/(?:(0[1-9]|1[0-2])[_ -][^/]*\/)?/u);
 const periodo=source.mesDaPeca?.match(/^(20\d\d)-(0[1-9]|1[0-2])$/u);
 if(pasta&&periodo&&/planejamento|campanha/iu.test(source.caminho)&&
  (pasta[1]<periodo[1]||(pasta[1]===periodo[1]&&pasta[2]&&pasta[2]<periodo[2]))&&
  (conviteParaCampanha.test(claim)||/\b(?:doe(?:m)? (?:seu |o seu )?tempo|seja(?:m)? volunt[aá]ri[oa]s?|inscreva(?:m)?-se|agende(?:m)? (?:a |sua |uma )?visita)\b/iu.test(claim))){
  const mes=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(source.mesDaPeca+'-01T00:00:00Z'));
  const vigencia=new RegExp('\\b(?:'+mes+' (?:de )?'+periodo[1]+'|todo o ano de '+periodo[1]+')\\b','iu');
  if(!vigencia.test(quote)&&!quote.includes(source.mesDaPeca))return false;
 }
 if(source.task&&String(source.estado)==='40'&&/\b(?:publicad|veiculad|aprovad|confirmad|executad|realizad|entregue|aconteceu|ocorreu|acontecera|ocorrera)\w*/u.test(norm(claim)))return false;
 if(source.type==='métrica'){
  const canais=(source.plataformas||[]).map(p=>norm(p).match(/\b(?:instagram|linkedin|facebook|youtube|tiktok)\b/)?.[0]||norm(p));
  if(quote.includes('\n')||canais.some(p=>norm(claim).includes(p)&&!norm(quote).includes(p)))return false;
 }
 const fidelidade=require('./fidelidade.cjs');
 if(fidelidade.fidelity(quote,claim).length)return false;
 if(source.condicoesRegistradas?.some(t=>fidelidade.perdeuCondicao(t,claim)))return false;
 const inicio=source.text.indexOf(quote);
 const antes=source.text.slice(0,inicio).split(/[.!?;\n]/).at(-1);
 const depois=source.text.slice(inicio+quote.length).split(/[.!?;\n]/,1)[0];
 if(fidelidade.perdeuCondicao(antes+quote+depois,claim)||fidelidade.tornouContagemExata(antes+quote+depois,claim))return false;
 const c=norm(claim),q=norm(quote);
 // A possibilidade de ajuste não documenta o modo de operação do equipamento.
 const ajusteAutomatico=/\b(?:regulagem|ajuste|controle|regulacao) automatic[oa]\b|\b(?:regul[a-z]*|ajust[a-z]*|control[a-z]*)(?:-se)? automaticamente\b/u;
 const afirmaAjuste=texto=>units(texto).some(frase=>ajusteAutomatico.test(frase)&&! /\b(?:sem|nao)\b[^,;.!?]*$/u.test(frase.slice(0,frase.search(ajusteAutomatico))));
 if(afirmaAjuste(c)&&!afirmaAjuste(q))return false;
 const niveis=niveisDeSelo(c);
 if(niveis.length&&!niveis.every(n=>niveisDeSelo(q).includes(n)))return false;
 // Uma autorização individual ou uma instrução editorial não demonstra a
 // prática declarada para todas as publicações da organização.
 const consentimentoSempre=declaraConsentimentoSempre(claim);
 if(consentimentoSempre||/\b(?:nunca|jamais|sempre)\s+(?:usamos|exibimos|publicamos|divulgamos|compartilhamos)\b/u.test(c)){
  const praticaContinua=/\b(?:nunca|jamais|sempre|em todas as publicacoes|em todos os casos|somente com|apenas com|exclusivamente com|so com)\b/u;
  if(!praticaContinua.test(q)||/\b(?:evite[m]?|nao use[m]?|nao publique[m]?|nao exiba[m]?|nunca (?:usar|publicar|exibir)|deve[m]?\s+(?:sempre |nunca )?(?:usar|publicar|exibir))\b/u.test(q))return false;
  if(consentimentoSempre||/\b(?:nunca|jamais)\b[^.!?;]*\bsem (?:o |a )?(?:consentimento|autorizacao)\b/u.test(c)){
   const impedeSem=/\b(?:nunca|jamais)\b[^.!?;]*\bsem (?:o |a )?(?:consentimento|autorizacao)\b/u;
   const exigeCom=/\b(?:somente|apenas|exclusivamente|so|sempre\b[^.!?;]*) com (?:o |a )?(?:consentimento|autorizacao)\b/u;
   if(!units(q).some(s=>impedeSem.test(s)||(declaraConsentimentoSempre(s)||exigeCom.test(s))&&!/\b(?:nunca|jamais|nao|sem)\b/u.test(s)))return false;
  }
 }
 // A cartilha editorial descreve a comunicação da agência, não os efeitos
 // do serviço do cliente. O mesmo formulário pode conter prova em outro campo.
 if(/estrutura de um story encantado|todo story precisa ter um objetivo|o conteudo deve refletir o tom de voz|todo conteudo deve ter uma intencao clara/u.test(q)&&!c.includes(q))return false;
 if(!overlap(tokens(c),tokens(q)))return false;
 if(source.type==='cadastro de tarefa'&&[...tokens(c)].some(w=>!tokens(q).has(w)&&!['tarefa','pauta','titulo','projeto'].includes(w)))return false;
 let semMedidas=c;
 const exigidas=medidas(claim),documentadas=new Set(medidas(quote).map(m=>m.chave));
 for(const m of exigidas){
  if(!documentadas.has(m.chave))return false;
  semMedidas=semMedidas.replace(norm(m.texto),' ');
 }
 const numbers=semMedidas.match(/\b\d+(?:[.,]\d+)?\b/g)||[];
 if(numbers.some(n=>!(q.match(/\b\d+(?:[.,]\d+)?\b/g)||[]).includes(n)))return false;
 for(const re of protectedTerms)if(re.test(c)&&(!re.test(q)||['relato transcrito','cadastro de tarefa','instrução da equipe','briefing de tarefa'].includes(source.type)))return false;
 if(source.id==='B'&&protectedTerms.some(re=>re.test(c)))return false;
 return true;
}
function perguntaDeChecagem(trecho,inicio){
 const curta=/^(?:(?:e|esta) )?(?:atualizad[oa]|verificavel|confiavel)\?$|^respeita a privacidade\?$/u;
 if(!curta.test(norm(trecho[inicio])))return false;
 for(let i=inicio-1;i>=0;i--){
  const anterior=norm(trecho[i]);
  if(/\b(?:pergunte-se|verifique|confira)\b[^.!?]*:/u.test(anterior))return true;
  if(!curta.test(anterior))break;
 }
 return false;
}
function podeSerEditorial(entry){
 const c=norm(entry.claim);
 const perguntaAberta=/^(?:qual|quais|quem|como|o que|que criterio)\b/.test(c)&&/\?$/.test(c)&&!/(?:\d|por que|depois que|desde que|mais que|mais do que|ja |aument\w*|reduz\w*|dobr\w*|cresc\w*|caus\w*|conquist\w*)/.test(c);
 return !protectedTerms.some(re=>re.test(c))&&(perguntaAberta||!/\d+%|\b(e|sao|foi|foram|oferece|possui|conquistou|recebeu|reduz|aumenta|exige|temos|somos)\b/.test(c))&&(/\?$/.test(c)||/^(consulte|veja|confira|converse|pense|observe|compare|imagine|salve|registre|revise|criar|usar|crie|use|card|tela|cena|proposta|sugestao|imagem|texto|mostrar|ilustrar)\b/.test(c)||entry.field==='titulo');
}
function entradaDeConferencia(campos){
 const integral=JSON.stringify(campos);
 if(integral.length<4000)return integral;
 const documentos={},porOrigem=new Map(),compactos={};
 for(const [campo,item] of Object.entries(campos)){
  const candidatos=item.candidatos.map(({caminho,data,mesDaPeca,...candidato})=>{
   if(!caminho&&!data&&!mesDaPeca)return candidato;
   const metadados={documento:candidato.documento,caminho,data,mesDaPeca};
   const chave=JSON.stringify(metadados);
   if(!porOrigem.has(chave)){
    const id='R'+(porOrigem.size+1);porOrigem.set(chave,id);documentos[id]=metadados;
   }
   return {...candidato,origem:porOrigem.get(chave)};
  });
  compactos[campo]={...item,candidatos};
 }
 const compacto=JSON.stringify({...compactos,documentos});
 return compacto.length<=integral.length*0.8
  ?'O atributo origem remete ao caminho e às datas na lista documentos. Avalie cada trecho e seu contexto. '+compacto
  :integral;
}
function inspect(fields,refs,infer=ask){
 const perguntasDaLista=new WeakSet();
 const entries=Object.entries(fields).flatMap(([field,text])=>units(text).map((claim,i,frases)=>{
  const entry={field,claim};
  if(perguntaDeChecagem(frases,i))perguntasDaLista.add(entry);
  return entry;
 }));
 if(!entries.length)return [];
 const spans=refs.flatMap(s=>{
  const lines=units(s.text);
  return lines.flatMap((quote,i)=>{
   const next=lines[i+1], pair=next&&quote+' '+next;
   return pair&&/\d/.test(quote)&&/\d/.test(next)&&s.text.includes(pair)
    ? [{s,quote},{s,quote:pair}] : [{s,quote}];
  });
 });
 const results=[];
 for(let start=0;start<entries.length;start+=8){
  const batch=entries.slice(start,start+8),schema={},input={};
  const choices=batch.map(({claim},i)=>{
   const key='f'+(i+1),words=tokens(claim),seen=new Set();
   const disputa=condicaoDocumentada(claim,refs);
   const literais=refs.filter(s=>s.id!=='B'&&s.type!=='cadastro de tarefa'&&s.text.includes(claim)&&acceptable(claim,s,claim)).map(s=>({s,quote:claim}));
   const options=disputa?[]:literais.length?literais.slice(0,5):spans.map(x=>({...x,score:overlap(words,tokens(x.quote))})).filter(x=>x.score&&acceptable(claim,x.s,x.quote)).sort((a,b)=>b.score-a.score).filter(x=>{if(seen.has(x.quote))return false;seen.add(x.quote);return true}).slice(0,5);
   const candidates=options.map((x,n)=>({opcao:'E'+(n+1),tipo:x.s.type,documento:x.s.title,caminho:x.s.caminho,data:x.s.data,mesDaPeca:x.s.mesDaPeca,trecho:x.quote,contextoNoParagrafo:contextoDaPassagem(x.s.text,x.quote)}));
   schema[key]={type:'string',enum:['insuficiente','editorial',...candidates.map(x=>x.opcao)]};
   input[key]={campo:batch[i].field,frase:claim,candidatos:candidates};return options;
  });
  // Sem passagem candidata nem possibilidade editorial, nenhuma escolha do modelo muda o parecer.
  const precisaDeLeitura=batch.some((entry,i)=>choices[i].length||podeSerEditorial(entry));
  const verdict=precisaDeLeitura?infer('Audite CADA frase integral em português. Escolha o trecho que sustenta tudo o que a frase diz, inclusive escopo, data, efeito e autoria. Leia o contexto no parágrafo para distinguir comparação, exemplo hipotético e ocorrência documentada. O trecho citado deve sustentar a frase integral. Uma informação que só aparece na frase vizinha exige selecionar uma passagem que a contenha. Menção de tema não basta. Use o caminho e a data para distinguir campanhas históricas de condições atuais. Um convite que dependa de uma oferta vigente precisa de evidência de que o público pode participar no período da peça. A mesma fonte histórica pode sustentar um relato sobre aquela campanha. Um convite genérico para refletir ou compartilhar uma ideia dispensa prova de uma oferta. Um briefing de pauta sustenta a orientação editorial nele descrita, não execução ou resultado. Uma conversa prova o relato, não uma certificação. Se uma oração da frase extrapolar a prova, escolha insuficiente. Editorial só para título temático, pedido, pergunta aberta ou proposta sem premissa factual. Uma pergunta sobre um critério ou uma escolha pode conter voz passiva ou verbo de ligação. Avalie se há premissa factual independente. Uma pergunta que pressupõe resultado, causalidade, autoria ou ocorrência específica exige prova. Quando o texto atribui uma conclusão a dados, a fonte precisa demonstrá-la. Nunca use editorial para disfarçar fato. Retorne uma escolha por chave. '+entradaDeConferencia(input),object(schema)):{};
  batch.forEach((entry,i)=>{
   const answer=verdict['f'+(i+1)],hit=/^E\d+$/.test(answer)&&choices[i][Number(answer.slice(1))-1];
   const conflito=condicaoDocumentada(entry.claim,refs);
   const tema=entry.field==='titulo'&&entry.claim.endsWith('?')&&refs.find(s=>s.task&&s.text.includes('Tema: '+entry.claim));
   if(tema&&!conflito){results.push({...entry,status:'sustentada',id:tema.id,quote:'Tema: '+entry.claim,uso:'título previsto no briefing'});return}
   if(conflito){results.push({...entry,status:'pendente',motivo:'A afirmação generaliza uma condição registrada em '+conflito.id+'. Confirmar sua aplicabilidade.',trechoParaConferir:conflito.trecho});return}
   if(perguntasDaLista.has(entry)){results.push({...entry,status:'editorial'});return}
   const orientaConferirFonte=/^(?:verifiquem?|confiram?|consultem?|chequem?) (?:a fonte|as fontes|a origem da informacao)(?: antes de (?:compartilhar|publicar|repassar))?[.!]?$/u;
   if(orientaConferirFonte.test(norm(entry.claim))){results.push({...entry,status:'editorial'});return}
   if(entry.field==='titulo'&&/^(?:legenda|copy|roteiro) (?:de|para) /i.test(entry.claim)&&!protectedTerms.some(re=>re.test(norm(entry.claim))))results.push({...entry,status:'editorial'});
   else if(hit)results.push({...entry,status:'sustentada',id:hit.s.id,quote:hit.quote});
   else{
    const editorial=answer==='editorial'&&podeSerEditorial(entry);
    results.push({...entry,status:editorial?'editorial':'pendente'});
   }
  });
 }
 return results;
}
function ids(checks){return [...new Set(checks.filter(x=>x.status==='sustentada').map(x=>x.id))]}
function fromTaskBrief(evidence,request){
 const doc=evidence.find(s=>s.task&&request.includes(String(s.task)));
 if(!doc)return null;
 const theme=doc.text.match(/(?:^|\s)Tema:\s*([^?!.]{8,180}\?)\s*(?:Post|Legenda|Copy):/i);
 const statement=doc.text.match(/(?:mostrando|explicando|destacando|esclarecendo) que\s+([^.!?]{16,250}[.!?])/i);
 if(!theme||!statement)return null;
 const opening=theme[1],body=statement[1][0].toLocaleUpperCase('pt-BR')+statement[1].slice(1);
 if(!acceptable(opening,doc,theme[1])||!acceptable(body,doc,statement[1])||protectedTerms.some(re=>re.test(norm(opening+' '+body))))return null;
 const fields={titulo:opening,abertura:opening,corpo:body,final:''};
 return {fields,checks:Object.entries(fields).filter(([,v])=>v).map(([field,claim])=>({field,claim,status:'sustentada',id:doc.id,quote:field==='corpo'?statement[1]:theme[1]}))};
}
function condicaoDocumentada(frase,refs){
 for(const r of refs){
  const trecho=r.condicoesRegistradas?.find(t=>require('./fidelidade.cjs').perdeuCondicao(t,frase));
  if(trecho)return {id:r.id,trecho};
 }
}
module.exports={sources,select,inspect,ids,acceptable,units,fromTaskBrief,condicaoDocumentada,contextoDaPassagem,declaraConsentimentoSempre,ambienteDivergente};
module.exports.conviteParaCampanha=conviteParaCampanha;
module.exports.termosDeBusca=tokens;

function compactarTrechosIguais(documentos,campo='trecho'){
 const primeiro=new Map(),contagens=new Map();
 for(const d of documentos)contagens.set(d.id,(contagens.get(d.id)||0)+1);
 return documentos.map(d=>{
  if(!d.id||typeof d[campo]!=='string'||d[campo].length<200)return d;
  const origem=primeiro.get(d[campo]);
  if(!origem){
   if(contagens.get(d.id)===1)primeiro.set(d[campo],d.id);
   return d;
  }
  const {[campo]:trecho,...metadados}=d;
  return {...metadados,mesmoTrechoQue:origem};
 });
}
module.exports.compactarTrechosIguais=compactarTrechosIguais;

function fontesParaComparacao(documentos,campo='trecho'){
 const fontes=compactarTrechosIguais(documentos,campo);
 const porLinha=new Map();
 for(const d of fontes){
  for(const linha of (d[campo]||'').split('\n')){
   if(linha.length>=200)porLinha.set(linha,(porLinha.get(linha)||0)+1);
  }
 }
 const indices=new Map([...porLinha].filter(([,usos])=>usos>1).map(([linha],i)=>[linha,i+1]));
 if(!indices.size)return {fontes};
 const passagensCompartilhadas=Object.fromEntries([...indices].map(([linha,i])=>[i,linha]));
 const comLinhas=fontes.map(d=>{
  if(typeof d[campo]!=='string')return d;
  const linhas=d[campo].split('\n');
  if(!linhas.some(l=>indices.has(l)))return d;
  const {[campo]:conteudo,...fonte}=d;
  return {...fonte,linhas:linhas.map(l=>indices.get(l)??l)};
 });
 const compacto={fontes:comLinhas,passagensCompartilhadas};
 return JSON.stringify(compacto).length<JSON.stringify({fontes}).length?compacto:{fontes};
}
module.exports.fontesParaComparacao=fontesParaComparacao;

module.exports.evidenciaParaConclusao=evidenciaParaConclusao;

module.exports.entradaDeConferencia=entradaDeConferencia;
