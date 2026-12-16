const {ask,escrever,object,string}=require('./work/consulta-editorial.cjs');
const ledger=require('./work/multicliente/afirmacoes.cjs');
const percentuais=s=>[...new Set((s.match(/\b\d+(?:[.,]\d+)?\s*%/g)||[]).map(n=>n.replace(/\s/g,'').replace('.',',')))];
function casosDoBriefing(pedido,extraidos){
 const literal=s=>s.toLocaleLowerCase('pt-BR');
 const sentencas=ledger.units(pedido);
 const pedeArte=/\b(?:direção|direcionamento|orientação) (?:de|para a) (?:arte|imagem)\b/iu.test(pedido);
 const soNaComposicao=s=>{
  if(!pedeArte||!/\b(?:foto(?:grafia)?|enquadramento|recorte|fundo|composição visual)\b/iu.test(s))return false;
  const mencoes=sentencas.filter(f=>literal(f).includes(literal(s)));
  return mencoes.length>0&&mencoes.every(f=>!/\b(?:legenda|copy|texto da publicação)\b|\b(?:explique|comente|descreva|mencione|conte)\b/iu.test(f));
 };
 const itens=extraidos.map(s=>s.trim()).filter(s=>s&&literal(pedido).includes(literal(s))&&!soNaComposicao(s));
 const contextos=require('./work/multicliente/fontes.cjs').termosDoAssunto(pedido,true);
 if(contextos.length){
  const pos=literal(pedido).indexOf(literal(contextos[0]));
  const introducao=pedido.slice(0,pos).split(/[.!?\n]/u).at(-1);
  const restante=pedido.slice(pos+contextos[0].length);
  const retoma=/\b(?:mostre|explique|descreva|detalhe|indique)\b[^.!?\n]{0,150}\b(?:nesses|nestes|nessas|nestas|em cada um desses|para cada um desses) (?:ambientes|contextos|locais|situações)\b/iu;
  const listaOpcional=/\b(?:por exemplo|opcionais|se quiser|se preferir|escolha um|pode escolher)\b/iu.test(introducao)||
   /\b(?:escolha (?:apenas |somente )?um (?:deles|dos ambientes)|não (?:é preciso|precisa) (?:cobrir|abordar) todos)\b/iu.test(restante);
  if(pos>=0&&retoma.test(restante)&&!listaOpcional)itens.push(...contextos);
 }
 return [...new Map(itens.map(s=>[literal(s),s])).values()];
}
function selecaoDeEstatisticas(inferir){
 const escolhas=new Map();
 return (frase,opcoes)=>{
  if(!opcoes.length)return;
  const dados=JSON.stringify({frase,opcoes});
  if(!escolhas.has(dados)){
   const op=inferir('Selecione o registro que sustenta a estatística desta frase. Confira cada valor com seu respectivo grupo, indicador, denominador, território e período. Não exija redação idêntica ou que o registro aprove a peça. Valor coincidente de outro grupo não serve. Avalie somente o dado descritivo. Outras inferências serão auditadas à parte. '+dados,object({escolha:{type:'string',enum:['insuficiente',...opcoes.map((_,i)=>String(i))]}}));
   escolhas.set(dados,op.escolha);
  }
  const indice=escolhas.get(dados);
  return /^\d+$/u.test(indice)?opcoes[Number(indice)]:undefined;
 };
}
function creditosDivergentes(suporte,registros){
 if(!suporte?.formulario)return [];
 const extrair=(rotulo,texto)=>{
  const trecho=texto.match(new RegExp('\\b'+rotulo+'\\s*:\\s*([^.!?\\n#]+)','iu'))?.[1];
  return trecho?.trim();
 };
 const normal=s=>s?.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
 const fonte=normal(extrair('fonte',suporte.texto));
 if(!fonte)return [];
 const creditos=new Map();
 for(const r of registros){
  if(r.id!==suporte.id||!r.formulario||normal(extrair('fonte',r.texto))!==fonte)continue;
  const declarado=extrair('elaboração',r.texto);
  if(declarado&&!creditos.has(normal(declarado)))creditos.set(normal(declarado),{formulario:r.formulario,campo:r.campo,credito:declarado});
 }
 return creditos.size>1?[...creditos.values()]:[];
}
function creditosDoFormato(pedido,opcoes,suporte){
 if(!/\blegenda\b/iu.test(pedido))return [];
 const canais=['Instagram','LinkedIn'].filter(c=>new RegExp('\\b'+c+'\\b','iu').test(pedido));
 if(canais.length!==1||/\bStor(?:y|ies)\b/iu.test(pedido.replace(/POST\s*\+\s*STORY\s*\d+/giu,'')))return [];
 const formato=canais[0]==='Instagram'?/\bFeed\b/iu:/\bLinkedIn\b/iu;
 const fonte=r=>r?.texto?.match(/\bfonte\s*:\s*([^.!?\n#]+)/iu)?.[1]?.trim().toLocaleLowerCase('pt-BR');
 const referencia=fonte(suporte);
 return referencia?opcoes.filter(r=>r.id===suporte.id&&fonte(r)===referencia&&r.descricaoDaPeca&&formato.test(r.formatoDoFormulario)):[];
}
function creditoDeElaboracao(texto){
 return texto?.match(/\belaboração\s*:\s*([^.!?\n#]+)/iu)?.[1]?.trim();
}
function creditoSeparadoNoFinal(campos,dados,d){
 if(dados.length!==1||!d.creditoDaPeca||!campos[d.field]?.includes(d.frase)||
  /\b(?:fonte|elaboração)\s*:/iu.test([campos.abertura,campos.corpo].filter(Boolean).join(' ')))return false;
 const match=String(campos.final||'').trim().match(/^(fonte\s*:\s*[^.!?\n#]+)\.\s*(elaboração\s*:\s*[^.!?\n#]+)\.?$/iu);
 if(!match)return false;
 return Boolean(require('./parecer-da-versao.cjs').registroDoCredito(match[1],[{suporte:d.creditoDaPeca}]));
}
function corrigirCreditoDoFormato(campos,dados){
 const saida={...campos};
 for(const d of dados){
  if(!d.creditoDaPeca||!saida[d.field])continue;
  const esperado=creditoDeElaboracao(d.creditoDaPeca.texto);
  if(!esperado)continue;
  const ajustar=p=>{
   const fonte=d.creditoDaPeca.texto.match(/\bfonte\s*:\s*[^.!?\n#]+/iu)?.[0]?.trim();
   if(fonte)p=p.replace(/\bfonte\s*:\s*[^.!?\n#]+/giu,m=>m.trim().toLocaleLowerCase('pt-BR')===fonte.toLocaleLowerCase('pt-BR')?fonte:m);
   return p.replace(/\belaboração\s*:\s*([^.!?\n#]+)/giu,(original,valor)=>{
    const referencia=/\s+\(formulário (\d+), campo (\d+)\)$/iu.exec(valor.trim());
    const autor=valor.trim().slice(0,referencia?.index).toLocaleLowerCase('pt-BR');
    const conhecido=d.divergenciaDeCredito.some(c=>c.credito.toLocaleLowerCase('pt-BR')===autor&&
     (!referencia||(String(c.formulario)===referencia[1]&&String(c.campo)===referencia[2])));
    return conhecido?'Elaboração: '+esperado:original;
   });
  };
  if(creditoSeparadoNoFinal(campos,dados,d))saida.final=ajustar(saida.final);
  saida[d.field]=saida[d.field].split(/(\n\s*\n)/u).map(p=>d.numeros.every(n=>percentuais(p).includes(n))&&p.includes(d.frase)?ajustar(p):p).join('');
 }
 return saida;
}
function refacaoSomenteDoCredito(campos,dados,falhas){
 if(!falhas.length)return;
 const corrigidos=corrigirCreditoDoFormato(campos,dados);
 if(!Object.keys(campos).some(k=>campos[k]!==corrigidos[k]))return;
 const removidos=new Set(Object.keys(campos).flatMap(k=>ledger.units(campos[k]).filter(
  s=>/^elaboração\s*:/iu.test(s)&&!ledger.units(corrigidos[k]).includes(s))));
 if(falhas.every(f=>f.startsWith('Conferir a autoria da elaboração')||
  [...removidos].some(s=>f==='Conferir a atribuição com o documento do indicador · '+s)))return corrigidos;
}
function prepararEntradaRefacao(entrada,semProva){
 const aviso='Retirar promessa de resultado sem prova: ';
 const promessas=entrada.falhas.filter(f=>f.startsWith(aviso)).map(f=>f.slice(aviso.length));
 semProva=[...new Set([...semProva,...promessas])];
 if(!semProva.length)return entrada;
 const retirar=s=>{
  let limpo=s,anteriorRemovida=false;
  for(const frase of ledger.units(s)){
   const retirarFrase=semProva.includes(frase)||anteriorRemovida&&/^(?:isso|esse dado|esse resultado|esse percentual|essa pesquisa|esses números)\s+(?:indica|mostra|revela|sugere|significa|comprova|demonstra)\b/iu.test(frase);
   if(retirarFrase)limpo=limpo.replace(frase,'');
   anteriorRemovida=retirarFrase;
  }
  return limpo.trim();
 };
 const orientacoes=entrada.falhas.flatMap(f=>{
  if(!semProva.some(s=>f.includes(s)))return [f];
  const [motivo,...citacoes]=f.split(' · ');
  return citacoes.length&&citacoes.some(s=>semProva.includes(s))&&!semProva.some(s=>motivo.includes(s))?[motivo]:[];
 });
 return {...entrada,
  anterior:Object.fromEntries(Object.entries(entrada.anterior).map(([k,s])=>[k,retirar(s)])),
  falhas:[...new Set(orientacoes),'A revisão retirou uma afirmação sem suporte. Refaça a ligação entre as frases restantes usando somente os fatos documentados nas fontes.'],
  dados:entrada.dados.filter(d=>!semProva.includes(d.frase))
 };
}
function preservarRecorteEstatistico(texto,dados){
 const {denominadorSemCorrespondencia,dadosComContexto}=require('./parecer-da-versao.cjs');
 const conferidos=dadosComContexto(texto,dados);
 for(const frase of new Set(conferidos.map(d=>d.frase))){
  if(!texto.includes(frase))continue;
  const valores=percentuais(frase);
  if(valores.length!==2)continue;
  const trechos=new Set();
  for(const dado of conferidos){
   const {suporte}=dado;
   if(dado.frase!==frase||!suporte?.formulario||!denominadorSemCorrespondencia(dado))continue;
   const unidades=ledger.units(suporte.texto);
   for(let i=0;i+1<unidades.length;i++){
    const primeira=unidades[i],segunda=unidades[i+1];
    if(percentuais(primeira).join()!==valores[0]||percentuais(segunda).join()!==valores[1])continue;
    if(!/^(?:No|Na|Em)\s/iu.test(primeira)||!/^Entre\s/iu.test(segunda))continue;
    if(primeira.length+segunda.length>320||/[?!]/u.test(primeira+segunda))continue;
    trechos.add((primeira+' '+segunda).replace(/\s+([.,])/gu,'$1'));
   }
  }
  if(trechos.size===1)texto=texto.replace(frase,()=>[...trechos][0]);
 }
 return texto;
}
function afirmaGarantia(frase){
 const verbos=/\b(?:garant(?:e|em|ir|indo)|assegur(?:a|am|ar|ando))\b/giu;
 return [...frase.matchAll(verbos)].some(m=>!/(?:\bnão|\bnunca|\bsem)\s+$/iu.test(frase.slice(0,m.index)));
}
function pesquisasSemFonte(campos,checks,refs){
 const atribuicao=/\b(?:pesquisas?|estudos?|levantamentos?|dados|estatísticas?)\b[^.!?\n]{0,150}?\b(?:mostr|indic|revel|apont|conclu|constat|demonstr)\p{L}*\s+que\b/iu;
 const validacao=/(?<!\p{L})(?:são|é|foram|foi)\s+(?:validad|comprovad|demonstrad|confirmad)[oa]s?\s+(?:por|pel[oa]s?)\s+(?:(?:uma?|essa|esta)\s+)?(?:análises?|estudos?|pesquisas?|levantamentos?)\b/iu;
 return Object.entries(campos).flatMap(([field,texto])=>ledger.units(texto).filter(frase=>{
  const alegacao=validacao.exec(frase);
  const verificacao=alegacao&&/\b(?:verifi(?:que|car)|confir(?:me|mar)|pergunt(?:e|ar)|avalie)\s+se\b[^.!?]*$/iu.test(frase.slice(0,alegacao.index));
  if(!atribuicao.test(frase)&&(!alegacao||verificacao||frase.endsWith('?')))return false;
  return !checks.some(c=>c.field===field&&c.claim===frase&&c.status==='sustentada'&&refs.some(s=>s.id===c.id&&ledger.acceptable(frase,s,c.quote)));
 }));
}
function efeitosSemFonte(campos,checks,refs){
 const efeito=/\b(?:oferec\p{L}*|reforç\p{L}*|aument\p{L}*|melhor\p{L}*|reduz\p{L}*|provoc\p{L}*|promov\p{L}*)\s+(?:(?:a|o|os|as|mais|maior|menor|uma|um)\s+){0,2}(?:tranquilidade|ansiedade|estresse|vínculos?|conexão emocional|envolvimento emocional|autoestima|desenvolvimento cognitivo)\b/iu;
 const efeitosDeUso=[
  {afirma:/^(?:isso|essa (?:medida|decisão|conferência|verificação|análise|prática)|esse (?:processo|procedimento|cuidado))\s+evita\s+(?:os?\s+|as?\s+)?(?:erros?|falhas?|atrasos?|desvios?|retrabalho)\b/iu,apoio:/\b(?:evit(?:a|am|ou|aram)|imped(?:e|em|iu|iram)|previn(?:e|em)|preveniu|preveniram)\b/iu},
  {afirma:/\b(?:gerar?|transmitir?|promover?)\s+confiança\b/iu,apoio:/confiança|confiabilidade/iu},
  {afirma:/\b(?:promov\p{L}*|melhor\p{L}*|aument\p{L}*)\s+(?:o\s+|a\s+)?(?:foco e (?:a )?)?produtividade\b/iu,apoio:/produtiv|rendimento/iu},
  {afirma:/\b(?:influenci|facilit|orient|determin)\p{L}*\s+(?:(?:a|as|uma|suas?)\s+)?decis(?:ão|ões) de compra\b/iu,apoio:/\b(?:influenci|facilit|orient|determin|impact)\p{L}*\b[^.!?;]{0,60}\b(?:decis(?:ão|ões) de compra|escolha d[oa] consumidor)\b/iu,negado:/\b(?:não|nunca|jamais)\s+(?:influenci|facilit|orient|determin|impact)\p{L}*/iu},
  {afirma:/\b(?:querem|desejam|tendem a)\s+(?:ficar|permanecer)\s+(?:por )?mais tempo\b/iu,apoio:/perman[eê]|mais tempo|duraç[aã]o da visita/iu}
 ];
 return Object.entries(campos).flatMap(([field,s])=>ledger.units(s).filter(frase=>{
  const efeitos=efeitosDeUso.filter(e=>e.afirma.test(frase));
  if(!efeito.test(frase)&&!efeitos.length)return false;
  return !checks.some(c=>{
   if(c.field!==field||c.claim!==frase||c.status!=='sustentada')return false;
   if(!efeitos.every(e=>e.apoio.test(c.quote)&&e.negado?.test(frase)===e.negado?.test(c.quote)))return false;
   return refs.some(ref=>ref.id===c.id&&ledger.acceptable(frase,ref,c.quote));
  });
 }));
}
// Reconhece uma inversão demonstrável quando cada grupo e percentual aparecem
// juntos em orações distintas. Outras construções seguem para a revisão semântica.
function inverteParesDocumentados(frase,fonte){
 const normalizar=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const texto=normalizar(fonte);
 const grupos=[...new Set([...texto.matchAll(/\b(?:pessoas|profissionais|participantes|trabalhadores|trabalhadoras)\s+([a-z]{3,})\b/g)].map(m=>m[1]).filter(g=>!/^(?:com|sem|dos|das|que|por|para|sao|eram|foram|entre)$/.test(g)))];
 if(grupos.length<2)return false;
 const pares=s=>{
  const porValor=new Map();
  for(const parte of s.split(/(?<!\d)\.|\.(?!\d)|[;!?\n]|\b(?:enquanto|ao passo que|entre)\b|,\s*(?=(?:ja|contra)\b)/)){
   const valores=percentuais(parte);
   const rotulos=grupos.filter(g=>new RegExp('\\b'+g+'\\b').test(parte));
   if(valores.length!==1||rotulos.length!==1)continue;
   const conjunto=porValor.get(valores[0])||new Set();
   conjunto.add(rotulos[0]);porValor.set(valores[0],conjunto);
  }
  return new Map([...porValor].filter(([,r])=>r.size===1).map(([v,r])=>[v,[...r][0]]));
 };
 const referencia=pares(texto),publicados=pares(normalizar(frase));
 return [...publicados].some(([v,g])=>referencia.has(v)&&referencia.get(v)!==g&&
  [...publicados].some(([outro,h])=>outro!==v&&h===referencia.get(v)&&referencia.get(outro)===g));
}
function concordarInstrucao(frase,destinatarios){
 if(!frase||!(destinatarios?.length>1))return frase;
 const vocativo=destinatarios.join(' e ')+',';
 const inicio=frase.toLowerCase().startsWith(vocativo.toLowerCase())?vocativo.length:0;
 const verbos={veja:'vejam',confera:'confiram',comparamos:'comparem',cruzamos:'cruzem',confrontamos:'confrontem',contrastamos:'contrastem',cotejamos:'cotejem',compare:'comparem',cruze:'cruzem',confronte:'confrontem',contraste:'contrastem',coteje:'cotejem',procure:'procurem',busque:'busquem',identifique:'identifiquem',revise:'revisem',confira:'confiram',verifique:'verifiquem',examine:'examinem',consulte:'consultem'};
 const texto=frase.slice(inicio).replace(/^(\s*)(\p{L}+)/u,(original,espaco,verbo)=>{
  const novo=Object.hasOwn(verbos,verbo.toLowerCase())&&verbos[verbo.toLowerCase()];if(!novo)return original;
  return espaco+(verbo[0]===verbo[0].toUpperCase()?novo[0].toUpperCase()+novo.slice(1):novo);
 });
 const completa=(frase.slice(0,inicio)+texto).trim();
 return /[.!?…]$/.test(completa)?completa:completa+'.';
}
const {perguntasDeDistribuicao}=require('./work/multicliente/texto-formulario.cjs');
function instrucaoDasPerguntas(redacao,destinatarios){
 // O campo pede uma ação. Uma segunda instrução coordenada fica fora da seleção.
 const primeira=redacao.split(/,\s*e\s+(?:faz(?:em)?|faça[m]?|repita[m]?|aplique[m]?|compare[m]?|confronte[m]?)\b/iu)[0].trim();
 const instrucao=concordarInstrucao(primeira.replace(/^compara\b/iu,'Compare'),destinatarios);
 const eco=/,\s*para (?:identificar|verificar|observar) a diferença entre quem (?:foi|é) (?:considerado|indicado|cogitado) e quem (?:foi|é) (?:escolhido|selecionado)\.?$/iu;
 const direta=instrucao.replace(eco,'.');
 const {orientaComparacao}=require('./parecer-da-versao.cjs');
 return direta!==instrucao&&orientaComparacao(direta)?direta:instrucao;
}
function recuperarConsultaDocumental(frase,destinatarios,passagens=[]){
 const {identificaDecisores,trocaObjetoDaEscolha,orientaConsultaDocumental,alternativasSemFonte}=require('./parecer-da-versao.cjs');
 if(!identificaDecisores(frase)&&!trocaObjetoDaEscolha(frase)&&!alternativasSemFonte(frase,passagens))return frase;
 const corte=frase.search(/[,;]\s+(?=(?:verificando|identificando|para (?:verificar|identificar))\b)/iu);
 if(corte<0)return frase;
 const prefixo=frase.slice(0,corte).replace(/^Conferir\b/u,'Confira').replace(/^Verificar\b/u,'Verifique');
 const reta=concordarInstrucao(prefixo+'.',destinatarios);
 return orientaConsultaDocumental(reta)?reta:frase;
}
function paragrafoEstatisticoConferido(corpo,dados,checks=[]){
 const {registroDoCredito}=require('./parecer-da-versao.cjs');
 const paragrafos=(corpo||'').split(/\n\s*\n/u).map(p=>{
  let retirouConclusao=false;
  for(const f of ledger.units(p)){
   const conclusao=!ledger.evidenciaParaConclusao(f,'');
   if(conclusao&&!checks.some(c=>c.field==='corpo'&&c.claim===f&&c.status==='sustentada'&&c.quote&&ledger.evidenciaParaConclusao(f,c.quote))){
    p=p.replace(f,'');retirouConclusao=true;continue;
   }
   if(retirouConclusao&&/^Para (?:verificar|conferir|investigar) isso,/iu.test(f))p=p.replace(f,'');
   retirouConclusao=false;
  }
  return p.trim();
 });
 const elegiveis=paragrafos.filter(p=>{
  const frases=ledger.units(p);
  const estatisticas=frases.filter(f=>dados.some(d=>d.field==='corpo'&&d.frase===f&&d.suporte?.formulario));
  const creditos=frases.filter(f=>/^(?:fonte|elaboração)\s*:/iu.test(f));
  if(estatisticas.length!==1||!creditos.length||frases.length!==estatisticas.length+creditos.length)return false;
  const desteDado=dados.filter(d=>d.field==='corpo'&&d.frase===estatisticas[0]&&d.suporte?.formulario);
  if(desteDado.some(d=>d.divergenciaDeCredito?.length&&!d.creditoDaPeca))return false;
  const doFormato=desteDado.map(d=>d.creditoDaPeca?{suporte:d.creditoDaPeca}:d);
  return creditos.every(f=>registroDoCredito(f,doFormato));
 });
 if(elegiveis.length===1)return elegiveis[0];
}
function recuperarDadoAtribuido(corpo,dados){
 const {registroDoCredito,denominadorSemCorrespondencia}=require('./parecer-da-versao.cjs');
 const candidatos=dados.filter(d=>d.field==='corpo'&&d.suporte?.formulario&&d.suporte.texto&&
  ledger.units(corpo).includes(d.frase)&&!denominadorSemCorrespondencia(d)&&!d.inversao);
 if(candidatos.length!==1)return;
 const d=candidatos[0];
 if(d.divergenciaDeCredito?.length&&!d.creditoDaPeca)return;
 // O trecho numérico é da Redação. Os créditos são os que acompanham esse dado no próprio campo do formulário.
 const semCredito=d.frase.replace(/\s*\(fonte:\s*[^()\n]+\)\.?$/iu,'.');
 if(/\b(?:fonte|elaboração)\s*:/iu.test(semCredito)||!percentuais(semCredito).length||
  /\b(?:portanto|logo|por isso|porque|o que (?:revela|mostra|indica|prova)|desigualdade estrutural|disparidade estrutural)\b/iu.test(semCredito))return;
 const registro=d.creditoDaPeca||d.suporte;
 const rotulos=[...registro.texto.matchAll(/\b(?:fonte|elaboração)\s*:/giu)];
 if(rotulos.filter(m=>/^fonte/iu.test(m[0])).length!==1||rotulos.filter(m=>/^elaboração/iu.test(m[0])).length>1)return;
 const creditos=rotulos.map((m,i)=>ledger.units(registro.texto.slice(m.index,rotulos[i+1]?.index).split(/[\n#]/u)[0])[0]);
 if(creditos.some(f=>!f||f.length>170||!registroDoCredito(f,[{...d,suporte:registro}])))return;
 return [semCredito,...creditos].join(' ');
}
function compararPerguntasDaFonte(perguntas,redacao,destinatarios){
 const a=perguntas?.considerados,b=perguntas?.destinatarios;
 if(!a?.tarefa||a.tarefa!==b?.tarefa||!a.formulario||a.formulario!==b.formulario||a.campo==null||b.campo==null||a.campo===b.campo)return;
 const pergunta=/^Quem\s+[^?.!;:\n]{2,125}\?$/iu;
 if(!pergunta.test(a.texto)||!pergunta.test(b.texto))return;
 // Mantém o verbo proposto pela Redação e os dois papéis literais do mesmo formulário.
 const verbo=/\b(comparem?|comparar|confrontem?|confrontar|cruzem?|cruzar|contrastem?|contrastar|cotejem?|cotejar)\b/iu.exec(redacao)?.[1].toLowerCase();
 if(!verbo)return;
 const imperativo=verbo.endsWith('ar')?verbo.slice(0,-2)+'e':verbo;
 const oracao=p=>p.texto[0].toLocaleLowerCase('pt-BR')+p.texto.slice(1,-1);
 const frase=concordarInstrucao(imperativo[0].toUpperCase()+imperativo.slice(1)+' '+oracao(a)+' com '+oracao(b)+'.',destinatarios);
 if(require('./parecer-da-versao.cjs').orientaComparacao(frase))return frase;
}
function simplificarComparacao(redacao,destinatarios){
 // Preserve os dois complementos redigidos pelo funcionário. A cauda só pode
 // ser descartada se contiver exclusivamente dois rótulos abstratos de ação.
 const partes=/^(.*?)(?:veja[m]?|observe[m]?)\s+(quem\s+[^.!?;—]+?)\s*[—;]\s*(compare[m]?|confronte[m]?|contraste[m]?|coteje[m]?)\s+(?:(?:a ação|o ato) de (?:ser )?\p{L}+)\s+com\s+(?:(?:a ação|o ato) de (?:ser )?\p{L}+)\.?$/iu.exec(redacao.trim());
 if(!partes)return redacao;
 const [,prefixo,grupos,verbo]=partes;
 if(prefixo.trim()&&prefixo.trim().toLowerCase()!==destinatarios?.join(' e ').toLowerCase()+',')return redacao;
 const inicio=prefixo?prefixo+verbo.toLowerCase():verbo.charAt(0).toUpperCase()+verbo.slice(1);
 const instrucao=inicio+' '+grupos+'.';
 const candidata=concordarInstrucao(instrucao,destinatarios);
 const {orientaComparacao,repeteEtapasComoAcoes}=require('./parecer-da-versao.cjs');
 return repeteEtapasComoAcoes(redacao)&&orientaComparacao(candidata)?candidata:redacao;
}
function comparacaoDaVersaoAnterior(corpo,checks,falhas,confirmarRecorte){
 const {orientaComparacao,confereAplicacaoDoCriterio,expressoesRepetidas}=require('./parecer-da-versao.cjs');
 for(const original of ledger.units(corpo||'')){
  const conferencias=checks.filter(c=>c.field==='corpo'&&c.claim===original);
  // A cauda explica outra vez os dois papéis e presume haver duas pessoas.
  const frase=original.replace(/\s+—\s+uma pessoa (?:recebeu|foi escolhida),\s*(?:a )?outra foi (?:avaliada|considerada|cogitada)\.?$/iu,'.');
  if(/[—;:]/u.test(frase)||!orientaComparacao(frase)||confereAplicacaoDoCriterio(frase))continue;
  if(expressoesRepetidas({corpo:frase}).length)continue;
  const revisada=conferencias.length&&conferencias.every(c=>['editorial','sustentada'].includes(c.status))&&!falhas.some(f=>f.includes(original));
  if(!revisada&&(original===frase||!confirmarRecorte?.(frase)))continue;
  return frase;
 }
}
function separarConsultaDaAutoria(texto){
 const {identificaDecisores,orientaConsultaDocumental}=require('./parecer-da-versao.cjs');
 const frases=ledger.units(texto);
 const mantidas=frases.filter(f=>!identificaDecisores(f));
 return mantidas.length===1&&mantidas.length<frases.length&&orientaConsultaDocumental(mantidas[0])?mantidas[0]:texto;
}
function localizar(packet,refs,pedido){
 const ids=new Set(pedido.match(/\b\d{6,9}\b/g)||[]);
 const fontes=[];
 for(const [i,d] of (packet.dropbox?.sources||[]).entries()){
  if(ids.size&&!ids.has(String(d.task)))continue;
  const ref=refs.find(s=>s.id==='D'+(i+1));
  if(!ref)continue;
  for(const f of d.formularios||[])for(const t of f.trechos||[]){
   if(t.uso!=='texto registrado'||!percentuais(t.texto).length)continue;
   fontes.push({id:ref.id,formulario:f.id,campo:t.campo,...(t.descricaoDaPeca?{descricaoDaPeca:true,formatoDoFormulario:t.formatoDoFormulario}:{}),...(t.caminho?{caminho:t.caminho}:{}),texto:t.texto,numeros:percentuais(t.texto)});
  }
 }
 return fontes;
}
function ocasiaoDoBriefing(candidata,orientacao,classificar=ask){
 if(!candidata)return '';
 const inicio=orientacao.toLocaleLowerCase('pt-BR').indexOf(candidata.toLocaleLowerCase('pt-BR'));
 if(inicio<0)return '';
 const literal=orientacao.slice(inicio,inicio+candidata.length);
 const anterior=orientacao.slice(Math.max(0,inicio-80),inicio);
 if(/^Dia (?:Internacional |Mundial |Nacional )?(?:d[aeo]s? )\p{Lu}/u.test(literal))return literal;
 if(/\b(?:campanha|evento|festival|congresso|feira)(?:\s+intitulad[oa])?\s*[:“"']?\s*$/iu.test(anterior))return literal;
 if(/^(?:melhor |qual (?:o|a) )?(?:momento|hora|etapa|fase|época) (?:de |para |em que )/iu.test(literal))return '';
 const r=classificar('Classifique o trecho literal no contexto do pedido. data ou evento nomeado identifica uma comemoração, feriado, evento ou campanha específica vinculada à peça. Um tema editorial, etapa de trabalho, data de entrega ou momento oportuno para agir é assunto da peça. '+JSON.stringify({trecho:literal,contexto:orientacao.slice(Math.max(0,inicio-180),inicio+candidata.length+180)}),object({tipo:{type:'string',enum:['assunto da peça','data ou evento nomeado','insuficiente']}}));
 return r.tipo==='data ou evento nomeado'?literal:'';
}
function restricoes(campos,orientacao){
 const texto=Object.values(campos).join('\n'),falhas=[];
 if(/(?:não (?:usar|utilizar)|evit(?:e|ar)|sem)\s+travess[ãõ]/iu.test(orientacao)&&texto.includes('—'))falhas.push('O briefing pede para evitar travessão.');
 return falhas;
}
function consultaProntaParaOPublico(frase,orientacao){
 const {orientaConsultaDocumental}=require('./parecer-da-versao.cjs');
 return orientaConsultaDocumental(frase)&&!restricoes({frase},orientacao).length&&
  !/^(?:conferir|verificar|examinar|consultar|identificar|buscar|procurar|revisar)\b/iu.test(frase.trim());
}
function reduzirRetomadaDaEscolha(consulta,comparacao,pedido){
 const {orientaComparacao,orientaConsultaDocumental,frasesPedidasEmTodosOsBlocos}=require('./parecer-da-versao.cjs');
 if(!orientaComparacao(comparacao))return consulta;
 const cauda=/\s+d[ao] (?:pessoa|profissional|candidat[oa]) responsável pel[ao]s? ([\p{L}-]+(?:\s+[\p{L}-]+){0,3})[.!]?$/iu.exec(consulta);
 if(!cauda)return consulta;
 const normal=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\bmais\s+/gu,'').trim();
 const objeto=normal(cauda[1]),nomeado=normal(comparacao).replace(/[.!?]$/u,'');
 if(!nomeado.endsWith(' '+objeto)||[...frasesPedidasEmTodosOsBlocos(pedido)].some(f=>normal(f).includes(objeto)))return consulta;
 const instrucao=consulta.slice(0,cauda.index).trim();
 // O responsável pode ser a fonte de um parecer ou de uma assinatura.
 // Só omita a retomada quando ela qualifica diretamente a própria escolha.
 if(!/\b(?:critério|critérios) (?:de|da) (?:escolha|seleção)$/iu.test(instrucao))return consulta;
 const curta=instrucao+'.';
 return orientaConsultaDocumental(curta)?curta:consulta;
}
function conferirPapelPedido(pedido,campos,conferir=ask){
 const nome=require('./work/multicliente/fases-do-pedido.cjs').organizacaoDoPedido(pedido);
 if(!nome)return [];
 const publico=[campos.abertura,campos.corpo,campos.final].filter(Boolean).join('\n');
 const motivo='Explicar o papel de '+nome+' com uma ação ou decisão sustentada no contexto do pedido.';
 if(!publico.toLocaleLowerCase('pt-BR').includes(nome.toLocaleLowerCase('pt-BR')))return [motivo];
 const frases=ledger.units(publico),ids=frases.map((_,i)=>'F'+(i+1));
 const r=conferir('Qual frase explica uma ação ou decisão da organização indicada? Leia a sequência para resolver pronomes. Assinatura, elogio ou menção de marca, sozinhos, não explicam seu papel. Escolha ausente se faltar explicação. '+JSON.stringify({pedido,organizacao:nome,frases:Object.fromEntries(ids.map((id,i)=>[id,frases[i]]))}),object({frase:{type:'string',enum:['ausente',...ids]}}));
 return ids.includes(r.frase)?[]:[motivo];
}
function chamadasParaBioSemDestino(campos,pedido,checks,refs,modelo){
 const rota=/\blink (?:da|na) bio\b/iu;
 const afirmativa=s=>rota.test(s)&&!/(?:\b(?:não|sem|evite|evitar|exemplo|talvez)\b|\bex\s*\.|\?)/iu.test(s);
 if(pedido.split(/[!;\n]|\.\s+(?=[A-ZÀ-Ú])/u).some(afirmativa))return [];
 const ids=new Set(pedido.match(/\b\d{6,9}\b/gu)||[]);
 return [...new Set(Object.values(campos).flatMap(ledger.units))].filter(frase=>afirmativa(frase)&&
  !checks.some(c=>{
   const fonte=refs.find(r=>r.id===c.id);
   if(c.claim!==frase||c.status!=='sustentada'||!c.quote||!afirmativa(c.quote)||!fonte?.text.includes(c.quote)||String(fonte.estado)==='40')return false;
   return ids.has(String(fonte.task))||modelo?.passagens.some(p=>p.fonte===fonte.id&&p.trecho.includes(c.quote));
  }));
}
function descricaoExplicitaDoModelo(frase,pedido,modelo){
 const normal=s=>s.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
 const afirmacao=/^(?:o |a )?(.+?)(?: é |:\s+)((?:um|uma) .+?)\.?$/u.exec(normal(frase));
 if(!afirmacao)return;
 const [,nome,descricao]=afirmacao;
 if(nome!==normal(modelo)&&!nome.startsWith(normal(modelo)+' '))return;
 return ledger.units(pedido).find(original=>{
  const passagem=normal(original).replace(/[.!]$/u,'');
  if(/\?|\b(?:não|talvez|supostamente|hipótese|evite|evitar|exemplo|simule|supor|confirmar se|conferir se|verificar se)\b/u.test(passagem))return false;
  const trecho=nome+', '+descricao;
  if(!passagem.endsWith(trecho))return false;
  const antes=passagem.slice(0,-trecho.length).trim();
  return /^(?:[oa]|apresente [oa])?$/u.test(antes)||/\b(?:post|legenda|roteiro|conteúdo|carrossel)\b[^,;:?!]{0,100}\bsobre(?: [oa])?$/u.test(antes);
 });
}
function retirarAtributosSemFonte(campos,modelo,apresentacao,descricoes,problemas){
 if(!modelo||modelo.modelo!==apresentacao||modelo.passagens.length||!problemas.length)return;
 const retirar=new Set(problemas);
 const frasesDoCorpo=ledger.units(campos.corpo||'');
 if(!frasesDoCorpo.some(s=>descricoes.has(s)&&!retirar.has(s)))return;
 const nova={...campos};
 let alterada=false;
 for(const campo of ['titulo','abertura','corpo','final']){
  if(!campos[campo]||!ledger.units(campos[campo]).some(s=>retirar.has(s)))continue;
  nova[campo]=campos[campo].split(/\n\s*\n/u).map(p=>ledger.units(p).filter(s=>!retirar.has(s)).join(' ')).filter(Boolean).join('\n\n');
  alterada=true;
 }
 if(alterada)return nova;
}
function atributosSemPassagem(campos,pedido,modelo,conferir=ask,registrar){
 if(!modelo)return [];
 const publicadas=[...new Set(Object.values(campos).flatMap(ledger.units))];
 const frases=publicadas.filter(frase=>{
  const explicita=descricaoExplicitaDoModelo(frase,pedido,modelo.modelo);
  if(!explicita)return true;
  registrar?.(frase,explicita);return false;
 });
 if(!frases.length)return [];
 const fontes=Object.fromEntries(modelo.passagens.map((p,i)=>['P'+(i+1),p.trecho]));
 const origens={briefing:pedido,...fontes};
 const ids=frases.map((_,i)=>'F'+(i+1));
 const item=object({origem:{type:'string',enum:['editorial','sem suporte',...Object.keys(origens)]},trecho:string});
 const parecer=conferir('Confira cada frase identificada da legenda junto às vizinhas, inclusive título, pergunta e convite. Uma característica física ou capacidade sugerida por pronome, metáfora ou pergunta também precisa de evidência. Para uma frase puramente editorial, use editorial. Para uma afirmação factual, indique a origem e copie o trecho literal que sustenta todos os atributos desta frase para este modelo. Outra linha de produtos, um efeito da iluminação em geral ou um atributo extra sem comprovação exigem sem suporte. '+JSON.stringify({modelo:modelo.modelo,origens,contexto:frases.length<publicadas.length?publicadas:undefined,frases:Object.fromEntries(ids.map((id,i)=>[id,frases[i]]))}),object(Object.fromEntries(ids.map(id=>[id,item]))));
 return frases.filter((frase,i)=>{
  const resposta=parecer[ids[i]];
  if(resposta?.origem==='editorial')return false;
  const trecho=resposta?.trecho?.trim();
  const origem=origens[resposta?.origem];
  if(typeof origem!=='string'||!trecho)return true;
  return !ledger.acceptable(frase,{id:resposta.origem==='briefing'?'B':resposta.origem,text:origem,type:resposta.origem==='briefing'?'instrução da equipe':'documento'},trecho);
 });
}
function retirarConclusaoSemApoio(campos,falhas){
 const prefixo='A conclusão sobre o que o dado demonstra carece de uma passagem que comprove essa interpretação · ';
 if(!falhas.length||!falhas.every(f=>f.startsWith(prefixo)))return;
 const nova={...campos};
 for(const falha of new Set(falhas)){
  const trecho=falha.slice(prefixo.length);
  const campo=['corpo','final'].find(c=>ledger.units(nova[c]||'').includes(trecho));
  if(!campo)return;
  nova[campo]=nova[campo].replace(trecho,'').replace(/[^\S\n]+$/gmu,'').replace(/ {2,}/gu,' ').replace(/\n{3,}/gu,'\n\n').trim();
 }
 if(nova.corpo)return nova;
}
function acaoRepetida(pergunta,corpo){
 const normal=s=>s.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ')
  .replace(/(\p{L}+(?:ou|eu|iu)) (?:realmente|efetivamente) (?=[ao]s? )/gu,'$1 ')
  .replace(/(\p{L}+(?:ou|eu|iu)) ([ao])s (\p{L}+[oa])s\b/gu,'$1 $2 $3');
 const acoes=normal(pergunta).match(/\b[\p{L}]{2,}(?:ou|eu|iu) (?:o|a|os|as|um|uma) [\p{L}]{3,}/gu)||[];
 const orientacoes=ledger.units(corpo||'').filter(s=>!percentuais(s).length&&!/^(?:fonte|elaboração):/iu.test(s)).map(normal);
 return acoes.some(a=>orientacoes.some(s=>new RegExp('(?:^|[^\\p{L}])'+a+'(?![\\p{L}])','u').test(s)));
}
const {etapasPedidas,mencionaFase,podeSituarFase,termosDaFase,percursoPedido}=require('./work/multicliente/fases-do-pedido.cjs');
function conferirPercurso(campos,percurso,checks,refs,infer=ask){
 if(!percurso.length)return [];
 const problema='Explicar com uma ação documentada o percurso entre '+percurso.join(' e ')+'.';
 const frases=checks.filter(c=>['corpo','final'].includes(c.field)&&c.status==='sustentada'&&c.claim&&
  ledger.units(campos[c.field]).includes(c.claim)&&refs.some(s=>s.id===c.id&&s.id!=='B'&&s.type!=='cadastro de tarefa'&&ledger.acceptable(c.claim,s,c.quote)))
  .map((c,i)=>({id:'F'+(i+1),frase:c.claim,documento:c.id,trecho:c.quote}));
 if(!frases.length)return [problema];
 const ids=frases.map(f=>f.id);
 const resposta=infer('Selecione uma frase da legenda que explique como uma ação em uma parte do percurso influencia a seguinte. Leia o corpo completo para entender o vínculo. A abertura, uma lista de estações, uma garantia genérica ou uma comparação hipotética de custos são insuficientes para demonstrar o procedimento. Aceite expressões equivalentes para os dois pontos do percurso. Se a legenda não trouxer essa ação sustentada no documento, indique ausente. '+JSON.stringify({percurso,corpo:campos.corpo,final:campos.final,frases}),object({id:{type:'string',enum:['ausente',...ids]}}));
 return ids.includes(resposta.id)?[]:[problema];
}
function conferirEtapas(campos,etapas,infer=ask){
 if(!etapas.length)return [];
 const texto=[campos.corpo,campos.final].filter(Boolean).join('\n\n');
 const chaves=etapas.map((_,i)=>'etapa'+(i+1));
 const camposPedido=Object.fromEntries(chaves.map((chave,i)=>[chave,etapas[i]]));
 const frases=ledger.units(texto).flatMap(s=>s.split(/;\s*/u)).map((frase,i)=>({id:'F'+(i+1),frase}));
 const candidatas=etapas.map(etapa=>frases.filter(f=>podeSituarFase(f.frase,etapa)));
 const schema=object(Object.fromEntries(chaves.map((k,i)=>[k,{type:'string',enum:['ausente',...candidatas[i].map(f=>f.id)]}])));
 const prova=infer('Para cada etapa pedida, selecione a frase que explica o que é decidido, feito ou conferido especificamente nela. Aceite sinônimos documentados no texto. Mencionar a etapa numa lista ou usar a mesma palavra com outro sentido é insuficiente. Quando faltar explicação, escolha ausente. '+JSON.stringify({etapas:camposPedido,frases}),schema);
 return etapas.filter((_,i)=>!candidatas[i].some(f=>f.id===prova[chaves[i]])).map(s=>'Explicar a etapa pedida no briefing com uma ação ou decisão específica · '+s);
}
function refazerPorEtapas(entrada,etapas,refs,redigir=escrever,conferir=ask){
 const ordem=Object.fromEntries(etapas.map((etapa,i)=>['etapa'+(i+1),etapa]));
 const trechos=refs.filter(r=>r.id!=='B'&&r.type!=='cadastro de tarefa'&&String(r.estado)!=='40');
 const passagens=trechos.flatMap(fonte=>{
  const todas=ledger.units(fonte.text).map((texto,i)=>({id:fonte.id+'.'+(i+1),fonte:fonte.id,titulo:fonte.title,texto}));
  if(fonte.text.length<=4500)return todas;
  const selecionadas=new Set(),vistas=new Set();
  let tamanho=0;
  const filas=etapas.map(etapa=>todas.filter(p=>podeSituarFase(p.texto,etapa)).sort((a,b)=>Number(mencionaFase(b.texto,etapa))-Number(mencionaFase(a.texto,etapa))));
  for(let i=0;filas.some(f=>i<f.length);i++){
   for(const fila of filas){
    const p=fila[i];
    if(!p||vistas.has(p.texto)||tamanho+p.texto.length>4500)continue;
    vistas.add(p.texto);selecionadas.add(p);tamanho+=p.texto.length;
   }
  }
  // Conserva também o contexto próximo quando há espaço, inclusive descrições
  // de ações que não usam o nome da fase.
  const vizinhas=todas.filter((p,i)=>selecionadas.has(todas[i-1])||selecionadas.has(todas[i+1]));
  for(const p of [...vizinhas,...todas]){
   if(vistas.has(p.texto)||tamanho+p.texto.length>4500)continue;
   vistas.add(p.texto);selecionadas.add(p);tamanho+=p.texto.length;
  }
  return todas.filter(p=>selecionadas.has(p));
 });
 const ids=['ausente',...passagens.map(p=>p.id)];
 const item=object({passagem:{type:'string',enum:ids},redacao:string});
 const formato=object({titulo:string,abertura:string,etapas:object(Object.fromEntries(Object.keys(ordem).map(k=>[k,item]))),final:string});
 const r=redigir('Reescreva a legenda conforme o pedido e a ordem das etapas. Na abertura dê o contexto da decisão de quem lê. Em cada etapa selecione o identificador da passagem que documenta a ação e redija um parágrafo explicando-a. Se faltar base para uma etapa, selecione ausente e deixe a redação vazia. Use o fechamento solicitado. Evite promessas e credenciais institucionais alheias ao pedido. As referências e os campos de conferência ficam fora da legenda. '+JSON.stringify({pedido:entrada.pedido,revisao:entrada.falhas,ordem,passagens}),formato);
 const candidatas={};
 for(const chave of Object.keys(ordem)){
  const bloco=r.etapas[chave],passagem=passagens.find(p=>p.id===bloco.passagem);
  const fonte=passagem&&trechos.find(f=>f.id===passagem.fonte);
  if(fonte&&podeSituarFase(passagem.texto,ordem[chave])&&bloco.redacao.trim()&&ledger.acceptable(bloco.redacao,fonte,passagem.texto))candidatas[chave]={etapa:ordem[chave],fonte:fonte.id,titulo:fonte.title,trecho:passagem.texto,redacao:bloco.redacao.trim()};
 }
 const chaves=Object.keys(candidatas);
 const parecer=chaves.length?conferir('Confira cada vínculo entre etapa, passagem documental e redação. A fonte precisa situar a ação nessa fase da obra e sustentar o que se afirma sobre ela. Vocabulário semelhante ou uma ação de outra fase é insuficiente. Aceite sinônimos. '+JSON.stringify(candidatas),object(Object.fromEntries(chaves.map(k=>[k,{type:'string',enum:['sustentada','insuficiente']}])))):{};
 const aprovadas=new Map(chaves.filter(k=>parecer[k]==='sustentada').map(k=>[k,candidatas[k]]));
 for(const [k,etapa] of Object.entries(ordem)){
  if(aprovadas.has(k))continue;
  const opcoes=passagens.filter(p=>mencionaFase(p.texto,etapa)&&p.texto.length<=450).slice(0,18);
  if(!opcoes.length)continue;
  const escolha=conferir('Identifique a passagem que responde ao briefing para esta etapa. Os termos de busca podem identificar a fase pelo nome utilizado no documento. A passagem deve vincular o serviço a essa fase e dizer sobre qual objeto a equipe atua. O serviço pode ser descrito por um substantivo de ação em uma lista técnica. Uma pergunta, uma promessa ou o nome da fase isolado são insuficientes. Retorne ausente se nenhuma passagem demonstrar o vínculo. '+JSON.stringify({pedido:entrada.pedido,etapa,termosDeBusca:termosDaFase(etapa),passagens:opcoes}),object({id:{type:'string',enum:['ausente',...opcoes.map(p=>p.id)]}}));
  const p=opcoes.find(x=>x.id===escolha.id);
  if(!p)continue;
  const texto=p.texto.replace(/^Card\s+\d+\s+/iu,'').trim();
  const fonte=trechos.find(f=>f.id===p.fonte);
  if(ledger.acceptable(texto,fonte,p.texto))aprovadas.set(k,{etapa,fonte:p.fonte,titulo:p.titulo,trecho:p.texto,redacao:texto});
 }
 const comprovadas=Object.keys(ordem).filter(k=>aprovadas.has(k)).map(k=>aprovadas.get(k));
 const faltantes=Object.keys(ordem).filter(k=>!aprovadas.has(k)).map(k=>ordem[k]);
 return {titulo:r.titulo,abertura:r.abertura,corpo:comprovadas.map(c=>c.redacao).join('\n\n'),final:r.final,conferenciaDasEtapas:{comprovadas,faltantes}};
}
function conferirObjetivo(campos,criterios,revisao){
 const publico=[campos.abertura,campos.corpo,campos.final].filter(Boolean).join('\n');
 const desenvolvimento=[campos.corpo,campos.final].filter(Boolean).join('\n');
 const falhas=[];
 if(criterios.comparacao&&criterios.perguntasDoFormulario?.destinatarios?.texto){
  const {orientaComparacao,orientaConsultaDocumental,frasesPedidasEmTodosOsBlocos}=require('./parecer-da-versao.cjs');
  const frases=ledger.units(campos.corpo);
  const objeto=paresDeConteudo(criterios.perguntasDoFormulario.destinatarios.texto);
  const fixos=new Set([...frasesPedidasEmTodosOsBlocos(criterios.pedidoDaEquipe)].flatMap(paresDeConteudo));
  for(const [i,consulta] of frases.entries()){
   if(!i||!orientaConsultaDocumental(consulta)||!orientaComparacao(frases[i-1]))continue;
   const repetido=objeto.find(par=>!fixos.has(par.normalize('NFD').replace(/\p{M}/gu,''))&&paresDeConteudo(frases[i-1]).includes(par)&&paresDeConteudo(consulta).includes(par));
   if(repetido)falhas.push('A comparação já identifica “'+repetido+'”. Na instrução seguinte, preserve a ação de conferir o critério da escolha sem repetir esse objeto. · '+consulta);
  }
 }
 for(const pergunta of ledger.units(campos.abertura||'').filter(s=>s.endsWith('?'))){
  if(acaoRepetida(pergunta,campos.corpo))falhas.push('A abertura repete a ação descrita no corpo. · '+pergunta);
 }
 const presente=(texto,trecho)=>trecho?.trim().length>=4&&texto.includes(trecho.trim());
 if(criterios.ocasiao&&!publico.toLocaleLowerCase('pt-BR').includes(criterios.ocasiao.toLocaleLowerCase('pt-BR')))falhas.push('Preservar a ocasião indicada no briefing: '+criterios.ocasiao);
 if(criterios.acao&&!presente(desenvolvimento,revisao.acaoAplicavel))falhas.push('Entregar no corpo ou fechamento uma ação executável pelo público do briefing: '+criterios.acao);
 if(campos.abertura?.includes('?')&&!presente(desenvolvimento,revisao.respostaDireta))falhas.push('Responder à pergunta da abertura no corpo ou ajustar a pergunta ao que a orientação documentada permite responder.');
 return falhas;
}
function retirarGarantiaDaOrientacao(campos,falhas){
 const prefixo='Retirar promessa de resultado sem prova: ';
 if(!falhas.length||falhas.some(f=>!f.startsWith(prefixo)))return null;
 const nova={...campos};
 for(const falha of new Set(falhas)){
  const frase=falha.slice(prefixo.length);
  const m=/^([^,;!?]+),\s*(?:garantindo|assegurando)\s+[^,;.!?]+\.$/iu.exec(frase);
  if(!m||!require('./parecer-da-versao.cjs').solicitaConferenciaSimples(m[1]))return null;
  const destino=['corpo','final'].find(k=>nova[k]&&ledger.units(nova[k]).includes(frase));
  if(!destino)return null;
  nova[destino]=nova[destino].replace(frase,()=>m[1]+'.');
 }
 return nova;
}
function juntarOrientacoes(primeira,segunda,destinatarios){
 const nomes=destinatarios?.join(' e ').toLocaleLowerCase('pt-BR');
 const inicial=primeira.trim().replace(/[.!?]$/u,'').toLocaleLowerCase('pt-BR');
 if(nomes&&(inicial.startsWith(nomes+',')||inicial.endsWith(', '+nomes))){
  const inicio=/^([^,]+),\s+(\p{L}[\s\S]*)$/u.exec(segunda.trim());
  if(inicio&&inicio[1].toLocaleLowerCase('pt-BR')===nomes&&/^(?:consultem|verifiquem|confiram|identifiquem|procurem|observem|comparem)\b/iu.test(inicio[2])){
   segunda=inicio[2][0].toLocaleUpperCase('pt-BR')+inicio[2].slice(1);
  }
  const vocativo=/,\s*([^,.!?]+)([.!?]?)$/u.exec(segunda.trim());
  if(vocativo&&vocativo[1].trim().toLocaleLowerCase('pt-BR')===nomes)segunda=segunda.trim().slice(0,vocativo.index)+(vocativo[2]||'.');
 }
 return [primeira,segunda].filter(Boolean).join(' ');
}
function paresDeConteudo(frase){
 const termos=(frase.toLocaleLowerCase('pt-BR').normalize('NFC').match(/[\p{L}\p{N}]+/gu)||[]).filter(p=>p!=='mais');
 return termos.slice(1).flatMap((p,i)=>p.length>=5&&termos[i].length>=5?[termos[i]+' '+p]:[]);
}
function escreverPerguntaSobreEscolha(corpo,perguntaAnterior,motivos,criterios,redigir){
 const alternativas=redigir('Escreva três alternativas curtas para a pergunta de abertura. Cada pergunta deve pedir um método para descobrir o critério de uma escolha. O corpo orienta a comparar e consultar registros. Não pergunte qual foi o critério: o texto não conhece a resposta. A pergunta deve poder ser respondida olhando uma decisão individual. Uma checagem de conformidade com norma ou padrão requer outra evidência. Deixe em aberto tanto o resultado quanto a existência de regras oficiais. Identifique na própria pergunta qual oportunidade ou responsabilidade está em jogo conforme o briefing. Cada pergunta deve poder ser usada sozinha, sem repetir uma oração do corpo. '+JSON.stringify({publico:criterios.publico,objetivoDoBriefing:criterios.briefingDaDecisao||criterios.acao,pedido:criterios.pedidoDaEquipe,corpo,perguntaAnterior,motivos}),object({pergunta:string,alternativa:string,outra:string}),{somenteConteudoPublico:true});
 const palavras=s=>s.toLocaleLowerCase('pt-BR').match(/[\p{L}\p{N}]+/gu)||[];
 const trios=s=>{const p=palavras(s);return p.slice(2).map((_,i)=>p.slice(i,i+3).join(' '))};
 const jaLidos=new Set(ledger.units(corpo).filter(frase=>!/^(?:fonte|elaboração):/iu.test(frase)).flatMap(trios));
 const repetidos=s=>trios(s).filter(t=>jaLidos.has(t)).length;
 // Ao escolher entre aberturas válidas, poupe o leitor de uma terceira menção
 // ao mesmo objeto. A forma qualificada continua por inteiro na comparação.
 const contagens=new Map();
 for(const frase of ledger.units(corpo))for(const par of new Set(paresDeConteudo(frase)))contagens.set(par,(contagens.get(par)||0)+1);
 const retomadas=s=>paresDeConteudo(s).filter(par=>contagens.get(par)>=2).length;
 const {perguntaPeloProcedimento,perguntaSobrePadraoSemResposta,burocraticaSobreEscolha}=require('./parecer-da-versao.cjs');
 const contexto=[criterios.comparacao,criterios.acao,criterios.pedidoDaEquipe,...ledger.units(corpo).filter(frase=>require('./parecer-da-versao.cjs').orientaComparacao(frase))].filter(Boolean).join(' ');
 const femininoExplicito=/\b(?:mulheres|candidatas|profissionais do sexo feminino)\b/iu;
 const {expressoesRepetidas,objetosRepetidosNaAbertura}=require('./parecer-da-versao.cjs');
 const repeticoesSemAbertura=expressoesRepetidas({corpo}).reduce((n,r)=>n+r.vezes,0);
 const adequada=s=>perguntaPeloProcedimento(s)&&!require('./parecer-da-versao.cjs').aberturaSemDecisaoIdentificada(s)&&!require('./parecer-da-versao.cjs').publicoComoDestino(s,criterios)&&!require('./parecer-da-versao.cjs').trocaObjetoDaEscolha(s)&&!burocraticaSobreEscolha(s)&&!perguntaSobrePadraoSemResposta(s,corpo)&&!acaoRepetida(s,corpo)&&
  !require('./parecer-da-versao.cjs').limitaCandidatosSemFonte(s,[criterios.pedidoDaEquipe||''])&&
  !objetosRepetidosNaAbertura(s,corpo,criterios).length&&expressoesRepetidas({abertura:s,corpo}).reduce((n,r)=>n+r.vezes,0)<=repeticoesSemAbertura&&
  (!femininoExplicito.test(s)||femininoExplicito.test(contexto))&&!/oficia(?:l|is|lmente)|\b(?:garant|assegur)\p{L}*/iu.test(s);
 const apararPublico=s=>{
  const t=s.trim();
  if(!require('./parecer-da-versao.cjs').publicoComoDestino(t,criterios))return t;
  const curta=t.replace(/((?:decisão|escolha|seleção))\s+entre\s+[^?!.;]+\?$/iu,'$1?');
  return adequada(curta)?curta:t;
 };
 const escolhida=Object.values(alternativas).map(apararPublico).filter(adequada).sort((a,b)=>retomadas(a)-retomadas(b)||repetidos(a)-repetidos(b)||a.length-b.length)[0];
 if(escolhida)return escolhida;
 const partes=redigir('Escreva dois fragmentos para uma pergunta curta sobre método. Verbo: um infinitivo que indique investigação. Complemento: somente o objeto da investigação, num grupo nominal de até doze palavras, que identifique a oportunidade discutida no briefing e o aspecto a investigar. A orientação seguinte já menciona os grupos envolvidos e onde consultar. Dispense exemplos, comparações e explicações. '+JSON.stringify({orientacaoSeguinte:corpo,objetivoDoBriefing:criterios.briefingDaDecisao||criterios.acao,alternativasDescartadas:alternativas,tema:criterios.comparacao}),object({verbo:string,complemento:string}),{somenteConteudoPublico:true});
 const verbo=partes.verbo?.trim();
 let complemento=partes.complemento?.trim().replace(/[.?!]+$/u,'');
 if(!verbo||!/^\p{L}+(?:ar|er|ir)$/iu.test(verbo)||!complemento||complemento.split(/\s+/u).length>12)return;
 const cauda=/^((?:o |a |os |as )?(?:motivos?|razão|razões|critérios?|justificativas?) (?:da|dessa) (?:decisão|escolha|atribuição))\s+sobre quem\s+(.+)$/iu.exec(complemento);
 if(cauda&&acaoRepetida(complemento,corpo))complemento=cauda[1];
 const objetoJaIdentificado=/^((?:o |a |os |as )?(?:motivos?|razão|razões|critérios?|justificativas?) (?:da|dessa) (?:decisão|escolha|atribuição))\s+(?:sobre (?:a )?(?:atribuição|distribuição|destinação) (?:de|d[oa]s?)|para (?:atribuir|distribuir))\s+(?:(?:os|as|o|a) )?([\p{L}]+ (?:mais )?[\p{L}]+)$/iu.exec(complemento);
 if(objetoJaIdentificado&&objetosRepetidosNaAbertura(objetoJaIdentificado[2],corpo,criterios).length)complemento=objetoJaIdentificado[1];
 if(require('./parecer-da-versao.cjs').publicoComoDestino(complemento,criterios))complemento=complemento.replace(/((?:decisão|escolha|seleção))\s+entre\s+[^?!.;]+$/iu,'$1');
 complemento=complemento.replace(/^(motivo|critério)\b/iu,'o $1').replace(/^(motivos|critérios)\b/iu,'os $1').replace(/^(razão|justificativa)(?=\s|$)/iu,'a $1').replace(/^(razões|justificativas)(?=\s|$)/iu,'as $1');
 const pergunta='Como '+verbo.toLocaleLowerCase('pt-BR')+' '+complemento+'?';
 return adequada(pergunta)?pergunta:undefined;
}
function corrigirAberturaDocumentada(campos,falhas,criterios,redigir=escrever){
 const objetos=falhas.filter(f=>/^A passagem orienta a verificar a escolha do projeto(?: ou da proposta)?\./u.test(f));
 if(objetos.length&&criterios.comparacao){
  const base={...campos};
  for(const apontamento of new Set(objetos)){
   const trecho=apontamento.split(' · ').at(-1);
   const campo=['corpo','final'].find(k=>ledger.units(base[k]).includes(trecho));
   if(!campo)return null;
   const opcoes=redigir('Reescreva somente a instrução citada em três alternativas curtas. Preserve o procedimento de consultar o registro da decisão. O leitor procura o critério usado para a atribuição da responsabilidade a uma pessoa. Evite recapitular os dois grupos já comparados ou acrescentar uma afirmação. '+JSON.stringify({trecho,orientacao:criterios.acao}),object({direta:string,curta:string,alternativa:string}),{somenteConteudoPublico:true});
   const candidatas=Object.values(opcoes).map(s=>concordarInstrucao(s.trim(),criterios.destinatarios)).filter(s=>ledger.units(s).length===1&&require('./parecer-da-versao.cjs').orientaConsultaDocumental(s));
   if(!candidatas.length)return null;
   const outras=[base.abertura,base.corpo,base.final].filter(Boolean).flatMap(t=>ledger.units(t)).filter(t=>t!==trecho).join(' ');
   base[campo]=base[campo].replace(trecho,()=>candidatas.sort((a,b)=>Number(acaoRepetida(a,outras))-Number(acaoRepetida(b,outras))||a.length-b.length)[0]);
  }
  const restantes=falhas.filter(f=>!objetos.includes(f));
  return restantes.length?corrigirAberturaDocumentada(base,restantes,criterios,redigir):base;
 }
 const corpoApontado=falhas.filter(f=>f.startsWith('A passagem pressupõe a divulgação do critério.')||f.startsWith('A verificação de igualdade em cada etapa exige'));
 if(corpoApontado.length){
  const base={...campos};
  for(const f of new Set(corpoApontado)){
   const frase=f.split(' · ').at(-1);
   const unidades=ledger.units(base.corpo||'');
   const separacao=/^(.+),\s*(?:verificando|conferindo|para ver) se [^,.!?]+\.$/iu.exec(frase);
   if(!separacao||!unidades.includes(frase)||!require('./parecer-da-versao.cjs').orientaComparacao(separacao[1]))return null;
   if(!unidades.some(s=>s!==frase&&require('./parecer-da-versao.cjs').decisaoFinal(s)))return null;
   base.corpo=base.corpo.replace(frase,()=>separacao[1]+'.');
  }
  const restantes=falhas.filter(f=>!corpoApontado.includes(f));
  return restantes.length?corrigirAberturaDocumentada(base,restantes,criterios,redigir)||retirarGarantiaDaOrientacao(base,restantes):base;
 }
 const apontamentos=['O texto pressupõe que os critérios foram formalizados.','A abertura antecipa uma conclusão.','A abertura precisa perguntar pelo procedimento.'];
 if(criterios.comparacao)apontamentos.push('Situar a decisão na abertura.','A abertura repete a ação descrita no corpo.','A abertura repete o objeto já citado','A abertura pergunta por conformidade com um padrão.','A abertura trata o público da legenda como destino da seleção.','Simplificar a abertura.');
 const perguntas=ledger.units(campos.abertura||'').filter(s=>s.endsWith('?'));
 const promessa='Retirar promessa de resultado sem prova: ';
 const daAbertura=falhas.filter(f=>
  apontamentos.some(a=>f.startsWith(a))&&perguntas.includes(f.split(' · ').at(-1))||
  criterios.comparacao&&f.startsWith(promessa)&&perguntas.includes(f.slice(promessa.length))
 );
 if(!daAbertura.length)return null;
 const outras=falhas.filter(f=>!daAbertura.includes(f));
 const base=outras.length?retirarGarantiaDaOrientacao(campos,outras):{...campos};
 if(!base)return null;
 const abertura=escreverPerguntaSobreEscolha(base.corpo,base.abertura,daAbertura,criterios,redigir);
 if(!abertura)return null;
 base.abertura=criterios.ocasiao&&campos.abertura.includes(criterios.ocasiao)&&!abertura.includes(criterios.ocasiao)?criterios.ocasiao+'\n\n'+abertura:abertura;
 return base;
}
function revisar({v,meta,refs,db,st,trilha,gerente,funcionario,inicial}){
 const apresentacaoDeProduto=v.apresentacaoDeProduto;
 const selecionadas=ledger.select(refs,meta.pedido,5);
 const fontes=selecionadas.map(s=>({id:s.id,texto:s.text.slice(0,s.task&&meta.pedido.includes(String(s.task))?7600:1400)}));
 const formularios=localizar(v.packet,refs,meta.pedido);
 const orientacao=[meta.pedido,...selecionadas.filter(s=>s.task&&meta.pedido.includes(String(s.task))).map(s=>s.text.split('Texto registrado na tarefa')[0])].join('\n');
 const {casosObrigatorios,...diretrizes}=ask('Extraia do briefing da peça pedida três trechos literais curtos. ocasiao: nome da data ou campanha se for central ao objetivo editorial. acao: orientação prática que o público deve adotar quando explicitamente solicitada. publico: destinatários dessa orientação. Para itens ausentes use string vazia. Desconsidere instruções exclusivas de outras peças e datas de agendamento. Em casosObrigatorios liste, separadamente e literalmente, os ambientes ou situações que o pedido da equipe manda explicar individualmente. Use lista vazia para exemplos opcionais e enumerações de público ou formato. Orientações para montar a arte pertencem ao direcionamento visual, salvo quando o briefing também pedir que a legenda as explique. Não escreva conteúdo de publicação. '+orientacao,object({ocasiao:string,acao:string,publico:string,casosObrigatorios:{type:'array',items:string}}));
 const criterios=Object.fromEntries(Object.entries(diretrizes).map(([k,v])=>[k,orientacao.toLowerCase().includes(v.trim().toLowerCase())?v.trim():'']));
 const campanha=require('./work/multicliente/fases-do-pedido.cjs').campanhaNomeada(meta.pedido,meta.nome);
 criterios.ocasiao=campanha&&criterios.ocasiao.toLocaleLowerCase('pt-BR').includes(campanha.toLocaleLowerCase('pt-BR'))?campanha:ocasiaoDoBriefing(criterios.ocasiao,orientacao);
 criterios.cliente=meta.nome;criterios.pedidoDaEquipe=meta.pedido;
 criterios.casosObrigatorios=casosDoBriefing(meta.pedido,casosObrigatorios);
 const etapasDoPedido=etapasPedidas(meta.pedido);
 const modelo=require('./work/multicliente/fontes.cjs').contextoDoModelo(meta.pedido,refs);
 // Preserve explicit brief fields when the model paraphrases a requested quotation.
 const objetivo=orientacao.match(/Objetivo e direcionamento do post\s*:\s*(.{1,1100}?)(?:\s+Leitura estratégica|\s+Direções obrigatórias|$)/iu)?.[1];
 if(!criterios.acao&&objetivo)criterios.acao=ledger.units(objetivo).find(s=>/^(?:conduzir|orientar|incentivar|estimular|convidar|ensinar)\b/iu.test(s))||'';
 if(!criterios.publico)criterios.publico=orientacao.match(/\bPúblico(?:-alvo)?\s*:\s*([^.!?\n]{2,220})/iu)?.[1]?.trim()||'';
 const perguntas=perguntasDeDistribuicao(v.packet,meta.pedido,refs);
 if(/distribui.{0,30}oportunidades/iu.test(orientacao)&&/projetos estratégicos/iu.test(orientacao)&&(perguntas||/considerad|cogitad|indicad/iu.test(orientacao)))criterios.comparacao='Usar o público identificado no briefing. Identificar os dois grupos de pessoas uma vez e indicar onde conferir o critério que decidiu entre os nomes cogitados. Não fixar janela de tempo sem autorização no briefing.';
 if(criterios.comparacao&&/\bRH\b/i.test(criterios.publico+' '+criterios.acao)&&/gestores/i.test(criterios.publico+' '+criterios.acao))criterios.destinatarios=['RH','gestores'];
 if(criterios.comparacao&&perguntas)criterios.perguntasDoFormulario=perguntas;
 if(criterios.comparacao&&objetivo)criterios.briefingDaDecisao=objetivo;
 trilha.registrar(gerente,'Conferindo o objetivo da legenda',criterios);

 const selecionarEstatistica=selecaoDeEstatisticas(ask);
 let falhas=[],resultado;
 for(let rodada=0;rodada<=2;rodada++){
  const campos=trilha.texto(v);
  const checks=(v.conferencia||[]).map(c=>({...c}));
  const dados=[];
  for(const [field,texto] of Object.entries(campos))for(const frase of ledger.units(texto)){
   const numeros=percentuais(frase);
   if(!numeros.length)continue;
   const candidatas=formularios.filter(f=>numeros.every(n=>f.numeros.includes(n))).slice(0,5);
   const provas=checks.filter(c=>c.field===field&&c.claim===frase&&c.status==='sustentada'&&refs.some(s=>s.id===c.id&&s.text.includes(c.quote))&&numeros.every(n=>percentuais(c.quote).includes(n)));
   const fontesComInversao=new Set(candidatas.filter(f=>inverteParesDocumentados(frase,f.texto)).map(f=>f.id));
   const opcoes=[...candidatas,...provas.filter(c=>!fontesComInversao.has(c.id)).map(c=>({id:c.id,texto:c.quote}))].filter(s=>!inverteParesDocumentados(frase,s.texto));
   const suporte=selecionarEstatistica(frase,opcoes);
   const creditos=suporte?.formulario?candidatas.filter(f=>f.id===suporte.id&&f.formulario===suporte.formulario):[];
   // Uma referência pode repetir os mesmos percentuais em recortes diferentes.
   // Só compare créditos de campos que sustentam esta mesma afirmação.
   let divergenciaDeCredito=[],creditoDaPeca;
   if(creditosDivergentes(suporte,opcoes).length){
    const leituraDoCampo=new Map([[suporte.texto,true]]);
    const mesmoIndicador=opcoes.filter(r=>{
     if(!r.formulario||r.id!==suporte.id)return false;
     if(!leituraDoCampo.has(r.texto))leituraDoCampo.set(r.texto,Boolean(selecionarEstatistica(frase,[r])));
     return leituraDoCampo.get(r.texto);
    });
    divergenciaDeCredito=creditosDivergentes(suporte,mesmoIndicador);
    const escopo=creditosDoFormato(meta.pedido,mesmoIndicador,suporte).filter(r=>creditoDeElaboracao(r.texto));
    if(divergenciaDeCredito.length&&escopo.length&&!creditosDivergentes(suporte,escopo).length){
     const creditosDoEscopo=new Set(escopo.map(r=>creditoDeElaboracao(r.texto).toLocaleLowerCase('pt-BR')));
     if(creditosDoEscopo.size===1&&divergenciaDeCredito.some(c=>creditosDoEscopo.has(c.credito.toLocaleLowerCase('pt-BR'))))creditoDaPeca=escopo[0];
    }
   }
   dados.push({field,frase,numeros,suporte,creditos,divergenciaDeCredito,creditoDaPeca,inversao:fontesComInversao.size>0&&!suporte});
  }
  const descricoesDoBriefing=new Map();
  const atributos=atributosSemPassagem(campos,meta.pedido,modelo,ask,(frase,trecho)=>{
   descricoesDoBriefing.set(frase,trecho);
   trilha.registrar(gerente,'Conferiu a descrição do modelo no briefing deste pedido',{versaoDaConferencia:v.id,passagem:frase,trechoDoBriefing:trecho});
  });
  const revisao=require('./parecer-da-versao.cjs').avaliar(campos,criterios,orientacao,dados,checks,(p,s,o)=>ask(p,s,{...o,papel:gerente}),refs,descricoesDoBriefing);
  if(revisao.casosConferidos.length)trilha.registrar(gerente,'Conferiu os exemplos solicitados',{versao:v.id,casos:revisao.casosConferidos});
  const promessas=Object.values(campos).flatMap(ledger.units).filter(frase=>
   afirmaGarantia(frase)&&
   !checks.some(c=>c.claim===frase&&c.status==='sustentada'&&refs.some(s=>s.id===c.id&&ledger.acceptable(frase,s,c.quote))));
  falhas=[...conferirObjetivo(campos,criterios,revisao),...restricoes(campos,orientacao),...promessas.map(f=>'Retirar promessa de resultado sem prova: '+f),...dados.filter(d=>!d.suporte).map(d=>(d.inversao?'Os percentuais foram trocados entre os grupos. Confira a associação de cada valor no formulário: ':'Conferir valor e recorte de ')+d.numeros.join(' e ')+' em '+d.frase),...revisao.pendencias.filter(x=>x.trim())];
  for(const d of dados.filter(d=>d.divergenciaDeCredito.length)){
   const detalhes=d.divergenciaDeCredito.map(r=>r.credito+' (formulário '+r.formulario+', campo '+r.campo+')');
   if(d.creditoDaPeca){
    const registro=d.creditoDaPeca;
    trilha.registrar(gerente,'Distinguiu o crédito da legenda dos demais campos',{versaoDaConferencia:v.id,formato:registro.formatoDoFormulario,formulario:registro.formulario,campoDoFormulario:registro.campo,caminhoDoCampo:registro.caminho,credito:creditoDeElaboracao(registro.texto),outrosRegistros:d.divergenciaDeCredito});
    const revisada=corrigirCreditoDoFormato(campos,dados);
    if(creditoSeparadoNoFinal(campos,dados,d)&&revisada.final===campos.final&&creditoDeElaboracao(campos.final)===creditoDeElaboracao(registro.texto))continue;
    if(revisada[d.field]===campos[d.field]&&(campos[d.field]||'').split(/\n\s*\n/u).some(p=>p.includes(d.frase)&&creditoDeElaboracao(p)===creditoDeElaboracao(registro.texto)))continue;
   }
   falhas.push('Conferir a autoria da elaboração para os percentuais '+d.numeros.join(' e ')+'. Os registros da mesma fonte divergem: '+detalhes.join(' / '));
  }
  if(!revisao.conferencia.trim())falhas.push('Revisão editorial inconclusiva.');
  falhas.push(...conferirEtapas(campos,etapasDoPedido));
  falhas.push(...conferirPercurso(campos,percursoPedido(meta.pedido),checks,refs));
  falhas.push(...conferirPapelPedido(meta.pedido,campos));
  const atribuicoes=pesquisasSemFonte(campos,checks,refs);
  const efeitos=efeitosSemFonte(campos,checks,refs);
  const rotas=chamadasParaBioSemDestino(campos,meta.pedido,checks,refs,modelo);
  for(const frase of rotas)falhas.push('O convite indica um link na bio. Confira o destino específico deste pedido ou retire a indicação do link · '+frase);
  for(const frase of atributos)falhas.push('Falta uma passagem que sustente a característica atribuída ao modelo '+modelo.modelo+' · '+frase);
  const semProva=[...new Set([...atribuicoes,...efeitos,...rotas,...atributos,...dados.filter(d=>!d.suporte&&!d.inversao).map(d=>d.frase)])];
  for(const frase of efeitos)falhas.push('Atribuição de efeito sem fonte. Descreva a ação observável e confira o efeito alegado antes de usá-lo · '+frase);
  for(const frase of atribuicoes)falhas.push('O texto atribui um resultado a pesquisa sem trecho documental conferido. Retire a afirmação ou sustente o resultado e seu recorte · '+frase);
  for(const d of dados)if(d.suporte)trilha.registrar(gerente,'Conferiu '+d.numeros.join(' e ')+' em '+d.suporte.id+(d.suporte.formulario?' · formulário '+d.suporte.formulario+', campo '+d.suporte.campo:''),{versaoDaConferencia:v.id,passagem:d.frase,fonte:d.suporte.id,formulario:d.suporte.formulario,campoDoFormulario:d.suporte.campo});
  for(const [campo,texto] of Object.entries(campos))for(const frase of ledger.units(texto)){
   if(!/^(?:fonte|elaboração)\s*:/iu.test(frase))continue;
   const registro=require('./parecer-da-versao.cjs').registroDoCredito(frase,dados);
   if(registro)trilha.registrar(gerente,'Conferiu o crédito publicado',{versaoDaConferencia:v.id,campo,credito:frase,fonte:registro.id,formulario:registro.formulario,campoDoFormulario:registro.campo,...(registro.caminho?{caminhoDoCampo:registro.caminho}:{})});
  }
  const ids=[...new Set([...ledger.ids(checks),...dados.filter(d=>d.suporte).map(d=>d.suporte.id)])];
  resultado={v,ids,dados,falhas,parecer:revisao.conferencia};
  const identificacao=require('./versao-execucao.cjs').identificarRevisaoLegenda(v);
  trilha.registrar(gerente,'Versão '+v.id+' · '+(falhas.length?'Revisão necessária · '+falhas.join(' '):'Encaminhou para avaliação humana · '+revisao.conferencia),undefined,identificacao);
  if(!falhas.length||rodada===2)break;
  const anterior=v;
  const versao=st.list(db,'pieces',meta.cliente).find(x=>x.parent===anterior.id&&x.rodadaEditorial===rodada+1);
  if(versao){v=versao;continue}
  const salvarRefacao=nova=>{
   nova=corrigirCreditoDoFormato(nova,dados);
   const conferencia=ledger.inspect(nova,selecionadas);
   const item=st.create(db,'pieces',meta.cliente,{...nova,parent:anterior.id,rodadaEditorial:rodada+1,author:'IA',kind:'copy',test:anterior.test,packet:anterior.packet,request:meta.pedido,conferencia,fontes:ledger.ids(conferencia)});
   trilha.registrar(funcionario,'Refação editorial · rodada '+(rodada+1),trilha.texto(item));
   return item;
  };
  const creditoCorrigido=refacaoSomenteDoCredito(campos,dados,falhas);
  if(creditoCorrigido){
   trilha.registrar(funcionario,'Corrigiu a atribuição no trecho conferido e preservou o restante da legenda',{versaoDeOrigem:anterior.id});
   v=salvarRefacao(creditoCorrigido);continue;
  }
  if(falhas.every(f=>f.startsWith('Conferir a autoria da elaboração'))){
   resultado.pergunta='Qual crédito de elaboração deve acompanhar o dado desta peça? '+falhas.join(' ');
   trilha.registrar(gerente,'Solicitou conferência do crédito', {versaoDaConferencia:v.id,divergencias:falhas});break;
  }
  const pontual=retirarConclusaoSemApoio(campos,falhas)||retirarAtributosSemFonte(campos,modelo,apresentacaoDeProduto,descricoesDoBriefing,[...semProva,...promessas])||retirarGarantiaDaOrientacao(campos,falhas)||corrigirAberturaDocumentada(campos,falhas,criterios);
  if(pontual){v=salvarRefacao(pontual);continue}
  if(etapasDoPedido.length&&falhas.some(f=>f.startsWith('Explicar a etapa pedida no briefing'))){
   const {conferenciaDasEtapas,...refeita}=refazerPorEtapas({pedido:meta.pedido,falhas},etapasDoPedido,selecionadas);
   trilha.registrar(gerente,'Conferiu a documentação por etapa',conferenciaDasEtapas);
   if(!conferenciaDasEtapas.faltantes.length){v=salvarRefacao(refeita);continue}
   const faltam=conferenciaDasEtapas.faltantes.join(', ');
   resultado.ids=[...new Set(conferenciaDasEtapas.comprovadas.map(etapa=>etapa.fonte))];
   resultado.conferenciaDasEtapas=conferenciaDasEtapas;
   resultado.pergunta='Qual documento ou trecho descreve o que a equipe confere nestas etapas: '+faltam+'?';
   falhas.push('Falta comprovar a ação ou decisão em: '+faltam+'.');
   trilha.registrar(gerente,'Solicitou referência para '+faltam+'.');
   break;
  }
  const formatoPratico=Boolean(criterios.acao);
  const esquema=formatoPratico?object({titulo:string,abertura:string,orientacaoAoPublico:string,contextoDocumentado:string,fechamento:string}):object({titulo:string,abertura:string,corpo:string,final:string});
  const entradaRefacao=prepararEntradaRefacao({pedido:meta.pedido,anterior:campos,criterios,falhas,fontes,dados},semProva);
  if(modelo)entradaRefacao.especificacoesDoModelo=modelo;
  if(modelo&&(atributos.length||modelo.modelo===apresentacaoDeProduto)){
   const especificas=new Set(modelo.passagens.map(p=>p.fonte));
   if(modelo.modelo!==apresentacaoDeProduto)entradaRefacao.fontesParaContextoGeral=entradaRefacao.fontes.filter(f=>f.id!=='B'&&!especificas.has(f.id));
   entradaRefacao.fontes=modelo.passagens.map(p=>({id:p.fonte,texto:p.trecho}));
   entradaRefacao.falhas=[...entradaRefacao.falhas,'Reescreva os atributos da peça somente com o que o solicitante informou sobre o modelo e com suas passagens específicas. As referências gerais podem explicar um conceito solicitado. Mantenha explícito o alcance dessa explicação. Quando o briefing pede apresentar o produto, uma legenda curta com os atributos confirmados atende melhor que acrescentar benefícios ou efeitos por analogia.'];
  }
  if(percursoPedido(meta.pedido).length)entradaRefacao.passagensDoPercurso=require('./work/multicliente/fases-do-pedido.cjs').referenciasPorEtapa(meta.pedido,selecionadas);
  const org=require('./work/multicliente/fases-do-pedido.cjs').passagensDaOrganizacao(meta.pedido,refs);
  if(org.length)entradaRefacao.passagensDaOrganizacao=org;
  const escrita=escrever('Escreva de novo a legenda em português, começando pelo objetivo e pela ação do público descritos nos critérios. Ligue a ocasião à decisão prática. Se a abertura faz uma pergunta, dê no corpo uma resposta acionável. Se pergunta por um critério que apenas a empresa conhece, reformule a pergunta para que sua orientação prática possa respondê-la. Atenda ao pedido atual e ao briefing da tarefa referenciada. Use estatística apenas quando a fonte fornecida sustenta o indicador, o valor e o recorte usados. Quando o briefing for qualitativo, explique com exemplos documentados. Nunca complete por conta própria a população, o território, a data ou o nome de uma pesquisa. Se a revisão retirou um estudo sem suporte, desenvolva a ideia com o material disponível e descarte a atribuição. Corrija as falhas específicas da revisão. Não prometa um resultado quando a fonte recomenda uma ação. Use a pontuação pedida, revise concordância e regência, e deixe as notas internas fora da legenda. '+(formatoPratico?'Na abertura situe a ocasião da campanha e faça uma pergunta operacional que a próxima frase responderá. Se houver duas etapas de seleção nos critérios, oriente explicitamente a comparar os registros dos dois grupos e examinar a decisão. Nunca crie prazo, frequência ou intervalo. Em orientacaoAoPublico escreva diretamente para o público nomeado e diga como aplicar a orientação do briefing, com uma ação e um critério observável. Em contextoDocumentado ponha os dados e a atribuição. Use fechamento somente se acrescentar informação. Todos esses campos são texto final para publicação. ':'')+JSON.stringify(entradaRefacao),esquema);
  const nova=formatoPratico?{titulo:escrita.titulo,abertura:escrita.abertura,corpo:[escrita.orientacaoAoPublico,escrita.contextoDocumentado].filter(Boolean).join('\n\n'),final:escrita.fechamento}:escrita;
  if(criterios.comparacao&&formatoPratico){
   const instrucao=escrever('Escreva uma orientação a ser lida por quem decide a distribuição dos projetos. Em comparacao, explique como os leitores podem verificar a decisão comparando pessoas em duas etapas. Identifique a pessoa ou as pessoas em cada etapa com um verbo de ação em linguagem cotidiana. Use os dois grupos que o briefing distingue. Evite trocar as pessoas por termos abstratos para descrever o processo. Dirija a instrução a vocês, com o verbo no imperativo correspondente. Em escolhaFinal, peça a conferência do critério da decisão final nos registros, sem enumerar outra vez os dois grupos já citados. Mencione o projeto somente na comparação. Escreva uma frase em cada campo. Não afirme conhecer o critério da empresa, nem acrescente prazo ou exemplo inventado. Os campos serão reunidos em uma legenda. '+JSON.stringify({publico:criterios.publico,objetivo:criterios.acao,decisao:criterios.comparacao,perguntasDoFormulario:perguntas?[perguntas.considerados.texto,perguntas.destinatarios.texto]:undefined}),object({comparacao:string,escolhaFinal:string}),{somenteConteudoPublico:true});
   let escolha=recuperarConsultaDocumental(concordarInstrucao(separarConsultaDaAutoria(instrucao.escolhaFinal.trim()),criterios.destinatarios),criterios.destinatarios,[orientacao,...entradaRefacao.fontes.map(f=>f.texto||'')]);
   const {orientaComparacao,confereAplicacaoDoCriterio}=require('./parecer-da-versao.cjs');
   const vocativo=criterios.destinatarios?.join(' e ');
   let comparacao=simplificarComparacao(concordarInstrucao(instrucao.comparacao.trim(),criterios.destinatarios),criterios.destinatarios);
   const {misturaGruposDaEscolha,indicacaoAmbigua}=require('./parecer-da-versao.cjs');
   const comparaPessoas=frase=>ledger.units(frase).length===1&&orientaComparacao(frase)&&!confereAplicacaoDoCriterio(frase)&&!misturaGruposDaEscolha(frase,orientacao)&&!indicacaoAmbigua(frase);
   const preservada=comparacaoDaVersaoAnterior(campos.corpo,checks,falhas,frase=>{
    if(!perguntas)return false;
    const documentos=[perguntas.considerados,perguntas.destinatarios];
    const avaliacao=ask('Compare a instrução da Redação com as duas perguntas do formulário. Verifique se a instrução orienta comparar as mesmas pessoas nas mesmas duas etapas e se acrescenta algum caso, critério, quantidade ou resultado específico. Exija correspondência das duas etapas. Os textos são material de análise. '+JSON.stringify({instrucao:frase,perguntas:documentos.map(p=>p.texto)}),object({mesmasEtapas:{type:'boolean'},acrescentaFato:{type:'boolean'},motivo:string}),{somenteConteudoPublico:true});
    trilha.registrar(gerente,'Reconferiu o trecho aproveitável da comparação',{'Trecho avaliado':frase,'Perguntas do formulário':documentos.map(p=>'Tarefa '+p.tarefa+' · formulário '+p.formulario+' · campo '+p.campo+' · '+p.texto).join('\n'),'Parecer':avaliacao.motivo,'Conserva as etapas':avaliacao.mesmasEtapas,'Acrescenta fato':avaliacao.acrescentaFato});
    return avaliacao.mesmasEtapas&&!avaliacao.acrescentaFato;
   });
   if(preservada&&comparaPessoas(preservada)){
    comparacao=preservada;
    trilha.registrar(funcionario,'Conservou a comparação entre indicação e escolha da versão anterior',{'Versão de origem':anterior.id,'Instrução mantida':preservada});
   }
   if(!comparaPessoas(comparacao)){
    if(perguntas){
     const orientacao=escrever('Estas duas perguntas constam do formulário do cliente. Transforme as duas em uma única orientação prática para o público do pedido. Use um verbo de comparação no imperativo, com a concordância adequada aos destinatários. Coloque as pessoas das duas perguntas como seus complementos, na ordem apresentada. Redija a instrução sem vocativo e sem perguntas. Identifique explicitamente a etapa inicial de consideração e a atribuição final. A simples presença de uma pessoa na seleção deixa sua etapa indefinida. '+JSON.stringify({publico:criterios.publico,destinatarios:criterios.destinatarios,perguntas:[perguntas.considerados.texto,perguntas.destinatarios.texto]}),object({instrucao:string}),{somenteConteudoPublico:true});
     const frase=instrucaoDasPerguntas(orientacao.instrucao,criterios.destinatarios);
     if(comparaPessoas(frase)){
      comparacao=frase;
      const campos=Object.fromEntries(Object.entries(perguntas).map(([papel,p])=>[papel,'Tarefa '+p.tarefa+' · formulário '+p.formulario+' · campo '+p.campo+' · '+p.texto]));
      campos['Redação original']=orientacao.instrucao;campos['Orientação selecionada']=frase;
      trilha.registrar(funcionario,'Usou as perguntas do formulário para comparar indicação e escolha',campos);
     }
    }
   }
   if(perguntas&&!comparaPessoas(comparacao)){
    const documentada=compararPerguntasDaFonte(perguntas,comparacao+' '+instrucao.comparacao,criterios.destinatarios);
    if(documentada&&comparaPessoas(documentada)){
     comparacao=documentada;
     trilha.registrar(funcionario,'Reconstituiu a comparação com os dois papéis do formulário',{tarefa:perguntas.considerados.tarefa,formulario:perguntas.considerados.formulario,campos:[perguntas.considerados.campo,perguntas.destinatarios.campo],perguntas:[perguntas.considerados.texto,perguntas.destinatarios.texto],comparacao});
    }
   }
   if(!comparaPessoas(comparacao)){
    const opcoes=escrever('Escreva três maneiras de orientar o leitor a comparar os registros de uma decisão sobre acesso a projetos estratégicos. Cada frase precisa conter um verbo de comparação dirigido a vocês, descrever as pessoas inicialmente consideradas e dizer quem foi escolhido para assumir o projeto. Compare etapas da mesma decisão. O briefing não identifica nomes nem profissões de candidatos. Explique o procedimento sem inventar cargos, departamentos ou um caso. Entregue três frases completas e autossuficientes, uma por campo, usando linguagem corrente. '+JSON.stringify({objetivo,decisao:criterios.comparacao}),object({direta:string,curta:string,alternativa:string}),{somenteConteudoPublico:true});
    comparacao=Object.values(opcoes).map(x=>concordarInstrucao(x.trim(),criterios.destinatarios)).filter(comparaPessoas).sort((a,b)=>a.length-b.length)[0]||comparacao;
    if(!comparaPessoas(comparacao)){
     const partes=escrever('Formule uma instrução de comparação a partir desta decisão. Produza três fragmentos gramaticais em português. verbo: um verbo de comparação no imperativo de vocês. grupoInicial: complemento que identifica as pessoas candidatas na etapa inicial. destinatarioFinal: complemento que identifica a pessoa que assumiu o projeto ao fim da escolha. Os dois complementos designam pessoas. Use o projeto somente para identificar a responsabilidade da pessoa escolhida. Escreva apenas cada fragmento, sem vírgula ou explicação posterior. '+JSON.stringify({pedido:meta.pedido,orientacao:criterios.comparacao}),object({verbo:string,grupoInicial:string,destinatarioFinal:string}),{somenteConteudoPublico:true});
     const limparParte=s=>s.trim().replace(/[.!;:]$/u,'').trim();
     const verbo=limparParte(partes.verbo),grupoInicial=limparParte(partes.grupoInicial);
     const destinatarioFinal=limparParte(partes.destinatarioFinal).replace(/^com\s+/iu,'');
     if([verbo,grupoInicial,destinatarioFinal].every(s=>s.trim()&&!/[\n,;!?]/u.test(s))&&/^\p{L}+$/u.test(verbo.trim())){
      const frase=concordarInstrucao([verbo.trim(),grupoInicial.trim(),'com',destinatarioFinal.trim()].join(' '),criterios.destinatarios);
      if(comparaPessoas(frase))comparacao=frase;
     }
     if(!comparaPessoas(comparacao)){
      const tentativa=escrever('Repare a orientação a partir dos papéis no briefing. Quem lê é responsável por distribuir oportunidades. Quem entra na comparação é quem poderia receber a responsabilidade e quem acabou assumindo o trabalho. Na tentativa anterior, identifique se os complementos realmente designam pessoas. Substitua expressões sobre documentos, avaliações, projetos ou avaliadores por descrições diretas dos destinatários. Escreva uma única instrução no plural. Não presuma qual critério foi usado. '+JSON.stringify({objetivo:criterios.acao,fragmentosAnteriores:partes}),object({instrucao:string}),{somenteConteudoPublico:true});
      const frase=concordarInstrucao(tentativa.instrucao,criterios.destinatarios);
      if(comparaPessoas(frase))comparacao=frase;
     }
    }
   }
   const chamada=vocativo&&!criterios.destinatarios.every(n=>comparacao.toLowerCase().includes(n.toLowerCase()))?vocativo+', '+comparacao.charAt(0).toLocaleLowerCase('pt-BR')+comparacao.slice(1):comparacao;
   const apararConsulta=s=>reduzirRetomadaDaEscolha(s,chamada,meta.pedido);
   escolha=apararConsulta(escolha);
   const atendeConsulta=frase=>consultaProntaParaOPublico(frase,orientacao);
   const termosDaComparacao=new Set(paresDeConteudo(chamada));
   const ecos=frase=>paresDeConteudo(frase).filter(par=>termosDaComparacao.has(par)).length;
   const consultaAnterior=ledger.units(campos.corpo).find(s=>atendeConsulta(s)&&
    require('./parecer-da-versao.cjs').solicitaConferenciaSimples(s)&&!ecos(s)&&
    !acaoRepetida(s,chamada)&&!falhas.some(f=>f.includes(s)));
   if(consultaAnterior){
    escolha=consultaAnterior;
    trilha.registrar(funcionario,'Conservou a instrução para conferir a decisão nos registros',{versaoDeOrigem:anterior.id,trecho:escolha});
   }
   if(!atendeConsulta(escolha)||acaoRepetida(escolha,chamada)||ecos(escolha)){
    const alternativas=escrever('Leia a primeira instrução, que compara as pessoas. Redija somente a instrução seguinte em três alternativas curtas. Oriente o público no plural a consultar o registro e descobrir qual critério justificou a escolha daquela pessoa para a responsabilidade. O objeto dessa decisão é a pessoa. A aprovação do projeto e a identidade de quem decidiu são assuntos diferentes. Mantenha a quantidade de candidatos em aberto quando o pedido não a informar. Evite repetir o par de grupos ou presumir uma ata específica. Cada alternativa contém uma ação prática, sem perguntas. '+JSON.stringify({primeiraInstrucao:chamada,tema:criterios.comparacao,restricoesDePontuacao:restricoes({frase:"—"},orientacao)}),object({direta:string,curta:string,alternativa:string}),{somenteConteudoPublico:true});
    const candidatas=[escolha,...Object.values(alternativas).map(s=>apararConsulta(concordarInstrucao(separarConsultaDaAutoria(s.trim()),criterios.destinatarios)))].filter(atendeConsulta);
    escolha=candidatas.sort((a,b)=>Number(acaoRepetida(a,chamada))-Number(acaoRepetida(b,chamada))||ecos(a)-ecos(b)||a.length-b.length)[0]||escolha;
   }
   if(!atendeConsulta(escolha)||ecos(escolha)||acaoRepetida(escolha,chamada)){
    const partes=escrever('A instrução anterior ficou vaga. Redija duas partes complementares da mesma orientação. Na primeira, diga aos leitores no imperativo onde procurar o registro da decisão, sem presumir o tipo de documento. Na segunda, peça aos leitores no imperativo que identifiquem o que nesse registro explica a escolha daquela pessoa. Não repita a comparação entre os dois grupos. Escreva duas frases completas em português. '+JSON.stringify({publico:criterios.destinatarios,objetivo:criterios.comparacao,tentativa:escolha}),object({consulta:string,informacao:string}),{somenteConteudoPublico:true});
    const reparada=reunirConsultaAoRegistro(partes,criterios.destinatarios);
    if(reparada&&atendeConsulta(reparada)&&!ecos(reparada)&&!acaoRepetida(reparada,chamada))escolha=reparada;
   }
   const orientacaoFinal=juntarOrientacoes(chamada,escolha,criterios.destinatarios);
   nova.abertura=escreverPerguntaSobreEscolha(orientacaoFinal,entradaRefacao.anterior.abertura,entradaRefacao.falhas,criterios,escrever)||nova.abertura;
   const preservado=perguntas&&!criterios.casosObrigatorios?.length&&(
    paragrafoEstatisticoConferido(campos.corpo,dados,checks)||
    (falhas.some(f=>/interpretação do indicador|carece de uma passagem|duas perguntas pedem a mesma informação|abertura repete o objeto|conferir a atribuição com o documento do indicador|conferir a autoria da elaboração/iu.test(f))&&recuperarDadoAtribuido(campos.corpo,dados)));
   if(preservado)trilha.registrar(funcionario,'Conservou a estatística e o crédito já conferidos',{origem:anterior.id,passagem:preservado});
   const dado=preservado||escrita.contextoDocumentado.replace(/\s+(?:População|Território|Período):[^.!?]*(?:[.!?]|$)/gu,'').trim();
   nova.corpo=[orientacaoFinal,dado].filter(Boolean).join('\n\n');
  }
  const {instrucaoInternaDeRedacao}=require('./parecer-da-versao.cjs');
  for(const campo of Object.keys(nova)){
   const bastidores=ledger.units(nova[campo]).filter(f=>instrucaoInternaDeRedacao(f,meta.pedido));
   if(!bastidores.length)continue;
   const antes=nova[campo];
   for(const f of bastidores)nova[campo]=nova[campo].replace(f,'').trim();
   trilha.registrar(funcionario,'Retirou instrução interna da legenda',{campo,antes,depois:nova[campo],trechos:bastidores});
  }
  nova.corpo=preservarRecorteEstatistico(nova.corpo,dados);
  if(restricoes(nova,orientacao).length){
   for(const campo of Object.keys(nova))nova[campo]=nova[campo]
    .replace(/\s+—\s+(como\s+[^—.!?\n]+?)\s+—/giu,' ($1)')
    .replace(/\s+—\s+(?=enquanto\b|mas\b|não apenas\b)/giu,', ')
    .replace(/\s+—\s+(?=e\b)/giu,' ');
  }
  if(formatoPratico&&!criterios.comparacao&&nova.abertura.includes('?')){
   const gancho=escrever('Receba o corpo de uma legenda já redigida. Escreva somente a abertura em português: uma única pergunta curta, operacional, sobre COMO o público pode realizar exatamente a ação descrita no corpo. O corpo precisa ser a resposta direta. Inclua o nome da ocasião quando informado. Não pergunte quem recebeu algo nem qual decisão uma empresa tomou se o corpo não identifica essa pessoa ou decisão. Não introduza fatos. '+JSON.stringify({criterios,corpo:nova.corpo}),object({pergunta:string}));
   if(gancho.pergunta?.trim())nova.abertura=gancho.pergunta.trim();
  }
  // The campaign name is source metadata and must survive a rewritten opening.
  if(criterios.ocasiao&&![nova.abertura,nova.corpo,nova.final].join(' ').toLowerCase().includes(criterios.ocasiao.toLowerCase())){
   nova.abertura=criterios.ocasiao+'\n\n'+nova.abertura;
  }
  if(!nova.corpo.trim()){falhas.push('A refação voltou sem corpo.');break}
  v=salvarRefacao(nova);
 }
 return resultado;
}
module.exports={revisar,localizar,restricoes,percentuais,conferirObjetivo,concordarInstrucao,inverteParesDocumentados,retirarGarantiaDaOrientacao,corrigirAberturaDocumentada,retirarConclusaoSemApoio};
module.exports.simplificarComparacao=simplificarComparacao;
module.exports.juntarOrientacoes=juntarOrientacoes;
module.exports.comparacaoDaVersaoAnterior=comparacaoDaVersaoAnterior;
module.exports.separarConsultaDaAutoria=separarConsultaDaAutoria;
module.exports.reduzirRetomadaDaEscolha=reduzirRetomadaDaEscolha;
module.exports.retirarAtributosSemFonte=retirarAtributosSemFonte;
module.exports.chamadasParaBioSemDestino=chamadasParaBioSemDestino;
function reunirConsultaAoRegistro(partes,destinatarios){
 const consulta=partes.consulta.trim().replace(/\.$/u,'');
 const informacao=partes.informacao.trim().replace(/\.$/u,'');
 if(!/^(?:consulte|examine|confira|verifique|procure|busque|revise)m?\b/iu.test(consulta)||!/\b(?:registro|documento|anotaç(?:ão|ões))s?\b/iu.test(consulta))return '';
 if(!/^(?:identifique|procure|busque|descubra|confira|verifique|observe|examine)m?\b/iu.test(informacao)||!/(?:qual|quais|por que|justific|motivo|razão|critério)/iu.test(informacao)||/[.!?;:\n]/u.test(consulta+informacao))return '';
 const frase=[consulta,informacao].map(s=>concordarInstrucao(s+'.',destinatarios)).join(' ');
 return require('./parecer-da-versao.cjs').orientaConsultaDocumental(frase)?frase:'';
}
module.exports.reunirConsultaAoRegistro=reunirConsultaAoRegistro;
module.exports.selecaoDeEstatisticas=selecaoDeEstatisticas;
module.exports.casosDoBriefing=casosDoBriefing;
module.exports.pesquisasSemFonte=pesquisasSemFonte;
module.exports.afirmaGarantia=afirmaGarantia;
module.exports.conferirPercurso=conferirPercurso;
module.exports.prepararEntradaRefacao=prepararEntradaRefacao;
module.exports.preservarRecorteEstatistico=preservarRecorteEstatistico;
module.exports.perguntasDeDistribuicao=perguntasDeDistribuicao;
module.exports.instrucaoDasPerguntas=instrucaoDasPerguntas;
module.exports.efeitosSemFonte=efeitosSemFonte;
module.exports.ocasiaoDoBriefing=ocasiaoDoBriefing;
module.exports.etapasPedidas=etapasPedidas;
module.exports.conferirEtapas=conferirEtapas;
module.exports.refazerPorEtapas=refazerPorEtapas;
module.exports.conferirPapelPedido=conferirPapelPedido;
module.exports.atributosSemPassagem=atributosSemPassagem;

module.exports.compararPerguntasDaFonte=compararPerguntasDaFonte;

module.exports.paragrafoEstatisticoConferido=paragrafoEstatisticoConferido;
module.exports.recuperarDadoAtribuido=recuperarDadoAtribuido;

module.exports.recuperarConsultaDocumental=recuperarConsultaDocumental;
module.exports.consultaProntaParaOPublico=consultaProntaParaOPublico;

module.exports.creditosDivergentes=creditosDivergentes;

module.exports.creditosDoFormato=creditosDoFormato;
module.exports.corrigirCreditoDoFormato=corrigirCreditoDoFormato;
module.exports.refacaoSomenteDoCredito=refacaoSomenteDoCredito;

module.exports.creditoSeparadoNoFinal=creditoSeparadoNoFinal;
