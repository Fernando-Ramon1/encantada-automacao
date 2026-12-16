const {ask,object,string}=require('../consulta-editorial.cjs');
const {medidas}=require('./medidas.cjs');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const palavrasDeLigacao=new Set(['para','uma','das','dos','que','com','por','como','sobre','mais','sua','seu','este','esta','nas','nos','pelo','pela']);
const referentes=new Set(['isso','isto','aquilo','essa','esse','esses','essas','esta','este','estas','estes','ele','ela','eles','elas']);
const tokens=s=>new Set((norm(s).match(/[a-z0-9]{3,}/g)||[]).filter(x=>!palavrasDeLigacao.has(x)));
const overlap=(a,b)=>[...a].filter(x=>b.has(x)).length;
const segmentador=new Intl.Segmenter('pt-BR',{granularity:'sentence'});
const emojiDecorativo='(?:[💚❤💙💛💜🧡🤍🖤💕💗💖💓🌬🎨🍿☕🎲💡]\\uFE0F?\\s*)';
const somenteDecoracao=new RegExp('^'+emojiDecorativo+'+$','u');
const decoracaoNasPontas=new RegExp('^'+emojiDecorativo+'+|'+emojiDecorativo+'+$','gu');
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
   const aposPerguntaCitada=/[?!][”’"']\)\s*$/u.test(anterior)&&/^\s*(?:com|e|ou|que|para|por|ao|aos)\s/u.test(segment);
   const assinatura=/^\s*[—–-]\s*\p{Lu}/u.test(segment)&&/[”’"']\s*$/u.test(anterior);
   const estrelaDepoisDaPergunta=/\?[^\S\r\n]*$/u.test(anterior)&&segment.trim()==='🌟';
   const emojiNoFim=anterior.trim()&&!/[\r\n]\s*$/u.test(anterior)&&(somenteDecoracao.test(segment.trim())||estrelaDepoisDaPergunta);
   const marcadorDeLista=/^\s*\d{1,2}[.)][ \t]+$/u.test(anterior);
   if(assinatura||continuaCitacao||emojiNoFim||marcadorDeLista||(!anterior.endsWith('\n')&&(nomeAposTitulo||numeroDoEpisodio||inicialDoNome||aposPerguntaCitada)))partes[partes.length-1]+=segment;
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
function camposComPassagem(texto,trecho){
 if(!trecho||trecho.includes('\n'))return [];
 const registros=new Map();
 for(const linha of texto.split('\n')){
  const cabecalho=/^(?:(?:Campo de redação, pode incluir direção de arte|Prévia do formulário, pode incluir instruções de montagem) · (?:([^\n]+?) · )?|Orientação de criação · )?Formulário (\d+), campo ([\w.]+)(?:, anexos (\d+(?:, \d+)*))?\s*·\s*/u.exec(linha.trimStart());
  if(!cabecalho||!linha.trimStart().slice(cabecalho[0].length).includes(trecho))continue;
  const [,peca,formulario,campo,anexos]=cabecalho;
  registros.set(JSON.stringify([formulario,campo,peca,anexos]),{formulario,campo,...(peca&&{peca}),...(anexos&&{anexos:anexos.split(', ')})});
 }
 return [...registros.values()];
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
 const publicacoes=(packet.publicacoesInformadas||[]).filter(m=>m.cliente===packet.client&&m.texto?.trim()&&m.pedido);
 let instrucao=brief;
 for(const m of publicacoes)instrucao=instrucao?.replace('\n\nConteúdo da publicação: '+m.texto,'');
 return [add('B','instrução da equipe','Pedido',instrucao),
 ...publicacoes.map((m,i)=>({...add('PUBLICACAO'+(i+1),'material informado pela equipe','Texto da publicação fornecido pela equipe',m.texto),pedidoDeOrigem:m.pedido,informadoPor:m.informadoPor,linkInformado:m.linkInformado})),
 ...(packet.dropbox?.sources||[]).map((d,i)=>({...add('D'+(i+1),d.task?'briefing de tarefa':'documento',d.title,d.excerpt),task:d.task,mesDaPeca:packet.month,caminho:d.path,data:d.date,estado:d.estado,limite:d.limite,
  transicaoDocumentada:d.transicaoDocumentada,historicoDoPedido:historicoDaTarefa(d),condicoesRegistradas:(d.formularios||[]).flatMap(f=>f.trechos.filter(t=>t.uso==='texto registrado').flatMap(t=>units(t.texto))).filter(t=>/\b(?:quando|se)\s+(?:for(?:em)?\s+)?(?:previst|necessári|aplicáv|exigid)/i.test(t))})),
 ...(packet.read_ai?.excerpts||[]).map(m=>({...add(m.key,'relato transcrito',m.title,m.text),...require('./reunioes.cjs').origemDaFala(m)})),
 ...(allowedTasks||packet.ekyte?.tasks||[]).filter(t=>t.situation!==40&&!divergentes.has(String(t.id))).map(t=>add('T'+t.id,'cadastro de tarefa',t.title,t.title)),
 ...(relatorio?.id&&linhas.length?[{id:'R'+relatorio.id,type:'métrica',title:'Reportei · '+plataformas.join(', '),text:linhas.join('\n'),plataformas}]:[])].filter(s=>s.text&&!divergentes.has(String(s.task)));
}
function select(refs,brief,limit=8){
 const query=tokens(brief),briefNormalizado=norm(brief);
 const numerosCitados=require('./tarefas-citadas.cjs').tarefasCitadas(brief);
 const fontesCitadas=new Set(brief.match(/\bT?\d+(?:#\d+)?\b/gu)||[]);
 const ordenadas=refs.map((s,i)=>({s,i,score:overlap(query,tokens(s.title))*3+overlap(query,tokens(s.text))+(s.task&&numerosCitados.has(String(s.task))?30:0)+(s.id.startsWith('T')&&(fontesCitadas.has(s.id)||fontesCitadas.has(s.id.slice(1)))?15:0)+(s.type!=='métrica'&&s.title&&briefNormalizado.includes(norm(s.title.replace(/\.[^.]+$/,'')))?14:0)}))
 .filter(o=>o.score>0&&o.s.id!=='B').sort((a,b)=>b.score-a.score||a.i-b.i).map(o=>o.s);
 const contextos=require('./fontes.cjs').termosDoAssunto(brief,true);
 const porContexto=contextos.map(t=>{
  const termos=norm(t)==='varejo'?['varejo','lojas','loja']:[norm(t)];
  const temTermo=s=>termos.some(k=>(' '+norm(s).replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+k+' '));
  return ordenadas.find(s=>s.type==='documento'&&units(s.text).some(l=>l.length>=65&&temTermo(l)))||
   ordenadas.find(s=>s.type!=='cadastro de tarefa'&&temTermo(s.title));
 }).filter(Boolean);
 const explicitas=ordenadas.filter(s=>s.task&&numerosCitados.has(String(s.task)));
 const seen=new Set();
 const fornecidas=refs.filter(s=>s.type==='material informado pela equipe'&&s.linkInformado&&brief.includes(s.linkInformado));
 return [...fornecidas,...explicitas,...porContexto,...ordenadas].filter(s=>{if(seen.has(s.id))return false;seen.add(s.id);return true}).slice(0,limit);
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
function motivoIndividualDaEscolha(frase){
 const t=norm(frase).trim().replace(/^formulario \d+, campo \d+\s*·\s*/u,'');
 const partes=/^(?:(?:a|o) (?:pessoa|candidat[oa]|profissional)|el[ae]) foi (?:selecionad[oa]|escolhid[oa]) (?:porque|por ter|por demonstrar|devido a)\b/u.exec(t);
 const justificativa=/^(?:a pessoa|[oa] (?:candidat[oa]|profissional)) (?:selecionad[oa]|escolhid[oa]) foi (?:[oa] que|aquel[ae] (?:que|cuj[oa]s?)|quem|[oa] de maior)\b/u.test(t);
 if((!partes&&!justificativa)||t.endsWith('?'))return '';
 return t.replace(/\bselecionad([oa])\b/u,'escolhid$1').replace(/[.!]$/u,'').trim();
}
function afirmaAusenciaDeRegistro(texto){
 const frase=norm(texto).trim();
 return /^(?:nao (?:ha|existe[m]?)|inexiste[m]?) (?:um[a]? |qualquer |nenhum[a]? )?(?:registro|documento)s?\b/u.test(frase)&&
  /\b(?:motivo|razao|criterio|justificativa|decisao|escolha)\b/u.test(frase.split(/[;.!?]/u)[0])&&!frase.endsWith('?');
}
function evidenciaParaConclusao(claim,quote){
 const t=norm(claim).trim();
 if(afirmaAusenciaDeRegistro(claim)&&!units(quote).some(afirmaAusenciaDeRegistro))return false;
 const motivo=motivoIndividualDaEscolha(claim);
 if(motivo)return units(quote).some(f=>motivoIndividualDaEscolha(f)===motivo);
 const alocacao=/\b(?:oportunidades?|projetos?)\b/u;
 const indicacoes=s=>/\b(?:considerad[oa]s?|indicad[oa]s?|cogitad[oa]s?|indicac(?:ao|oes)|candidaturas?)\b/u.test(s);
 const gruposDiferentes=s=>indicacoes(s)&&/\b(?:diferentes?|discrepancia|divergencia)\b/u.test(s)&&alocacao.test(s);
 const criterios=/\b(?:criterios?|justificativas?|motivos?)\b/u;
 // Uma orientação para comparar listas pode ser editorial. A afirmação
 // de que essa comparação verifica o critério exige uma fonte sobre o método.
 const metodo=/\b(?:comparacao|analise|confronto|comparar|confrontar|(?:o que muda|diferenca) entre (?:(?:esses|os|ambos os) )?(?:dois )?grupos)\b/u;
 const testaCriterio=/\b(?:(?:revela|indica|mostra|permite (?:verificar|conferir|avaliar)) se|(?:pode (?:revelar|mostrar|indicar)|revela|indica|mostra) (?:o |os |qual (?:foi )?o )?criterios?)\b/u;
 if(metodo.test(t)&&criterios.test(t)&&testaCriterio.test(t)&&!t.endsWith('?')){
  return units(quote).some(frase=>{
   const q=norm(frase).trim();
   return !q.endsWith('?')&&metodo.test(q)&&criterios.test(q)&&
    /\b(?:escolh\w*|selecion\w*|seleca\w*|distribu\w*|atribui\w*|decisao)\b/u.test(q)&&
    /\b(?:permite|possibilita|revela[r]?|mostra[r]?|indica[r]?|serve para)\b/u.test(q)&&
    !/\b(?:nao|nem)\s+(?:\w+\s+){0,2}(?:permite|possibilita|revela[r]?|mostra[r]?|indica[r]?|serve)\b/u.test(q);
  });
 }
 const investigaDiferenca=/\b(?:verifi\w*|confir\w*|investig\w*|observ\w*|examin\w*) se\b/u.test(t);
 const relataDiferenca=!investigaDiferenca&&gruposDiferentes(t)&&/\b(?:sao diferentes|foram diferentes|revelando uma discrepancia|houve (?:uma )?divergencia)\b/u.test(t);
 const concluiSobreCriterio=/\b(?:mostra|indica|revela|comprova|demonstra)m? que (?:o|os) criterios?\b/u.test(t);
 if((relataDiferenca||concluiSobreCriterio)&&!t.endsWith('?')){
  // Perguntar sobre as duas etapas ou instruir o leitor a compará-las não documenta o resultado.
  const observacoes=units(quote).map(norm).filter(q=>!q.trim().endsWith('?')&&!/^(?:(?:rh e gestores|objetivo)\s*[:,]\s*)?(?:comparar|comparem?|investigar|investiguem?|verificar se|verifiquem? se)\b/u.test(q.trim()));
  if(!observacoes.some(q=>relataDiferenca?indicacoes(q)&&alocacao.test(q)&&/\b(?:receb\w*|escolhid\w*|atribui\w*|designad\w*)\b/u.test(q):criterios.test(q)))return false;
 }
 const leitura=/^(?:(?:ess[ae]s?|est[ae]s?|[oa]s?) )?(?:disparidades?|diferencas?|percentuais|percentual|numeros?|dados?|resultados?) (?:mostram?|demonstram?|comprovam?|provam?|indicam?|revelam?)\s+/u.exec(t);
 const afirmacao=leitura?t.slice(leitura[0].length):t;
 const desigual=/\b(?:desigua\w*|inequitativ\w*|inequidad\w*|nao\b[^.!?;]{0,45}\b(?:equidade|equitativ\w*|igual\w*|neutr[ao]s?))\b/u;
 const acessoMedido=/\b(?:acesso|distribuicao) desigual (?:a|de|aos?|dos?|das?) (?:projetos?|oportunidades?)\b/u.test(t)&&
  /\b(?:usando|com base (?:em|nos)|segundo) (?:os )?(?:dados|percentuais|numeros)\b/u.test(t)&&
  !/\b(?:se (?:ha|houve|existe)|hipotese de|possibilidade de|possivel|eventual) (?:um[a]? )?(?:acesso|distribuicao) desigual\b/u.test(t);
 const conclusao=acessoMedido||leitura&&(/^que\s|^(?:(?:a|uma) )?(?:desigualdade|distribuicao desigual)\b/u.test(afirmacao)||(alocacao.test(afirmacao)&&desigual.test(afirmacao)));
 const vinculo=/\b(?:ligad[oa]s?|associad[oa]s?|relacionad[oa]s?) (?:a |ao |com )|\b(?:se baseia[m]?|basead[oa]s?|depende[m]?|determinad[oa]s?)\s+(?:n[oa]s?|de|d[oa]s?|por|pel[oa]s?)\b/u;
 const recorteRacial=/\b(?:raca|racial|raciais|cor da pele)\b/u;
 const relacaoRacial=alocacao.test(t)&&vinculo.test(t)&&recorteRacial.test(t);
 if((!conclusao&&!relacaoRacial)||t.endsWith('?'))return true;
 return units(quote).some(frase=>{
  const q=norm(frase).replace(/^formulario \d+, campo \d+\s*·\s*/u,'').trim();
  if(acessoMedido&&/^(?:(?:objetivo|orientacao|proposta)\s*:\s*)?(?:discutir|investigar|verificar se|avaliar se)\b/u.test(q))return false;
  if(q.endsWith('?')||/^(?:(?:objetivo|finalidade|orientacao)(?: da (?:pauta|peca))?\s*:\s*)?(?:conduzir|orientar|estimular|incentivar|convidar|sensibilizar|levar|vale (?:olhar|conferir|investigar))\s/u.test(q))return false;
  if(relacaoRacial){
   if(!alocacao.test(q)||!recorteRacial.test(q)||!vinculo.test(q))return false;
   const negacaoDoVinculo=/\bnao (?:esta|estao|estava|estavam|foi|foram|se baseia[m]?|depende[m]?)\b/u;
   if(negacaoDoVinculo.test(q)!==negacaoDoVinculo.test(t))return false;
   const negaFatorRacial=s=>s.split(/[,;.!?]|\b(?:mas|porem|enquanto)\b/u).some(parte=>/\bnao\b/u.test(parte)&&recorteRacial.test(parte));
   if(negaFatorRacial(q)!==negaFatorRacial(t))return false;
   if(['desempenho','potencial'].some(p=>t.includes(p)&&!q.includes(p)))return false;
  }
  if(!alocacao.test(afirmacao)||!desigual.test(afirmacao))return true;
  // Uma estatística de composição da liderança não mede a distribuição de oportunidades.
  if(!alocacao.test(q)||/\b(?:nao (?:demonstra|comprova|permite concluir|houve|ha|existe|foi (?:observada|identificada|registrada))|sem (?:evidencia de|desigualdade))\b/u.test(q))return false;
  // A composição de quem recebeu projetos não informa a taxa de acesso de cada grupo.
  if(acessoMedido&&/\bacesso desigual\b/u.test(t)&&!(/\bacesso\b/u.test(q)&&(desigual.test(q)||/\b(?:maior|menor|mais|menos) acesso\b/u.test(q)))){
   const taxas=[...q.matchAll(/\b(\d+(?:[,.]\d+)?)\s*%\s+d(?:os?|as?)\s+([^,;.]{2,70}?)\s+(?:receberam|assumiram|obtiveram)\s+(?:os?\s+|as?\s+)?(?:projetos?|oportunidades?)\b/gu)];
   return new Set(taxas.map(m=>Number(m[1].replace(',','.')))).size>=2&&new Set(taxas.map(m=>m[2])).size>=2;
  }
  const percentuais=[...q.matchAll(/\b(\d+(?:[,.]\d+)?)\s*%/gu)].map(m=>Number(m[1].replace(',','.')));
  const contagens=[...q.matchAll(/\b(\d+)\s+(?:dos?\s+|das?\s+)?(?:projetos?|oportunidades?)\b/gu)].map(m=>Number(m[1]));
  return desigual.test(q)||/\b(?:mais|menos|maior|menor)\s+(?:acesso|oportunidades?|projetos?|participacao)\b/u.test(q)||
   (/\b(?:receb\w+|atribuid\w+|assum\w+|distribuid\w+)\b/u.test(q)&&(new Set(percentuais).size>=2||new Set(contagens).size>=2));
 });
}
const linkDoPerfil=/\blink (?:n[ao]|d[ao]) (?:bio(?:grafia)?|perfil)\b/u;
const conteudosDoLink=[
 /\be[- ]?books?\b/u,
 /\b(?:inspirac(?:ao|oes)|portfolio|galeria|projetos? (?:reais|realizados|executados))\b/u,
 /\b(?:inscric(?:ao|oes)|inscreva[- ]se|matricula)\b/u,
 /\b(?:catalogo|catalogos)\b/u
];
function destinosDoPerfil(texto){
 const trechos=norm(texto).split(/[.;!?\n]|,?\s+(?:mas|enquanto|porem)\s+/u);
 const vinculados=trechos.filter(t=>linkDoPerfil.test(t)&&! /\b(?:nao|sem|verifi(?:que|car) se|confir(?:a|me) se)\b/u.test(t));
 return conteudosDoLink.filter(re=>vinculados.some(t=>re.test(t)));
}
function vinculosDoDocumento(frase,comoEvidencia=false){
 const f=norm(frase);
 if(f.trimEnd().endsWith('?')||!/\b(?:documento|registro|arquivo|formulario|relatorio|planilha)s?\b/u.test(f))return;
 const relacao=/\b(?:vinculad[oa]s?|associad[oa]s?|relacionad[oa]s?|indexad[oa]s?|organizad[oa]s?)\s+(?:a|ao|aos|as|com|por|pelo|pela|pelos|pelas)\s+/u.exec(f)
  ||(comoEvidencia&&/\b(?:contem|inclui|incluem|registra[m]?|identifica[m]?)\s+/u.exec(f));
 if(!relacao)return;
 const alvo=f.slice(relacao.index+relacao[0].length);
 const grupos=[/\b(?:nomes?|titulos?|identificadores?) d[oe]s? projetos?\b/u,/\b(?:periodos?|datas?)\b/u,/\b(?:justificativas?|motivos?|razoes|razao)\b/u];
 const vinculos=grupos.flatMap((padrao,i)=>padrao.test(alvo)?[i]:[]);
 return vinculos.length?{vinculos,negado:/\b(?:nao|nunca)\b[^,.;!?]*$/u.test(f.slice(0,relacao.index))}:undefined;
}
function comprovaLocalDoRegistro(claim,quote){
 const texto=norm(claim);
 const relacao=vinculosDoDocumento(claim);
 if(relacao&&!relacao.vinculos.every(v=>units(quote).some(f=>{
  const fonte=vinculosDoDocumento(f,true);
  return fonte?.negado===relacao.negado&&fonte.vinculos.includes(v);
 })))return false;
 const obrigacao=/\b(?:deve[m]?|precisa[m]?) (?:estar|ser) (?:registrad|documentad|formalizad)[oa]s?\s+(?:em|n[oa]s?)\s+/u;
 const destino=obrigacao.exec(texto);
 if(!destino||texto.trimEnd().endsWith('?'))return true;
 const termos=s=>(s.match(/[a-z]{3,}/gu)||[]).filter(t=>!['nos','nas','dos','das','uma','uns','umas'].includes(t)).map(t=>t.replace(/s$/u,''));
 const locais=termos(texto.slice(destino.index+destino[0].length).split(/[.!?;:]/u,1)[0]);
 return units(quote).some(frase=>{
  const f=norm(frase);
  if(f.endsWith('?')||/\bnao (?:devem?|precisam?|e obrigatori[oa]|exigem?|registrem?|documentem?|formalizem?)\b/u.test(f))return false;
  if(/\b(?:decisao|escolha)\b/u.test(texto.slice(0,destino.index))&&!/\b(?:decisao|decisoes|escolha[s]?|escolhid[oa]s?|selecao)\b/u.test(f))return false;
  if(!/\b(?:devem?|precisam?|obrigatori[oa]s?|exigem?|registrem?|documentem?|formalizem?)\b/u.test(f)||!/\b(?:registr|document|formaliz)[a-z]+\b/u.test(f))return false;
  const palavras=new Set(termos(f));
  return locais.every(t=>palavras.has(t));
 });
}
function relacaoAfirmadaEntreCriterios(frase){
 const t=norm(frase).trim();
 if(t.endsWith('?')||!/^o criterio\b/u.test(t))return;
 const etapas=/\b(?:indicacao|consideracao|nomeacao)\b/u.test(t)&&/\b(?:selecao|escolha|atribuicao)\b/u.test(t);
 if(!etapas)return;
 const relacao=/\b(nao )?(?:e|era|foi) (o mesmo|igual|diferente|distinto)\b/u.exec(t);
 if(!relacao)return;
 const igualdade=['o mesmo','igual'].includes(relacao[2]);
 return igualdade!==Boolean(relacao[1])?'igual':'diferente';
}
function mesDoIndicadorCompativel(frase,trecho){
 const percentual=/\d+(?:[.,]\d+)?\s*%/u;
 if(!percentual.test(frase))return true;
 const antes=norm(frase).split(percentual,1)[0];
 const data=/^(?:no brasil,\s*)?em (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})\s*[:,]/u.exec(antes.trimStart());
 if(!data||/\b(?:publicad[oa]|divulgad[oa]|publicou|divulgou)\b/u.test(antes))return true;
 const periodo=new RegExp('(?:^|\\bem |\\bno mes de |\\bcompetencia (?:de )?)'+data[1]+' de '+data[2]+'\\b','u');
 const valores=s=>(s.match(/\d+(?:[.,]\d+)?\s*%/gu)||[]).map(v=>v.replace(/\s+/gu,'').replace('.',','));
 const usados=valores(frase);
 return units(trecho).some(s=>periodo.test(norm(s))&&valores(s).some(v=>usados.includes(v))&&
  !/\b(?:publicad[oa]|divulgad[oa]) em\b/u.test(norm(s)));
}
function documentosIndicados(frase){
 const titulos=[];
 const indicacao=/\b(?:(?:consultem?|confiram?|verifiquem?|vejam?|acessem?|leiam?|abram?)\s+(?:[oa]\s+)?|(?:consta|(?:está|foi|fica)\s+(?:registrad[oa]|documentad[oa]|descrit[oa]))\s+n[oa]\s+)(?:anexo|documento|relatório|formulário|manual|planilha|arquivo)\s+["'“‘]([^"'”’\n]{2,180})["'”’]/giu;
 for(const m of frase.matchAll(indicacao))titulos.push(norm(m[1]).replace(/\s+/gu,' ').trim());
 return titulos;
}
function acceptable(claim,source,quote){
 if(!quote||!source.text.includes(quote)||!evidenciaParaConclusao(claim,quote))return false;
 if(quote.includes(claim)&&claim){
  // A mesma redação pode aparecer primeiro como exemplo recusado e depois
  // em um registro independente. Examine o contexto da citação escolhida.
  const restricao=/(?:\b(?:frase|redacao|texto|exemplo) (?:a evitar|a retirar|rejeitad[oa])|\b(?:nao|evite) (?:afirmar|dizer|escrever|usar)|\bnao (?:afirme|diga|escreva|use))\s*:\s*[“‘"']?\s*$/iu;
  let inicio=source.text.indexOf(quote),permitida=false;
  while(inicio>=0){
   const pos=inicio+quote.indexOf(claim);
   if(!restricao.test(norm(source.text.slice(Math.max(0,pos-120),pos)))){permitida=true;break}
   inicio=source.text.indexOf(quote,inicio+quote.length);
  }
  if(!permitida)return false;
 }
 const motivo=motivoIndividualDaEscolha(claim);
 if(motivo&&!units(source.text).some(f=>motivoIndividualDaEscolha(f)===motivo))return false;
 const citados=documentosIndicados(claim);
 // Só o trecho candidato e a identidade do próprio documento comprovam o
 // nome indicado. Arquivos mencionados em outra ficha podem ser de outra obra.
 if(citados.length){
  const origem=norm([quote,source.title,source.caminho?.split('/').at(-1)].filter(Boolean).join('\n')).replace(/\s+/gu,' ');
  if(citados.some(titulo=>!origem.includes(titulo)))return false;
 }
 const passagem=quote.trim().replace(/^Formulário \d+, campo \d+ ·\s*/iu,'').replace(/^Tema:\s*/iu,'');
 // A pergunta documenta o tema editorial. Uma resposta sobre o que ocorreu
 // precisa de outra passagem que registre o resultado da investigação.
 if(/^(?:como|quem|onde|quando|por que|qual|quais|o que)\b[^.!?\n]+\?$/iu.test(passagem)&&
    !claim.trim().endsWith('?'))return false;
 if(/^retome a demanda \d+ no acervo\.?$/iu.test(passagem)&&claim.trim()!==passagem)return false;
 if(!mesDoIndicadorCompativel(claim,quote))return false;
 const relacao=relacaoAfirmadaEntreCriterios(claim);
 if(relacao){
  const afirmacoes=units(quote).filter(f=>relacaoAfirmadaEntreCriterios(f)===relacao);
  if(!afirmacoes.length)return false;
  const passagens=units(source.text);
  const sustenta=passagens.some(p=>afirmacoes.some(f=>p.includes(f))&&relacaoAfirmadaEntreCriterios(p)===relacao);
  if(!sustenta)return false;
 }
 if(!comprovaLocalDoRegistro(claim,quote))return false;
 const moradia=/\b(?:[Cc]asa|[Ll]ar|[Rr]esidência|[Aa]partamento)\s+d(?:os|as|a família)\s+(\p{Lu}[\p{L}-]+(?:\s+\p{Lu}[\p{L}-]+)*)(?![\p{L}-])/u.exec(claim);
 if(moradia){
  const nome=norm(moradia[1]);
  const vinculo=new RegExp('\\b(?:casa|residencia|lar|apartamento) d(?:os|as|a familia) '+nome+'\\b|\\b(?:a familia '+nome+'|os '+nome+'|as '+nome+') (?:mora|vive|reside)(?:m)?\\b','u');
  if(!vinculo.test(norm(quote)))return false;
 }
 const destinos=destinosDoPerfil(claim);
 if(destinos.length){
  const documentados=destinosDoPerfil(quote);
  if(!destinos.every(re=>documentados.includes(re)))return false;
 }
 if(trocaAmbienteDaAplicacao(claim,quote,source))return false;
 // Uma inspeção pode acontecer sem que o resultado seja documentado.
 if(/\b(?:inspeciona\w*|inspecao|reprova\w*|testa\w*|verific\w*|confer\w*)\b[^.!?;]{0,90}\b(?:com registro|com documentacao|com emissao de (?:um )?(?:laudo|relatorio))\b/u.test(norm(claim))&&
    !/\b(?:registr\w*|document\w*|laudos?|relatorios?|protocol\w*|anot\w*|formaliz\w*|ficha(?:s)? de (?:inspecao|controle))\b/u.test(norm(quote)))return false;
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
 if(source.task&&String(source.estado)==='40'){
  const frase=norm(claim).trim();
  const anunciaAgenda=/^(?:no dia |em )?\d{1,2}(?: de (?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)|\/\d{2})\b[^.!?]{0,110}?\b(?:recebe|recebera|apresenta|apresentara|sedia|sediara|acontece)\b/u;
  if(anunciaAgenda.test(frase)&&/\b(?:evento|show|concerto|espetaculo|banda|palestra|encontro|seminario|festival|programacao)\b/u.test(norm(source.text)))return false;
  if(/\b(?:publicad|veiculad|aprovad|confirmad|executad|realizad|entregue|aconteceu|ocorreu|acontecera|ocorrera)\w*/u.test(norm(claim)))return false;
  if(conviteDeEventoAtual(frase))return false;
 }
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
 if(fidelidade.garantiaSemResultadoDocumentado(antes+quote+depois,claim))return false;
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
 const termos=tokens(c),termosDaCitacao=tokens(q);
 if(referentes.has(c.match(/^[a-z]+/u)?.[0])&&termos.size>1){
  for(const p of referentes)termos.delete(p);
 }
 if(!overlap(termos,termosDaCitacao))return false;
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
function conviteDeEventoAtual(texto){
 const convite=/(?:^|[,.!?;:]\s*|\be\s+)(?:(?:garanta|reserve)(?:m)? (?:ja )?(?:o |a )?(?:seu|sua) (?:lugar|vaga)|(?:as |ha |restam )?(?:ultimas )?vagas (?:(?:sao|estao) )?(?:limitadas|abertas|disponiveis)|(?:as )?inscricoes (?:(?:estao|seguem) )?abertas)\b/u;
 return units(texto).some(t=>{
  const frase=norm(t).trim(),m=convite.exec(frase);
  if(!m)return false;
  const prefixo=frase.slice(0,m.index+m[0].search(/(?:garanta|reserve|vagas|inscricoes)/u));
  return !/\b(?:mencionava|informava|anunciava|dizia|convidava|lia-se|constava)\b[^.!?]{0,90}$/u.test(prefixo);
 });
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
 const c=norm(entry.claim)
  .replace(/^\s*\d{1,2}[.)]\s+/u,'')
  .replace(/\?\s*🌟$/u,'?').replace(decoracaoNasPontas,'').trim()
  .replace(/^(?:👉[\uFE0F\u{1F3FB}-\u{1F3FF}]?\s*)?respond(?:a|am)\s*:\s*(?=[^?!]*\?$)/u,'');
 if(destinosDoPerfil(c).length||documentosIndicados(entry.claim).length)return false;
 const perguntaAberta=/^(?:qual|quais|quem|como|o que|que criterio)\b/.test(c)&&/\?$/.test(c)&&!/(?:\d|por que|depois que|desde que|mais que|mais do que|ja |aument\w*|reduz\w*|dobr\w*|cresc\w*|caus\w*|conquist\w*)/.test(c);
 return !protectedTerms.some(re=>re.test(c))&&(perguntaAberta||!/\d+%|\b(e|sao|foi|foram|oferece|possui|conquistou|recebeu|reduz|aumenta|exige|temos|somos)\b/.test(c))&&(/\?$/.test(c)||/^(consulte|veja|confira|converse|pense|observe|compare|imagine|salve|registre|revise|criar|usar|crie|use|card|tela|cena|proposta|sugestao|imagem|texto|mostrar|ilustrar)\b/.test(c)||entry.field==='titulo');
}
function entradaDeConferencia(campos,indexarPassagens=false){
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
 const porDocumento=compacto.length<=integral.length*0.8
  ?'O atributo origem remete ao caminho e às datas na lista documentos. Avalie cada trecho e seu contexto. '+compacto
  :integral;
 if(!indexarPassagens)return porDocumento;
 // A mesma passagem pode ser candidata para várias frases. A escolha E continua local a cada frase.
 const repetidas=new Map(),passagens={};
 for(const item of Object.values(campos))for(const {opcao,...c} of item.candidatos){
  const chave=JSON.stringify(c);
  repetidas.set(chave,(repetidas.get(chave)||0)+1);
 }
 const porChave=new Map(),comPassagens={};
 for(const [k,item] of Object.entries(campos)){
  const candidatos=item.candidatos.map(({opcao,...c})=>{
   const chave=JSON.stringify(c);
   if(repetidas.get(chave)<2)return {opcao,...c};
   if(!porChave.has(chave)){
    const id='P'+(porChave.size+1);porChave.set(chave,id);passagens[id]=c;
   }
   return {opcao,passagem:porChave.get(chave)};
  });
  comPassagens[k]={...item,candidatos};
 }
 const comIndice='Cada opção E vale somente para sua frase. Quando houver passagem P, leia o registro completo em passagens. '+JSON.stringify({...comPassagens,passagens});
 return comIndice.length<=porDocumento.length*0.8?comIndice:porDocumento;
}
function inspect(fields,refs,infer=(prompt,schema)=>ask(prompt,schema,{papel:'Conferência editorial automática'})){
 const perguntasDaLista=new WeakSet();
 const introducoesDeResultado=new WeakSet();
 const contextoNaPeca=new WeakMap();
 const fragmentosExpressivos=new WeakMap();
 const entries=Object.entries(fields).flatMap(([field,text])=>units(text).map((claim,i,frases)=>{
  const entry={field,claim};
  const imagemComSujeito=/^(?:a luz|a música|a arte|a dança) é (?:presença|força|coragem|inspiração|memória|afeto|expressão)[.!]$/iu;
  if(/^story\d+$/u.test(field)&&imagemComSujeito.test(claim)){
   fragmentosExpressivos.set(entry,claim);
  }else if(/^story\d+$/u.test(field)&&/^É (?:presença|força|coragem|inspiração|memória|afeto|expressão)[.!]$/iu.test(claim)){
   const anteriores=frases.slice(Math.max(0,i-2),i);
   if((imagemComSujeito.test(anteriores.at(-1)||'')||anteriores.some(f=>/\bnão é (?:só|apenas)\s/iu.test(f)))&&text.includes([...anteriores,claim].join(' ')))
    fragmentosExpressivos.set(entry,anteriores.join(' '));
  }
  if(perguntaDeChecagem(frases,i))perguntasDaLista.add(entry);
  if(/^O resultado\?$/iu.test(claim)&&i>0&&frases[i+1]&&text.includes(claim+' '+frases[i+1]))introducoesDeResultado.add(entry);
  if(i>1&&/^O resultado\?$/iu.test(frases[i-1])&&text.includes(frases[i-1]+' '+claim)){
   contextoNaPeca.set(entry,frases.slice(i-2,i).join(' ').slice(-500));
  }
   if(!contextoNaPeca.has(entry)&&i>0&&/^(?:isso|isto|aquilo|ess[ea]s?|est[ea]s?|el[ea]s?)\b/iu.test(claim)){
   contextoNaPeca.set(entry,frases[i-1].slice(-500));
  }
  return entry;
 }));
 if(!entries.length)return [];
 const pedido=refs.find(s=>s.id==='B');
 const tarefasDoPedido=require('./tarefas-citadas.cjs').tarefasCitadas(pedido?.text);
 const encerramentos=new Map();
 for(const s of refs.filter(s=>s.type==='briefing de tarefa'&&tarefasDoPedido.has(String(s.task)))){
  for(const m of s.text.matchAll(/(?:^|[.!?]\s+|\n\s*)((?:encerrar|fechar|finalizar)(?:\s+com)?\s*:\s*(?:“([^”\n]+)”|"([^"\n]+)"))/giu)){
   encerramentos.set(m[2]||m[3],{id:s.id,tarefa:s.task,trecho:m[1]});
  }
 }
 const spans=refs.flatMap(s=>{
  const lines=units(s.text);
  return lines.flatMap((quote,i)=>{
   const next=lines[i+1], pair=next&&quote+' '+next;
   const creditoComElaboracao=next&&/^fonte\s*:/iu.test(quote)&&/^elaboração\s*:/iu.test(next);
   return pair&&((/\d/.test(quote)&&/\d/.test(next))||creditoComElaboracao)&&s.text.includes(pair)
    ? [{s,quote},{s,quote:pair}] : [{s,quote}];
  });
 });
 const results=[];
 for(let start=0;start<entries.length;start+=8){
  const batch=entries.slice(start,start+8),schema={},input={};
  const resolvidas=batch.map(entry=>{
   if(/^(?:story|lamina)\d+$/u.test(entry.field)&&/^voc[eê] sabia\?$/iu.test(entry.claim.trim()))
    return {...entry,status:'editorial',motivo:'Pergunta de abertura. A afirmação seguinte tem conferência própria.'};
   const conflito=condicaoDocumentada(entry.claim,refs);
   if(conflito)return {...entry,status:'pendente',motivo:'A afirmação generaliza uma condição registrada em '+conflito.id+'. Confirmar sua aplicabilidade.',trechoParaConferir:conflito.trecho};
   if(require('../../comparacao-do-formulario.cjs').pedeConsultaAoRegistro(entry.claim))return {...entry,status:'editorial',motivo:'Orientação para consultar o registro da decisão, sem atribuir um critério à escolha.'};
   const tema=entry.field==='titulo'&&entry.claim.endsWith('?')&&refs.find(s=>s.task&&s.text.includes('Tema: '+entry.claim));
   if(tema)return {...entry,status:'sustentada',id:tema.id,quote:'Tema: '+entry.claim,uso:'título previsto no briefing'};
   const orientaConferirFonte=/^(?:verifiquem?|confiram?|consultem?|chequem?) (?:a fonte|as fontes|a origem da informacao)(?: antes de (?:compartilhar|publicar|repassar))?[.!]?$/u;
   const perguntaPelaDocumentacao=/^(?:verifiquem?|confiram?|chequem?) se (?:ha|existe) (?:evidencia documentada|registro|documentacao)(?: (?:sobre|d[oa]) (?:o |a )?(?:processo|decisao|escolha)(?: e sua (?:justificativa|base logica))?)?[.!]?$/u;
   if(perguntaPelaDocumentacao.test(norm(entry.claim).trim()))return {...entry,status:'editorial',motivo:'Pede ao leitor que verifique se há documentação e deixa o resultado em aberto.'};
   if(introducoesDeResultado.has(entry)||perguntasDaLista.has(entry)||/^como\?$/iu.test(entry.claim.trim())||orientaConferirFonte.test(norm(entry.claim)))return {...entry,status:'editorial'};
  });
  const choices=batch.map(({claim,field},i)=>{
   if(resolvidas[i])return [];
   const key='f'+(i+1),words=tokens(claim),seen=new Set();
   // A pauta descreve o que a equipe pretende gravar. Não documenta uma experiência do depoente.
   const relato=/^fala\d+$/u.test(field)&&!claim.endsWith('?')&&/\b(?:eu (?:tinha|via|vivia|decidi|comecei|percebi)|vi|vimos|fundamos|tínhamos|acreditamos|queríamos)\b/iu.test(claim);
   const pauta=/^(?:roteiro de (?:v[ií]deos?|gravação)\s*[-·|]|(?:v[ií]deo|cena|reel)\s*\d+\s*[:·-]\s*(?:depoimento\b|(?:[\p{L}'’-]+\s+){0,4}(?:pedir|fazer|gravar|mostrar|pontuar|filmar)\b))/iu;
   const literais=refs.filter(s=>s.id!=='B'&&s.type!=='cadastro de tarefa'&&s.text.includes(claim)&&acceptable(claim,s,claim)&&
    (!relato||units(s.text).some(frase=>frase.includes(claim)&&!pauta.test(frase)))).map(s=>({s,quote:claim}));
   const options=literais.length?literais.slice(0,5):spans.map(x=>({...x,score:overlap(words,tokens(x.quote))})).filter(x=>x.score&&!(relato&&pauta.test(x.quote))&&acceptable(claim,x.s,x.quote)).sort((a,b)=>b.score-a.score).filter(x=>{
    const chave=x.s.type==='relato transcrito'?JSON.stringify([x.s.id,x.quote]):x.quote;
    if(seen.has(chave))return false;
    seen.add(chave);return true;
   }).slice(0,5);
   if(!options.length&&documentosIndicados(claim).length){
    resolvidas[i]={...batch[i],status:'pendente',refazerPelaFonte:true,motivo:'Falta uma passagem que sustente a indicação desse documento e o conteúdo atribuído a ele. Refaça a orientação sem inventar um arquivo para o leitor consultar.'};
    return [];
   }
   if(relato&&!options.length&&spans.some(x=>pauta.test(x.quote)&&overlap(words,tokens(x.quote)))){
    resolvidas[i]={...batch[i],status:'pendente',motivo:'A pauta descreve o que gravar. Falta um registro que sustente a fala atribuída à pessoa.'};
    return [];
   }
   if(!options.length&&!podeSerEditorial(batch[i])&&!fragmentosExpressivos.has(batch[i])){
    // Sem candidato, a única resposta possível para esta afirmação é pendente.
    // O tratamento específico de títulos editoriais continua na leitura da saída.
    return [];
   }
   const candidates=options.map((x,n)=>({opcao:'E'+(n+1),fonte:x.s.id,tipo:x.s.type,documento:x.s.title,caminho:x.s.caminho,data:x.s.data,mesDaPeca:x.s.mesDaPeca,trecho:x.quote,contextoNoParagrafo:contextoDaPassagem(x.s.text,x.quote),
    ...(x.s.type==='relato transcrito'&&{reuniao:x.s.reuniao,dataDaReuniao:x.s.dataDaReuniao,segundoDaFala:x.s.segundoDaFala,identificacaoNaTranscricao:x.s.falante||'Sem identificação'})}));
   schema[key]={type:'string',enum:['insuficiente',fragmentosExpressivos.has(batch[i])?'imagem poética sem fato verificável':'editorial',...candidates.map(x=>x.opcao)]};
   const anterior=fragmentosExpressivos.get(batch[i])||contextoNaPeca.get(batch[i]);
   const encerramento=batch[i].field==='final'?encerramentos.get(claim):undefined;
   if(encerramento&&!protectedTerms.some(re=>re.test(norm(claim)))&&!/\d|\b(?:garant\w*|assegur\w*|previne|reduz|aumenta|cura|recupera|mais segur[oa]|comprovad\w*)\b/iu.test(claim)){
    schema[key].enum.push('redação pedida sem afirmação verificável');
   }
   input[key]={campo:batch[i].field,frase:claim,...(anterior?{fraseAnteriorDaPecaParaIdentificarOReferente:anterior}:{}),...(encerramento&&{redacaoSolicitadaNoBriefing:encerramento,avaliar:'O briefing comprova o pedido desta redação. Julgue separadamente qualquer afirmação factual ou promessa contida nela.'}),candidatos:candidates};return options;
  });
  // Sem passagem candidata nem possibilidade editorial, nenhuma escolha do modelo muda o parecer.
  const precisaDeLeitura=Object.keys(schema).length>0;
  const verdict=precisaDeLeitura?infer('Audite CADA frase integral em português. Escolha o trecho que sustenta tudo o que a frase diz, inclusive escopo, data, efeito e autoria. Leia o contexto no parágrafo para distinguir comparação, exemplo hipotético e ocorrência documentada. O trecho citado deve sustentar a frase integral. Uma informação que só aparece na frase vizinha exige selecionar uma passagem que a contenha. Menção de tema não basta. Use o caminho e a data para distinguir campanhas históricas de condições atuais. Um convite que dependa de uma oferta vigente precisa de evidência de que o público pode participar no período da peça. A mesma fonte histórica pode sustentar um relato sobre aquela campanha. Um convite genérico para refletir ou compartilhar uma ideia dispensa prova de uma oferta. Um briefing de pauta sustenta a orientação editorial nele descrita, não execução ou resultado. Uma conversa prova o relato, não uma certificação. Se uma oração da frase extrapolar a prova, escolha insuficiente. Editorial só para título temático, pedido, pergunta aberta ou proposta sem premissa factual. Uma pergunta sobre um critério ou uma escolha pode conter voz passiva ou verbo de ligação. Avalie se há premissa factual independente. Uma pergunta que pressupõe resultado, causalidade, autoria ou ocorrência específica exige prova. Quando o texto atribui uma conclusão a dados, a fonte precisa demonstrá-la. Nunca use editorial para disfarçar fato. Retorne uma escolha por chave. '+entradaDeConferencia(input),object(schema)):{};
  batch.forEach((entry,i)=>{
   if(resolvidas[i]){results.push(resolvidas[i]);return}
   const answer=verdict['f'+(i+1)],hit=/^E\d+$/.test(answer)&&choices[i][Number(answer.slice(1))-1];
   if(entry.field==='titulo'&&/^(?:legenda|copy|roteiro) (?:de|para) /i.test(entry.claim)&&!protectedTerms.some(re=>re.test(norm(entry.claim))))results.push({...entry,status:'editorial'});
   else if(answer==='imagem poética sem fato verificável'&&fragmentosExpressivos.has(entry))results.push({...entry,status:'editorial',motivo:'A leitura da passagem identificou sentido figurado. A qualidade da redação segue para revisão editorial.'});
   else if(answer==='redação pedida sem afirmação verificável'&&schema['f'+(i+1)]?.enum.includes(answer))results.push({...entry,status:'editorial',motivo:'Encerramento solicitado na tarefa. A leitura não identificou uma afirmação factual neste trecho.'});
   else if(hit){
    const registros=camposComPassagem(hit.s.text,hit.quote);
    results.push({...entry,status:'sustentada',id:hit.s.id,quote:hit.quote,...(registros.length&&{camposComPassagem:registros}),
     ...(refs.some(s=>s!==hit.s&&s.id===hit.s.id)&&{documento:hit.s.title})});
   }
   else{
    const editorial=answer==='editorial'&&podeSerEditorial(entry);
    results.push({...entry,status:editorial?'editorial':'pendente'});
   }
  });
 }
 // Um convite pode sobreviver à retirada da frase que identificava o arquivo.
 // Reexamine o texto completo após a verificação do antecedente, inclusive
 // quando ele e o convite foram avaliados em lotes diferentes.
 for(let i=0;i<results.length;i++){
  const r=results[i];
  if(r.field==='final'&&encerramentos.has(r.claim))r.redacaoSolicitadaNoBriefing=encerramentos.get(r.claim);
  if(afirmaAusenciaDeRegistro(r.claim)&&r.status!=='sustentada'){
   results[i]={...r,status:'pendente',refazerPelaFonte:true,motivo:'A legenda afirma que falta documentação da escolha. É preciso uma fonte sobre a decisão da organização para afirmar isso. Deixe em aberto o que o leitor encontrará ao consultar o registro.'};
   continue;
  }
  if(motivoIndividualDaEscolha(r.claim)&&r.status!=='sustentada'){
   results[i]={...r,status:'pendente',refazerPelaFonte:true,motivo:'A legenda atribui um motivo à escolha de uma pessoa. Confira o caso e sua justificativa em uma fonte. Se o briefing só pede investigar o critério, devolva a orientação prática ao público.'};
   continue;
  }
  if(!/\b(?:consultem?|verifiquem?|confiram?|acessem?|leiam?|abram?|vejam?)\s+(?:esse|este|aquele)\s+anexo(?=\s+(?:para|antes|depois)\b|\s*[.!?,;]|$)/u.test(norm(r.claim))||
     /https?:\/\//iu.test(r.claim))continue;
  // Considera apenas a peça que será lida. Um arquivo na base interna por si
  // só não informa ao leitor a qual anexo a legenda está se referindo.
  const anterior=results.slice(0,i).reverse().find(t=>
   (t.field===r.field||(['abertura','corpo','final'].includes(r.field)&&['abertura','corpo'].includes(t.field)))&&
   /\b(?:anexo|documento|manual|planilha|relatorio|arquivo)\b/u.test(norm(t.claim)));
  if(anterior?.status==='sustentada'&&
     (/\b(?:anexo|documento|manual|planilha|relatório|arquivo)\s+["'“‘][^"'”’\n]+["'”’]/iu.test(anterior.claim)||/https?:\/\//iu.test(anterior.claim)))continue;
  results[i]={field:r.field,claim:r.claim,status:'pendente',refazerPelaFonte:true,
   motivo:'O texto remete a um anexo sem identificá-lo para o leitor. Retome o briefing e confira o documento antes de orientar sua consulta.'};
 }
 return results;
}
function ids(checks){return [...new Set(checks.filter(x=>x.status==='sustentada').map(x=>x.id))]}
function condicaoDocumentada(frase,refs){
 for(const r of refs){
  const trecho=r.condicoesRegistradas?.find(t=>require('./fidelidade.cjs').perdeuCondicao(t,frase));
  if(trecho)return {id:r.id,trecho};
 }
}
module.exports={mesDoIndicadorCompativel,relacaoAfirmadaEntreCriterios,sources,select,inspect,ids,acceptable,units,condicaoDocumentada,contextoDaPassagem,declaraConsentimentoSempre,ambienteDivergente,conviteDeEventoAtual};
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

function compactarLinhas(fontes,campo){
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
function fontesParaComparacao(documentos,campo='trecho'){
 const fontes=compactarTrechosIguais(documentos,campo),porLinhas=compactarLinhas(fontes,campo);
 const repeticoes=new Map();
 const listas=fontes.map(d=>{
  const partes=d[campo]?.match(/[^.!?\n]+[.!?]*|[.!?]+|\n/gu)||[];
  for(const parte of partes)if(parte.length>=80)repeticoes.set(parte,(repeticoes.get(parte)||0)+1);
  return partes;
 });
 const indices=new Map([...repeticoes].filter(([,n])=>n>1).map(([parte],i)=>[parte,i+1]));
 if(!indices.size)return porLinhas;
 const compactas=fontes.map((d,i)=>{
  if(!listas[i].some(s=>indices.has(s)))return d;
  const {[campo]:original,...origem}=d,partes=[];
  for(const s of listas[i]){
   if(indices.has(s))partes.push(indices.get(s));
   else if(typeof partes.at(-1)==='string')partes[partes.length-1]+=s;
   else partes.push(s);
  }
  return {...origem,partes};
 });
 const porFrases={fontes:compactas,passagensCompartilhadas:Object.fromEntries([...indices].map(([s,i])=>[i,s]))};
 return JSON.stringify(porFrases).length+200<JSON.stringify(porLinhas).length?porFrases:porLinhas;
}
module.exports.fontesParaComparacao=fontesParaComparacao;

module.exports.evidenciaParaConclusao=evidenciaParaConclusao;

module.exports.entradaDeConferencia=entradaDeConferencia;
