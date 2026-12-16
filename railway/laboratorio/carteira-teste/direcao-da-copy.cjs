const {object,string}=require('./work/consulta-editorial.cjs');
function solicitaDirecao(pedido){
 return pedido.split(/[.!?\n]/u).some(frase=>/\b(?:direcionamento|direção|orientação)\s+(?:de (?:arte|imagem)|visual)\b/iu.test(frase)&&!/\b(?:sem|dispens[eo]|não (?:inclua|precisa|quero)(?: de)?)\s+(?:o |a )?(?:direcionamento|direção|orientação)\b/iu.test(frase));
}
function fundoPedido(texto){
 const cores='preto|branco|azul|vermelho|verde|amarelo|cinza|rosa|laranja|roxo|bege|marrom';
 const cor=new RegExp('\\bfundo\\s+(?:na cor |de cor |em )?('+cores+')\\b|\\b('+cores+') (?:no|para o) fundo\\b','giu');
 const valores=new Set();
 for(const frase of texto.split(/[.!?;\n]/u)){
  const mencoes=[...frase.matchAll(cor)];
  if(!mencoes.length)continue;
  if(/\b(?:talvez|opcional|ou)\b/iu.test(frase))return;
  for(const m of mencoes){
   if(/\b(?:não|sem|exceto|evitar|evite|trocar|troque|anterior|antig[oa])\b[^,]*$/iu.test(frase.slice(0,m.index)))return;
   valores.add((m[1]||m[2]).toLowerCase());
  }
 }
 if(valores.size===1)return [...valores][0];
}
async function preparar(demanda,versao,ops){
 const area='Criação',gerente='Gerência de Criação';
 const ordem=await ops.delegar(demanda,area);
 if(ordem.situacao==='aguardando contexto'){
  const pergunta=ordem.conferir||'Qual material ou referência visual deve orientar esta peça?';
  ops.registrar('Maestro de Criação','Pediu contexto para o direcionamento de arte',{pergunta});
  return {versao:versao.id,estado:'Revisão necessária',parecer:pergunta};
 }
 ops.registrar('Maestro de Criação','Delegou o direcionamento de arte à Direção de arte',ordem);
 const entrada={pedido:demanda.pedido,criterio:ordem.criterio,conferir:ordem.conferir};
 if(versao.legendaPendente){
  entrada.orientacao='A legenda está em revisão. Prepare a composição usando o briefing. Reserve espaço para o texto que passar pela revisão editorial.';
  ops.registrar(gerente,'Recebeu somente o briefing para a composição. A legenda ainda requer ajustes.',{versao:versao.id});
 }else{
  entrada.titulo=versao.titulo;
  entrada.legenda=versao.texto;
 }
 const esquemaParecer=object({decisao:{type:'string',enum:['revisão humana','refazer']},motivo:string,requisitoVisual:string,elementoAusente:string});
 const instrucoesDaFonte=' Preencha motivo em toda decisão. Para revisão humana, descreva o que foi atendido e deixe requisitoVisual e elementoAusente vazios. Se apontar um elemento visual ausente como obrigatório, copie em requisitoVisual o trecho do pedido ou do critério delegado que exige esse elemento. Em elementoAusente, identifique o elemento usando as palavras que aparecem tanto nesse trecho quanto no motivo. Trate uma alternativa visual como sugestão opcional.';
 const fontesDoRequisito=[entrada.pedido,entrada.criterio,entrada.conferir].filter(s=>typeof s==='string');
 function motivoParaRever(p){
  if(!p.motivo?.trim())return 'O parecer precisa indicar concretamente o que foi conferido.';
  if(p.requisitoVisual?.trim()&&!fontesDoRequisito.some(s=>s.includes(p.requisitoVisual.trim())))return 'Falta localizar no pedido ou no critério o elemento visual tratado como obrigatório.';
  const ausencia=/\b(?:não (?:inclu(?:i|iu)|cont[eé]m|apresenta|menciona)|aus[eê]ncia de|falta (?:incluir|inserir))\b/iu.test(p.motivo);
  const opcional=p.decisao==='revisão humana'&&/\bopcional\b/iu.test(p.motivo)&&!/\b(?:obrigatóri[oa]|crucial|indispensável|essencial|deve|exige)\b/iu.test(p.motivo);
  if(ausencia&&opcional)return;
  const elemento=p.elementoAusente?.trim().toLocaleLowerCase('pt-BR');
  const citado=elemento&&p.requisitoVisual?.toLocaleLowerCase('pt-BR').includes(elemento)&&p.motivo.toLocaleLowerCase('pt-BR').includes(elemento);
  if(ausencia&&(!citado||!p.requisitoVisual?.trim()||!fontesDoRequisito.some(s=>s.includes(p.requisitoVisual.trim()))))return 'Falta localizar no pedido ou no critério o elemento visual tratado como obrigatório.';
  if(p.decisao==='revisão humana'&&(ausencia||/\b(?:falta (?:indicar|identificar|definir|especificar)|não (?:identifica|preserva|atende|especifica)|deve ser (?:corrigid|especificad|ajustad)[oa])\b/iu.test(p.motivo)))return 'A decisão de encaminhar a peça diverge do ajuste solicitado no parecer.';
 }
 let anterior,parecer;
 for(let rodada=1;rodada<=3;rodada++){
  anterior=await ops.chamar(demanda,area,'Direção de arte','Prepare somente o direcionamento interno solicitado. Identifique a imagem ou o material pedido e explique como compor a peça para o canal. Trate as imagens mencionadas como materiais a localizar. Não declare que abriu ou produziu a arte. Preserve as escolhas visuais explícitas do briefing. Não acrescente especificações factuais de produto. Diferencie sugestão de exigência.',JSON.stringify({...entrada,anterior,parecer}),object({material:string,composicao:string}));
  const registro={...anterior};
  if(rodada===1){
   registro['Pedido usado na composição']=entrada.pedido;
   if(entrada.legenda){
    registro['Versão da legenda recebida']=versao.id;
    registro['Legenda recebida']=entrada.legenda;
   }
  }
  ops.registrar('Direção de arte','Preparou o direcionamento · rodada '+rodada,registro);
  parecer=await ops.chamar(demanda,area,gerente,'Confira as orientações com o pedido literal. Exija material e composição utilizáveis, preservação das condições visuais solicitadas e ausência de alegações sem fonte. A execução de uma foto ou de uma arte não foi comprovada. Se faltar algo indique o ajuste sem escrever o direcionamento.'+instrucoesDaFonte,JSON.stringify({...entrada,direcao:anterior}),esquemaParecer);
  const cor=fundoPedido(demanda.pedido);
  const inconsistencia=motivoParaRever(parecer);
  if(inconsistencia){
   ops.registrar(gerente,'Reabriu o parecer sobre o direcionamento · rodada '+rodada,{decisao:parecer.decisao,motivo:parecer.motivo,inconsistencia});
   parecer=await ops.chamar(demanda,area,gerente,'Faça uma revisão independente. Leia primeiro o pedido e o critério delegado e identifique as exigências visuais. Em seguida confira, uma a uma, como o material e a composição respondem a elas. Uma escolha de composição feita pela Direção de arte é proposta da equipe. Só atribua uma exigência ao solicitante quando ela constar do pedido. Se a ficha apenas pede uma foto existente, avalie o uso dessa foto. Antes de declarar que um elemento falta, releia material e composição e verifique se já aparece. Julgue também alegações de execução e acréscimos sem fonte.'+instrucoesDaFonte,JSON.stringify({pedido:entrada.pedido,criterio:entrada.criterio,conferir:entrada.conferir,corSolicitada:cor,propostaDaDirecao:{material:anterior.material,composicao:anterior.composicao}}),esquemaParecer);
   const pendencia=motivoParaRever(parecer);
   if(pendencia){
    ops.registrar(gerente,'Solicitou conferência do parecer de Criação',{decisao:parecer.decisao,motivo:parecer.motivo});
    return {versao:versao.id,...anterior,estado:'Revisão necessária',parecer:pendencia+' '+parecer.motivo};
   }
  }
  if(cor){
   const produzido=[anterior.material,anterior.composicao].join('. ');
   if(fundoPedido(produzido)!==cor)parecer={decisao:'refazer',motivo:'Preservar a cor de fundo indicada no briefing e identificá-la no direcionamento.'};
  }
  const utilizavel=!!anterior.material.trim()&&!!anterior.composicao.trim()&&!!parecer.motivo.trim()&&parecer.decisao==='revisão humana';
  const estado=utilizavel?'Para revisão humana':'Revisão necessária';
  ops.registrar(gerente,estado+' · direcionamento de arte · rodada '+rodada,{parecer:parecer.motivo});
  if(utilizavel||rodada===3)return {versao:versao.id,...anterior,estado,parecer:parecer.motivo};
 }
}
module.exports={solicitaDirecao,preparar};
