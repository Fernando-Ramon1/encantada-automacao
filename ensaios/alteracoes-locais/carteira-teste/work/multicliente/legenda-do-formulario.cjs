const {object,string}=require('../consulta-editorial.cjs');
const {medidas}=require('./medidas.cjs');
function repeticoesNaOrientacao(partes,pedido,cliente){
 const {expressoesRepetidas,descreverRepeticao,frasesPedidasEmTodosOsBlocos}=require('../../parecer-da-versao.cjs');
 const {abertura,comparacao,criterio}=partes;
 const pedidas=frasesPedidasEmTodosOsBlocos(pedido);
 const repetidas=expressoesRepetidas({abertura,corpo:[comparacao,criterio].join(' ')},[cliente],pedidas);
 if(!repetidas.length)return [];
 const internas=expressoesRepetidas({corpo:comparacao},[cliente],pedidas);
 const normal=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 return repetidas.flatMap(r=>{
  const formas=Object.keys(r.formas||{[r.trecho]:1}).map(normal);
  const campos=['abertura','criterio','comparacao'].filter(k=>formas.some(f=>(' '+normal(partes[k]||'')+' ').includes(' '+f+' ')));
  // A comparação é onde os dois grupos precisam aparecer por extenso.
  const outros=campos.filter(k=>k!=='comparacao');
  const repeteNaComparacao=internas.some(interna=>formas.includes(normal(interna.trecho)));
  return (outros.length&&!repeteNaComparacao?outros:campos).map(k=>({campo:k==='abertura'?'abertura':'corpo',componente:k,motivo:descreverRepeticao(r),trecho:partes[k],formas}));
 });
}

const direcaoPorCampo={
 titulo:'Dê à peça um título editorial fiel ao tema.',
 contexto:'Se houver uma ocasião no objetivo, transcreva só o nome da ocasião como título curto. Se não houver, deixe vazio. Não atribua ao cliente ações ou resultados. A pergunta, a orientação prática e os dados têm campos próprios.',
 indicadorComCredito:'Explique uma vez o que a pesquisa mediu. Use apenas o período, a população, o território e os valores documentados. Atribua a pesquisa e a elaboração conforme o campo da peça para o canal solicitado.',
 abertura:'Pergunta de até 14 palavras. Comece com Como e um verbo de investigação no infinitivo. Nomeie a decisão pelo assunto em poucas palavras. Reserve os dois grupos e a descrição completa da oportunidade para a próxima frase.',
 comparacao:'Uma frase no imperativo plural. Chame diretamente o público e peça a comparação entre as pessoas cogitadas e as que receberam a responsabilidade da segunda pergunta. Termine logo após nomear essa responsabilidade. Use o termo do formulário.',
 criterio:'Uma frase curta no imperativo plural. Oriente a procurar nos registros o motivo da escolha final entre os nomes cogitados. Deixe a justificativa em aberto. Encerre sem repetir o objeto da comparação.',
 pendencias:'Registre aqui dúvidas ou informações que precisam de confirmação.'
};

