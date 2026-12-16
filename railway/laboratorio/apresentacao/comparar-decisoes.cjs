const {planejarTroca,checarTroca}=require("./alternativas-cena.cjs");
const {inferencias,repeticoes}=require("./revisar-mes.cjs");
const {avaliarPublico}=require("./leitura-publica.cjs");
const {incompleto}=require("./formato.cjs");
const {autoria,registroLiteral}=require("./criterios-autorais.cjs");
function termos(s){return new Set((String(s).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!"quando para como voce pela pelo dias qual quem esta mais suas essa pela esse eles fazer antes depois sobre reuniao equipe trabalho".split(" ").includes(w)))}
function leitura(f){
 const s=[f.titulo,f.gancho,f.cta].join(" ").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
 return {transicao:/reuniao|reunioes|ao sair|apos a conversa/.test(s),corpo:/corpo|corporal|tensao|rigid|ombro|pescoco|mandibula|costas|olhos cansad/.test(s),observar:/anot|registr|escrev|diario|caderno|perceb|sint[ao]|sentiu|notar/.test(s)};
}
function coincidencia(a,b){
 const original=registroLiteral(a),atual=registroLiteral(b);
 if(original && atual)return {tipo:"cena repetida",outra:a.id,trecho:atual,referencia:original,motivo:"As duas peças propõem registrar literalmente as palavras ouvidas. Mudar o local ou o personagem preserva a mesma ação e o mesmo objeto.",forte:true};
 const p=termos(a.titulo),q=termos(b.titulo),iguais=[...p].filter(w=>q.has(w)).length;
 const comum=iguais>=2 && iguais/Math.min(p.size,q.size)>=0.6;
 const x=leitura(a),y=leitura(b);
 const acao=x.transicao&&y.transicao&&x.corpo&&y.corpo&&x.observar&&y.observar;
 if(acao||comum)return {tipo:"cena repetida",outra:a.id,trecho:b.titulo,referencia:a.titulo,motivo:acao?"As duas fichas pedem observar ou registrar uma sensação corporal na transição de uma reunião.":"Os títulos compartilham detalhes específicos. Conferir se a decisão também se repete.",forte:!!acao};
}
function revisar({state,d,ai,obj,str,registrar}){
 if(state.comparacaoFinal?.fim)return;
 const log=state.comparacaoFinal ||= {inicio:new Date(),casos:[]};
 for(const f of state.pautas){
  if(log.casos.some(x=>x.id===f.id))continue;
  const pares=state.pautas.filter(a=>a.id<f.id).map(a=>coincidencia(a,f)).filter(Boolean);
  const conf=state.conferencias.find(c=>c.id===f.id);
  const caso={id:f.id,pares,tentativas:[]};
  const confirmados=pares.filter(p=>{
   if(p.forte)return true;
   const outra=state.pautas.find(a=>a.id===p.outra);
   const r=ai("Compare o incidente concreto e a ação efetivamente pedida ao leitor nas duas fichas. Só devolva repetida=true se o leitor faz essencialmente a mesma coisa diante da mesma situação. Semelhança de palavras sozinha é insuficiente. "+JSON.stringify([outra,f].map(a=>[a.titulo,a.gancho,a.cta,a.legenda])),obj({repetida:{type:"boolean"},motivo:str}),"Conferência do par "+p.outra+" e "+f.id);
   p.parecer=r;return r.repetida;
  });
  caso.confirmados=confirmados;
  if(confirmados.length && conf.estado!=="Precisa de direção humana"){
   const antes=structuredClone(f);
   const campos=["titulo","intencao","publico","gancho","arte","legenda","cta","visual","criterio","story1","story2","fala"].filter(k=>k in f);
   const plano=planejarTroca({ai,obj,str,ficha:f,mes:state.pautas,achados:confirmados,d});
   for(const recorte of [plano.escolhida,...plano.opcoes.filter(x=>x!==plano.escolhida)]){
    const chaves=f.formato==="Carrossel"?campos.filter(k=>k!=="arte").concat(["lamina1","lamina2","lamina3"]):campos;
    const proposta=ai("Escreva material novo a partir apenas do recorte. A ação e a cena devem ser distintas daquelas já usadas neste mês. "+(f.formato==="Carrossel"?"Nos três campos de lâmina entregue o texto distinto que o público lê em cada tela. ":"")+"Descreva ações observáveis e decisões que o leitor controla. Evite interpretar silêncio, olhar, voz ou gestos alheios. Não atribua relatos a Selma nem invente ofertas ou resultados. O briefing admite cenas ilustrativas. "+JSON.stringify({recorte,briefing:d.brief,formato:f.formato,fonte:f.evidencia,evite:confirmados.map(x=>x.motivo),titulosJaUsados:state.pautas.filter(x=>x.id!==f.id).map(x=>x.titulo)}),obj(Object.fromEntries(chaves.map(k=>[k,str]))),"Novo recorte da ficha "+f.id);
    if(f.formato==="Carrossel"){proposta.arte=[1,2,3].map(i=>"Lâmina "+i+" · "+proposta["lamina"+i]).join("\n\n"); for(const k of ["lamina1","lamina2","lamina3"])delete proposta[k]}
    const candidata={...f,...proposta},problemas=state.pautas.filter(x=>x.id!==f.id).flatMap(x=>[repeticoes(x,candidata),coincidencia(x,candidata)].filter(Boolean));
    problemas.push(...autoria(candidata),...inferencias(candidata),...avaliarPublico(candidata),...checarTroca({ai,obj,str,achados:confirmados,candidata,plano}));
    if(Object.values(proposta).some(v=>!v.trim())||(f.formato==="Carrossel"&&incompleto(candidata.arte)))problemas.push({motivo:"Formato incompleto."});
    const parecer=ai("Leia apenas a ficha candidata e sua evidência. Procure afirmação causal sobre comportamento sem prova, atribuição de fala à cliente, oferta inventada ou referência incompatível. Uma ação proposta ou exemplo ilustrativo dispensa prova de que ocorreu. Se reprovar, transcreva uma frase literal da NOVA ficha e explique o problema. "+JSON.stringify(candidata),obj({apta:{type:"boolean"},trecho:str,motivo:str}),"Parecer da nova cena "+f.id);
    if(!parecer.apta)problemas.push(parecer);
    caso.tentativas.push({antes,proposta:candidata,plano:recorte,restantes:problemas,validacao:parecer});
    if(!problemas.length){Object.assign(f,candidata);caso.aplicada=true;break}
   }
  }
  if(confirmados.length){
   if(!caso.aplicada)conf.estado="Precisa de direção humana";
   conf.tentativas.push({etapa:"Comparação final das decisões",parecer:{apta:!!caso.aplicada,motivo:(caso.aplicada?"Cena substituída. ":"Necessita revisão. ")+confirmados.map(x=>"Consultar a pauta "+x.outra+" (“"+x.referencia+"”). "+x.motivo).join(" ")}});
  }
  log.casos.push(caso);
  registrar("Supervisão","Conferiu a decisão prática da ficha "+f.id+" em relação às anteriores."+(confirmados.length?(caso.aplicada?" Substituiu a cena.":" Sinalizou a repetição."):""));
 }
 log.atribuicoesDeFonte=[];
 for(const ficha of state.pautas){
   const e=ficha.evidencia;
   if(!e?.aplicacao)continue;
   const atribuidas=autoria({legenda:e.aplicacao,evidencia:e});
   if(!atribuidas.length)continue;
   log.atribuicoesDeFonte.push({id:ficha.id,antes:e.aplicacao,achados:atribuidas});
   e.aplicacao=null;
   e.estado="Aplicação editorial pendente de conferência de autoria";
 }
 log.conferenciaDaEntrega=[];
 for(const ficha of state.pautas){
   const achados=[...autoria(ficha),...inferencias(ficha),...avaliarPublico(ficha)];
   if(!achados.length)continue;
   log.conferenciaDaEntrega.push({id:ficha.id,achados});
   const conf=state.conferencias.find(c=>c.id===ficha.id);
   conf.estado="Precisa de direção humana";
   conf.tentativas.push({etapa:"Última leitura do texto entregue",parecer:{apta:false,motivo:achados.map(x=>x.trecho+" · "+x.motivo).join(" ")}});
 }
 log.fim=new Date();
}
module.exports={revisar,coincidencia};
