const st=require("./work/multicliente/store.cjs"),ledger=require("./work/multicliente/afirmacoes.cjs");
const trilha=require("./work/multicliente/trilha-pedido.cjs");
const {cenas,campos:camposDaPeca,avaliar,pendenciasTecnicas,medidas}=require('./selecao-editorial.cjs');
const {ask,escrever,object,string}=require("./work/consulta-editorial.cjs");
function trechosParaCampo(fontes,texto,tentativa){
 const chaves=new Set(medidas(texto).map(m=>m.chave));
 return fontes.map(s=>({
  id:s.id,trecho:s.text.slice(0,1200),
  passagensComMedida:chaves.size?ledger.units(s.text).filter(frase=>medidas(frase).some(m=>chaves.has(m.chave))).slice(0,4):[],
  ...(tentativa?{passagensParaConferir:ledger.select(ledger.units(s.text).map((text,i)=>({id:'L'+i,title:'',text})),tentativa,3).map(l=>l.text)}:{})
 }));
}
function revisar(item,ordem,meta,fontes,anterior){
 const campos=trilha.texto(item),pendentes=(item.conferencia||[]).filter(x=>x.status==="pendente").map(x=>x.claim);
 campos.conferenciaDeDuracao=require('./selecao-editorial.cjs').ritmoDoRoteiro(meta.pedido,item);
 const resposta=ask("Você é o gerente editorial. Compare o roteiro efetivamente entregue, o briefing, as fontes e o parecer anterior. Julgue as falas em sequência. A primeira pergunta conduz a uma decisão concreta? A equipe mostra uma escolha com motivo, ou apenas define termos? Uma preferência sugerida para um caso específico é um ponto de vista legítimo. Confira a duração, ações e falas. Se pedir ajuste indique cena, motivo e a mudança editorial necessária, sem escrever falas nem sugerir fatos sem fonte. Não atribua aprovação do cliente. "+JSON.stringify({briefing:meta.pedido,criterio:ordem.criterio,conferir:ordem.conferir,anterior,campos,pendentes,fontes:fontes.map(s=>s.text.slice(0,550))}),object({decisao:{type:"string",enum:["pedir ajuste","seguir para revisão humana"]},parecer:string}));
 const motivo=resposta.parecer.trim()||"Parecer inconclusivo.";
 return {ajuste:resposta.decisao==="pedir ajuste"||!!pendentes.length||!resposta.parecer.trim(),motivo:motivo+(pendentes.length?" · Conferir "+pendentes.length+" trecho(s) com evidência pendente.":"")};
}
function ciclo({db,meta,v,ordem,refs,inicial,registrarParecer}){
 const selecionadas=ledger.select(refs,meta.pedido,5);
 const trechosParaRedacao=selecionadas.map(s=>({id:s.id,trecho:s.text.slice(0,1200)}));
 let tentativaRecusada;
 let item=v,parecer=inicial;
 const filhas=st.list(db,"pieces",meta.cliente).filter(p=>p.refacaoGerencia?.origem===v.id&&p.refacaoGerencia.politica===2).sort((a,b)=>a.refacaoGerencia.rodada-b.refacaoGerencia.rodada);
 for(let rodada=1;rodada<=2&&parecer.ajuste;rodada++){
  const gerente="Gerência de Marketing",autor="Redação · funcionário de Marketing";
  trilha.registrar(gerente,"Devolveu à Redação · rodada "+rodada+" · "+parecer.motivo);
  let nova=filhas.find(x=>x.refacaoGerencia.rodada===rodada);
  if(!nova){
   trilha.registrar(autor,"Refazendo o roteiro a partir do parecer · rodada "+rodada);
   const original=camposDaPeca(item);
   const alvos=Object.keys(original).filter(k=>/^fala|^acao/.test(k));
   const critica=pendenciasTecnicas(item,selecionadas)[0];
   const diagnostico=critica?{alvo:critica.campo,problema:'alegação sem fonte'}:ask('Localize o trecho do roteiro que o parecer devolveu. Se for uma fala específica, selecione apenas essa fala. Classifique o problema. As frases sugeridas pelo gerente são exemplos sem valor documental. '+JSON.stringify({pedido:meta.pedido,campos:original,parecer:parecer.motivo}),objectInput(),{});
   function objectInput(){return object({alvo:{type:'string',enum:alvos},problema:{type:'string',enum:['abertura genérica','decisão do leitor pouco clara','alegação sem fonte','ação visual pouco clara','redundância','descompasso com o briefing']}})}
   const alvo=diagnostico.alvo;
   const redacao=escrever('Reescreva somente o campo selecionado em português brasileiro. Quando a pauta estiver informativa demais, construa uma escolha prática que o público possa fazer. Uma medida coincidente só se aplica ao objeto e ao serviço descritos na fonte. Se faltou suporte para um detalhe, retire-o e mantenha a ação de cena ou o fato sustentado. Leia a frase recusada e confronte datas, etapas e responsabilidades com as passagens da fonte. Uma data de início da obra só localiza uma etapa específica se o documento vincular as duas. Preserve a distinção entre o fornecedor e o fabricante. Observe as demais cenas para que cada fala acrescente algo. Entregue apenas o novo texto do campo, sem rótulo. '+JSON.stringify({pedido:meta.pedido,roteiro:original,alvo,problema:diagnostico.problema,pendencia:critica?.pergunta,tentativaRecusada:tentativaRecusada?.alvo===alvo?tentativaRecusada:undefined,fontes:trechosParaCampo(selecionadas,original[alvo],tentativaRecusada?.alvo===alvo?tentativaRecusada.texto:undefined)}),object({texto:string}));
   const cs=cenas(item),n=Number(alvo.match(/\d+$/)[0])-1;
   if(!redacao.texto.trim())throw Error('A Redação devolveu o campo vazio.');
   cs[n][alvo.startsWith('fala')?'fala':'acao']=redacao.texto.trim();
   const corpo=cs.map((c,i)=>'Cena '+(i+1)+'\nAção: '+c.acao+'\nFala: '+c.fala).join('\n\n');
   const parc=ledger.inspect({[alvo]:redacao.texto.trim()},selecionadas);
   const anteriores=item.conferenciaPorCampo||ledger.inspect(original,selecionadas);
   const conferencia=[...anteriores.filter(c=>c.field!==alvo),...parc];
   nova=st.create(db,"pieces",meta.cliente,{...trilha.texto(item),corpo,kind:"roteiro",packet:item.packet,request:meta.pedido,author:"IA",test:item.test,parent:item.id,conferencia,conferenciaPorCampo:conferencia,fontes:ledger.ids(conferencia),refacaoGerencia:{politica:2,alvo,origem:v.id,rodada,parecer:parecer.motivo}});
  }
  trilha.registrar(autor,"Candidata para comparação · rodada "+rodada,trilha.texto(nova));
  const alvo=nova.refacaoGerencia.alvo;
  const impedimento=avaliar(item,nova,alvo)||pendenciasTecnicas(nova,selecionadas).find(p=>p.campo===alvo)?.pergunta;
  let manter=!!impedimento,motivo=impedimento;
  if(!impedimento){
   const ordemCega=require('node:crypto').randomInt(2),par=ordemCega?[nova,item]:[item,nova];
   const juiz=ask('Compare estas alternativas sem presumir qual veio primeiro. Compare clareza da decisão, fidelidade ao briefing, naturalidade e suporte nas fontes. Escolha empate se não houver ganho observável. Dê um motivo curto, sem propor redação. '+JSON.stringify({pedido:meta.pedido,criterio:ordem.criterio,alvo,A:trilha.texto(par[0]),B:trilha.texto(par[1]),fontes:trechosParaRedacao}),objectCompare(),{});
   function objectCompare(){return object({preferida:{type:'string',enum:['A','B','empate']},motivo:string})}
   manter=juiz.preferida!==(ordemCega?'A':'B');motivo=juiz.motivo;
  }
  if(!manter)item=nova;
  tentativaRecusada=manter?{alvo,texto:camposDaPeca(nova)[alvo],motivo}:undefined;
  trilha.registrar(gerente,(manter?"Preservou a versão anterior":"Selecionou a candidata")+" · "+motivo,trilha.texto(item));
  // Se a candidata perdeu, a pendência vigente ainda pertence ao texto preservado.
  if(!manter)parecer=revisar(item,ordem,meta,selecionadas,parecer.motivo);
  const abertas=pendenciasTecnicas(item,selecionadas);
  if(abertas.length)parecer={ajuste:true,motivo:abertas.map(p=>p.campo+' · '+p.pergunta).join(' ')};
  registrarParecer(parecer,rodada);
 }
 if(parecer.ajuste)trilha.registrar("Gerência de Marketing","Encaminhou a pendência à revisão humana após duas rodadas · "+parecer.motivo);
 return {item,parecer};
}
module.exports={ciclo,trechosParaCampo};