function revisarPerguntaEAcao(nova,base,escrever,registrar){
 const p=require('../../parecer-da-versao.cjs');
 const acoes=(base.objetivos||[]).flatMap(o=>o.acoesParaOLeitor||[]);
 if(!acoes.length||!base.perguntasDoFormulario?.destinatarios||!nova.abertura?.trim()||!nova.comparacao?.trim())return;
 const grupos=base.perguntasDoFormulario;
 const eco=(abertura,corpo)=>p.objetosRepetidosNaAbertura(abertura,corpo,{pedidoDaEquipe:base.pedido}).length||
  p.comparacaoDuplicadaEntreCampos({abertura,corpo});
 const boaPergunta=s=>!!s&&/^[^.!?;]+[?]$/u.test(s)&&s.split(/\s+/u).length<=16&&
  /^como (?:verificar|conferir|investigar|identificar|descobrir|examinar|avaliar|entender)\b/iu.test(s)&&p.perguntaPeloProcedimento(s)&&!p.aberturaSemDecisaoIdentificada(s)&&
  /(?:critério|motivo|justificativa|razão|pesou|motivou)/iu.test(s)&&!/[—–]/u.test(s);
 const boaAcao=s=>!!s&&p.orientaComparacao(s)&&!p.indicacaoAmbigua(s)&&
  !/\b(?:destinatários|[oa]s considerad[ao]s|alinhamento)\b/iu.test(s)&&
  !/[—–;?]/u.test(s)&&s.split(/\s+/u).length<=30;
 const instrucoes={};
 if(!boaPergunta(nova.abertura)||eco(nova.abertura,nova.comparacao))instrucoes.abertura=true;
 if(!boaAcao(nova.comparacao))instrucoes.comparacao='Transforme as duas perguntas da fonte numa instrução. Use o imperativo plural de um verbo de comparação. Conserve o pronome interrogativo como sujeito de cada oração e flexione os verbos no passado. Use exclusivamente as palavras das perguntas, o verbo de comparação e a preposição de ligação.';
 const antes={...nova};
 const publico=require('../../comparacao-do-formulario.cjs').publicoDaAcao(base.objetivos);
 if(!Object.keys(instrucoes).length&&!publico)return;
 const verbos=['comparem','cruzem','confrontem','cotejem','contrastem'];
 const formato=object({verboNoImperativoPlural:{type:'string',enum:verbos},grupoDaPrimeiraPergunta:string,grupoDaSegundaPergunta:string});
 const candidatas=instrucoes.comparacao?escrever('Transponha as duas perguntas do formulário para duas orações com o sujeito original. Preserve cada grupo e a responsabilidade descrita. '+JSON.stringify({acoes,perguntasOriginais:grupos,instrucao:instrucoes.comparacao}),object({primeira:formato,segunda:formato}),{somenteConteudoPublico:true}):{};
 const opcoes=Object.values(candidatas);
 const limpar=s=>s?.trim().replace(/[.?!]+$/u,'');
 const comparacoes=instrucoes.comparacao?opcoes.flatMap(o=>{
  const verbo=limpar(o.verboNoImperativoPlural),a=limpar(o.grupoDaPrimeiraPergunta),b=limpar(o.grupoDaSegundaPergunta);
  if(!verbos.includes(verbo)||!a||!b)return [];
  const palavras=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
  const original=palavras(grupos.destinatarios);
  if(original.length<3||!palavras(b).join(' ').endsWith(original.slice(2).join(' ')))return [];
  const vocabulario=new Set(palavras(Object.values(grupos).join(' ')));
  if([...palavras(a),...palavras(b)].some(w=>!vocabulario.has(w)&&! /^(?:foi|foram|era|eram|recebeu|receberam|assumiu|assumiram|liderou|lideraram|realmente|inicialmente|efetivamente)$/u.test(w)))return [];
  const anterior=nova.comparacao.split(/\s+/u)[0].toLowerCase();
  const acao=verbos.find(v=>v===anterior||v===anterior+'m')||verbo;
  return [acao[0].toUpperCase()+acao.slice(1)+' '+a[0].toLowerCase()+a.slice(1)+' com '+b[0].toLowerCase()+b.slice(1)+'.'];
 }).filter(boaAcao):[];
 const perguntas=[];
 if(instrucoes.abertura){
  const forma=object({infinitivo:{type:'string',enum:['verificar','conferir','identificar','descobrir']},complemento:string});
  const alternativas=escrever('Transforme a orientação final em uma pergunta sobre o processo de decisão. Crie três versões. No complemento use a palavra critério em sentido genérico e cite a responsabilidade em questão no singular. O critério usado é desconhecido, nunca sugira exemplos. Até doze palavras por complemento. '+JSON.stringify({orientacaoFinal:nova.criterio,responsabilidade:grupos.destinatarios}),object({primeira:forma,segunda:forma,terceira:forma}),{somenteConteudoPublico:true});
  const palavras=grupos.destinatarios.toLowerCase().match(/\p{L}{5,}/gu)?.slice(1)||[];
  for(const opcao of Object.values(alternativas)){
   const texto=limpar(opcao.complemento);
   if(!texto||/\p{Lu}|\d/u.test(texto.slice(1)))continue;
   const abertura='Como '+opcao.infinitivo+' '+texto[0].toLowerCase()+texto.slice(1)+'?';
   opcoes.push({abertura});
   if(boaPergunta(abertura)&&!/\b(?:ou|garantir|assegurar|oficial|levou a escolha)\b/iu.test(abertura)&&palavras.some(w=>abertura.toLowerCase().includes(w.replace(/s$/u,''))))perguntas.push(abertura);
  }
 }
 const curtas=(a,b)=>a.length-b.length;
 for(const comparacao of [...comparacoes.sort(curtas),antes.comparacao]){
  // Só omita o grau do adjetivo se a instrução imediatamente seguinte o conserva.
  const breves=perguntas.flatMap(s=>{
   const fim=s.match(/(\p{L}+s)( mais \p{L}+s)\?$/iu);
   if(!fim||!comparacao.endsWith(fim[1]+fim[2]+'.')||!grupos.destinatarios.endsWith(fim[0])||
     /\bquem\s+/iu.test(s)||!/\b(?:escolha|decisão|seleção)\b/iu.test(s))return [];
   const curta=s.slice(0,-fim[2].length-1)+'?';
   return boaPergunta(curta)?[curta]:[];
  });
  const abertura=[...perguntas.sort(curtas),...breves,antes.abertura].find(s=>!eco(s,comparacao)&&
   !p.expressoesRepetidas({abertura:s,corpo:[comparacao,nova.criterio].join(' ')}).length);
  if(abertura){Object.assign(nova,{abertura,comparacao});break}
 }
 if(publico){
  const {concordarInstrucao}=require('../../revisao-legenda.cjs');
  const nomes=publico.split(' e ');
  for(const campo of ['comparacao','criterio'])nova[campo]=concordarInstrucao(nova[campo],nomes);
  if(/^(?:comparem|confrontem|cruzem|cotejem|contrastem)\b/iu.test(nova.comparacao)&&
   ![nova.abertura,nova.criterio].some(s=>s?.toLowerCase().includes(publico.toLowerCase())))
    nova.comparacao=publico+', '+nova.comparacao[0].toLowerCase()+nova.comparacao.slice(1);
 }
 registrar('Redação · IA','Reexaminou a pergunta e a comparação antes da conferência das fontes',{antes,alternativas:opcoes,depois:{...nova}});
}
function redigir(input,escrever,registrar,anterior,pendentes=[],ajustes=[]){
 const perguntas=input.perguntasDoFormulario;
 const camposDocumentais=['titulo','contexto','indicadorComCredito'];
 const camposPraticos=['abertura','comparacao','criterio'];
 const partes={...anterior};
 const trechosParaConferir=pendentes.map(p=>{
  const literais=[...camposDocumentais,...camposPraticos].filter(k=>anterior?.[k]?.includes(p.claim));
  if(literais.length)return {p,campos:literais};
  if(p.field!=='corpo')return {p,campos:[p.field]};
  for(const grupo of [['comparacao','criterio'],['contexto','indicadorComCredito']]){
   if(grupo.map(k=>anterior?.[k]).filter(Boolean).join(' ').includes(p.claim))return {p,campos:grupo};
  }
  return {p,campos:['comparacao','criterio','contexto','indicadorComCredito']};
 });
 function produzir(campos,base,instrucao,acao,pratica){
  const pendenciasDoGrupo=trechosParaConferir.filter(t=>t.campos.some(k=>campos.includes(k)));
  const pedidos=pendenciasDoGrupo.map(t=>t.p);
  const problemas=pratica?ajustes:[];
  if(anterior&&!pedidos.length&&!problemas.length)return;
  const selecionados=anterior?campos.filter(k=>pendenciasDoGrupo.some(t=>t.campos.includes(k))||
   problemas.some(p=>p.componente?p.componente===k:p.campo===(k==='abertura'?'abertura':'corpo'))):campos;
  if(!selecionados.length)return;
  const chaves=pratica?selecionados:[...selecionados,'pendencias'];
  const pelaFonte=pendenciasDoGrupo.filter(t=>t.p.refazerPelaFonte);
  const semRascunho=new Set(pelaFonte.flatMap(t=>t.campos));
  const orientacoes=problemas.map(p=>{
   if(!p.trecho||!pelaFonte.some(t=>p.trecho.includes(t.p.claim)||t.p.claim.includes(p.trecho)))return p;
   const {trecho,...orientacao}=p;
   return orientacao;
  });
  const dados=anterior?{...base,camposParaRefazer:selecionados,rascunho:Object.fromEntries(selecionados.filter(k=>!semRascunho.has(k)).map(k=>[k,partes[k]])),
   ajustes:[...pedidos.map(p=>({...(!p.refazerPelaFonte&&{passagem:p.claim}),motivo:p.motivo||'A passagem precisa de evidência.'})),...orientacoes]}:base;
  if(problemas.some(p=>p.componente))dados.trechosPraticosPreservados=Object.fromEntries(camposPraticos.filter(k=>!selecionados.includes(k)).map(k=>[k,partes[k]]));
  const direcoes=Object.fromEntries(chaves.map(k=>[k,direcaoPorCampo[k]]));
  const nova=escrever(instrucao+(anterior?' Refaça somente os campos solicitados. Preserve a ocasião ao corrigir a afirmação que a acompanha, o público e o escopo documentado. Uma conclusão sem fonte deve ser retirada. ':'')+JSON.stringify({...dados,direcoesDosCampos:direcoes}),
   object(Object.fromEntries(chaves.map(k=>[k,string]))),{effort:'medium'});
  if(pratica&&!anterior)revisarPerguntaEAcao(nova,base,escrever,registrar);
  if(selecionados.includes('abertura')){
   const {comparacaoDuplicadaEntreCampos,perguntaPeloProcedimento,objetosRepetidosNaAbertura}=require('../../parecer-da-versao.cjs');
   const comparacao=nova.comparacao??partes.comparacao;
   const repetida=comparacaoDuplicadaEntreCampos({abertura:nova.abertura,corpo:comparacao})||
    objetosRepetidosNaAbertura(nova.abertura||'',comparacao,{pedidoDaEquipe:base.pedido}).length;
   if(repetida){
    const tentativa=escrever('Reescreva apenas a pergunta de abertura. O leitor precisa entender qual decisão final vai conferir. A instrução de comparação já está no corpo. Encerre a pergunta sem antecipar a resposta. '+JSON.stringify({pedido:base.pedido,objetivos:base.objetivos,perguntas:base.perguntasDoFormulario,comparacaoPreservada:comparacao}),
     object({abertura:string}),{effort:'medium'});
    const candidata=tentativa.abertura?.trim();
    const aproveitavel=candidata&&/^[^.!?]+\?$/u.test(candidata)&&perguntaPeloProcedimento(candidata)&&
     !comparacaoDuplicadaEntreCampos({abertura:candidata,corpo:comparacao})&&
     !objetosRepetidosNaAbertura(candidata,comparacao,{pedidoDaEquipe:base.pedido}).length;
    registrar('Redação · IA',aproveitavel?'Refez a abertura que antecipava a comparação':'Devolveu a abertura repetida para revisão',{antes:nova.abertura,tentativa:candidata,comparacaoPreservada:comparacao});
    if(aproveitavel)nova.abertura=candidata;
   }
  }
  if(selecionados.includes('contexto')){
   const indicador=nova.indicadorComCredito??partes.indicadorComCredito;
   const valores=new Set(medidas(indicador).map(m=>m.chave).filter(v=>v.endsWith(' %')));
   const repeteIndicador=texto=>new Set(medidas(texto||'').map(m=>m.chave).filter(v=>valores.has(v))).size>=2;
   const extrapolaIndicador=contexto=>{
    if(!indicador||!contexto)return false;
    const citaMedicao=/(?:com base (?:em|nos?|nas?)|segundo|de acordo com)\s+(?:(?:a|o|os|as|uma?)\s+)?(?:dados|pesquisa|estudo|levantamento|indicadores?)\b/iu.test(contexto);
    const atribuiEfeitoAosDados=/\b(?:dados|pesquisa|estudo|levantamento|indicadores?)\b[^.!?]*\b(?:para|capaz(?:es)? de|permite[m]?)\s+(?:garantir|assegurar|eliminar|prevenir)\b/iu.test(contexto);
    if(!citaMedicao&&!atribuiEfeitoAosDados)return false;
    const parecer=escrever('Compare o que o contexto atribui à pesquisa com o que o indicador mede. Se o contexto atribui aos dados um resultado sobre outra população, ação ou decisão, marque objeto diferente. Se apenas situa o tema ou descreve o mesmo indicador, marque compatível. '+JSON.stringify({contexto,indicador}),object({alcance:{type:'string',enum:['compatível','objeto diferente']}}),{effort:'medium'});
    return parecer.alcance==='objeto diferente';
   };
   const repetiu=repeteIndicador(nova.contexto);
   if(repetiu||extrapolaIndicador(nova.contexto)){
    const revisado=escrever('Redija uma única frase de contexto para publicação, a partir da ocasião e do objetivo documentados. O parágrafo estatístico já está completo em outra parte da legenda. Preserve a ocasião e o público. '+JSON.stringify({pedido:input.pedido,objetivos:input.objetivosDocumentados,contextoAnterior:repetiu&&anterior?.contexto&&!repeteIndicador(anterior.contexto)?anterior.contexto:undefined,ajustes:[...pedidos.map(p=>p.motivo).filter(Boolean),...(!repetiu?['Apresente a questão editorial sem atribuir a solução à pesquisa.']:[])]}),
     object({contexto:string}),{effort:'medium'});
    const aproveitavel=revisado.contexto?.trim()&&!repeteIndicador(revisado.contexto)&&!extrapolaIndicador(revisado.contexto);
    const problema=repetiu?'repetia percentuais do indicador':'atribuía ao indicador uma conclusão sobre outro objeto';
    registrar('Redação · IA',aproveitavel?'Reexaminou o contexto que '+problema:'Devolveu o contexto para revisão após a segunda tentativa',{antes:nova.contexto,depois:revisado.contexto,indicadorPreservado:indicador});
    nova.contexto=aproveitavel?revisado.contexto:'';
    if(!aproveitavel)nova.pendencias=[nova.pendencias,'Refazer a frase de contexto preservando a ocasião do briefing.'].filter(Boolean).join(' ');
   }
  }
  for(const k of chaves)partes[k]=nova[k];
  const detalhes=Object.fromEntries(selecionados.map(k=>[k==='abertura'?'pergunta':k,nova[k]]));
  if(anterior){
   const antes=Object.fromEntries(selecionados.map(k=>[k==='abertura'?'pergunta':k,anterior[k]??'']));
   registrar('Redação · IA','Revisou trechos da legenda',detalhes,undefined,{antesDaRefacao:antes});
  }else registrar('Redação · IA',acao,detalhes);
 }
 produzir(camposDocumentais,input,'Escreva os campos documentais solicitados para a legenda. Os documentos fornecem evidência. ','Redigiu a ocasião e o indicador a partir das fontes',false);
 const perguntasParaRedigir=perguntas&&Object.fromEntries(Object.entries(perguntas).map(([etapa,registro])=>[etapa,registro.texto]));
 // A ocasião e o contexto já receberam os objetivos completos. A instrução prática
 // desenvolve as duas perguntas da fonte para o público indicado no briefing.
 const objetivos=input.objetivosDocumentados?.map(({objetivo,publico,restricoesDeRedacao})=>({
  publico,restricoesDeRedacao,acoesParaOLeitor:(objetivo||'').split(/(?<=[.!?])\s+/u).filter(f=>/^(?:conduzir|orientar|incentivar|convidar|estimular)\b/iu.test(f))
 }));
 // A consulta ao acervo já ocorreu. Retire apenas a instrução de busca do
 // registro efetivamente consultado. Preserve inclusive números de outros pedidos.
 const tarefa=perguntas?.considerados?.tarefa;
 const pedido=(input.pedido||'').replace(/(^|[.!?]\s+|\n)retome a demanda (\d+) no acervo\.(?=\s|$)[ \t]*/giu,
  (instrucao,antes,id)=>String(tarefa)===id&&String(perguntas?.destinatarios?.tarefa)===id?antes:instrucao);
 produzir(camposPraticos,{pedido,cliente:input.cliente,regras:input.regras,objetivos,perguntasDoFormulario:perguntasParaRedigir,decisaoDoBriefing:input.decisaoDoBriefing},'Escreva para quem tomou uma decisão e quer conferir se a escolha fez sentido. Cada campo tem uma função diferente. Use linguagem de conversa, uma frase por campo. Os requisitos de período, contexto e crédito se aplicam ao indicador, que já tem parágrafo próprio. Entregue só texto público. ','Redigiu a orientação com as duas perguntas do formulário',true);
 return partes;
}

function montar(p){
 return {titulo:p.titulo,abertura:p.abertura,corpo:[
  [p.comparacao,p.criterio].filter(Boolean).join(' '),
  [p.contexto,p.indicadorComCredito].filter(Boolean).join(' ')
 ].filter(Boolean).join('\n\n'),final:'',pendencias:p.pendencias};
}
module.exports={redigir,montar,repeticoesNaOrientacao,revisarPerguntaEAcao};
