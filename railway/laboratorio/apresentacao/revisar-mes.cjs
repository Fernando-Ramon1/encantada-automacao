const { avaliarPublico } = require("./leitura-publica.cjs");
const { incompleto } = require("./formato.cjs");
const {planejarTroca,checarTroca}=require("./alternativas-cena.cjs");
const {autoria,sugestaoSemAfirmacao}=require("./criterios-autorais.cjs");
const publicos = ["titulo","gancho","arte","legenda","cta","fala","story1","story2"];
const texto = f => publicos.filter(k=>f[k]).map(k=>f[k]).join("\n");
const normal = s => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const frases = f => texto(f).split(/[.!?;\n]+/).map(s=>s.trim()).filter(Boolean);
const ignorar = new Set("para como quando voce uma que por dos das antes depois seja sobre foi esta isso aquele aquela mais cada sem com seu sua sao pela pelo nao entre lamina tela story reuniao equipe trabalho conversa pessoas pode".split(" "));
function termos(s) {
  return new Set((normal(s).match(/[a-z0-9]+/g)||[]).filter(w=>w.length>=3 && !ignorar.has(w)));
}
function repeticoes(a,b) {
  for(const x of frases(a)) for(const y of frases(b)){
    const p=termos(x), q=termos(y);
    const iguais=[...p].filter(w=>q.has(w)).length;
    if(iguais>=5 && iguais/Math.min(p.size,q.size)>=0.72 && iguais/Math.max(p.size,q.size)>=0.43)
      return {tipo:"cena repetida",outra:a.id,trecho:y,referencia:x,motivo:"As duas fichas retomam os mesmos detalhes da cena."};
  }
}
function inferencias(f){
  const achados=[];
  let anterior="";
  for(const s of frases(f)){
    const n=normal(s), contexto=anterior; anterior=n;
    if(/\b(?:nao (?:significa|prova|indica|mostra|demonstra|garante)|nao se pode|sera que|como (?:saber|verificar)|nao e possivel)\b/.test(n)) continue;
    const pergunta=texto(f).slice(texto(f).indexOf(s)+s.length).startsWith("?");
    const atribui=/\b(?:e|sao|como) (?:um |uma )?sina(?:l|is) (?:claro[s]? )?de (?:presenca|interesse|medo|desinteresse|cansaco|inseguranca|tensao|ansiedade|intencao|confianca|atencao|sucesso)\b/.test(n);
    if(!pergunta && (atribui && /corpo|cadeira|respira|ombro|gesto|olhar|silencio|movimento|postura|olhos|voz/.test(contexto+" "+n) || /\bo corpo (?:pode |consegue )?(?:dizer|diz|revelar) (?:mais|o que|que)/.test(n)))
      achados.push({tipo:"inferência sem sustentação",trecho:s,motivo:"Atribui significado ao comportamento observado sem evidência do vínculo."});
    if(!/[?]\s*$/.test(texto(f).slice(texto(f).indexOf(s),texto(f).indexOf(s)+s.length+1)) &&
      /\b(?:silencio|olhar|gesto|postura|voz|ombros|respiracao|expressao|corpo|tom de voz)\b/.test(n) &&
      /\b(?:prova|demonstra|revela|garante|comprova|mostra que|significa que|indica que|sinal claro|diz muito|diz que|confirm[ao] que)\b/.test(n))
      achados.push({tipo:"inferência sem sustentação",trecho:s,motivo:"O texto deduz uma conclusão a partir de um sinal observável. Conferir o nexo com a evidência disponível."});
  }
  return achados;
}
const resumo = f=>({id:f.id,titulo:f.titulo,gancho:f.gancho,legenda:f.legenda});
function analisar(f,mes,ai,obj,str,descartados=[]){
  const demais=mes.filter(x=>x.id!==f.id);
  const pares=demais.filter(x=>x.id<f.id).map(x=>repeticoes(x,f)).filter(Boolean);
  const parecer=ai("Revise a ficha à luz da evidência e do calendário. Compare com cada ficha anterior: há a mesma situação específica e a mesma decisão prática, mesmo sob outras palavras? Vocabulário comum e público comum são aceitáveis. Leia também todos os campos públicos desta ficha: há uma passagem que transforma sinal ambíguo em prova de intenção, melhora ou resultado sem evidência? Observação descritiva, pergunta aberta e negação contextual são aceitáveis. Para cada achado transcreva trecho literal da ficha e, para repetição, transcreva trecho literal da outra com seu ID. Devolva listas vazias quando não houver achado. "+JSON.stringify({ficha:f,anteriores:demais.filter(x=>x.id<f.id).map(resumo)}),
    obj({achados:{type:"array",maxItems:4,items:obj({tipo:{type:"string",enum:["cena repetida","inferência sem sustentação"]},trecho:str,outra:{type:"integer"},referencia:str,motivo:str})}}),"Leitura comparada da ficha "+f.id);
  for(const a of parecer.achados){
    if(a.trecho.trim().length<8 || !texto(f).includes(a.trecho.trim())) continue;
    if(a.tipo==="cena repetida" && !demais.some(x=>x.id===a.outra && x.id<f.id && a.referencia.trim().length>=8 && texto(x).includes(a.referencia.trim()))) continue;
    if(a.tipo==="inferência sem sustentação" && sugestaoSemAfirmacao(a.trecho)){descartados.push({...a,decisao:"Orientação ou convite sem afirmação factual. Texto preservado."});continue;}
    pares.push(a);
  }
  return [...pares,...autoria(f),...inferencias(f),...avaliarPublico(f).map(x=>({...x,tipo:"texto público"}))];
}
function revisar({state,d,ai,obj,str,registrar}){
  if(state.revisaoDoMes?.fim) return;
  const log=state.revisaoDoMes ||= {fichas:[],inicio:new Date()};
  for(const ficha of state.pautas){
    if(log.fichas.some(x=>x.id===ficha.id)) continue;
    const descartados=[];
    const achados=analisar(ficha,state.pautas,ai,obj,str,descartados);
    const caso={id:ficha.id,achados,descartados,tentativas:[]};
    if(achados.length){
      const original=structuredClone(ficha);
      const campos=["titulo","intencao","publico","visual","criterio",...publicos.slice(1)].filter(k=>k in ficha);
      let atual=achados;
      for(let i=0;i<2 && atual.length;i++){
        const mudancaCena=atual.some(a=>a.tipo==="cena repetida");
        const editar=mudancaCena?campos:campos.filter(k=>atual.some(a=>original[k].includes(a.trecho)));
        if(!editar.length) break;
        const plano=mudancaCena?planejarTroca({ai,obj,str,ficha:original,mes:state.pautas,achados:atual,d,anterior:caso.tentativas.at(-1)?.proposta}):null;
        const proposta=ai("Refaça os campos solicitados da ficha. Se a cena se repete, escolha outra situação concreta e outra decisão do leitor, compatíveis com o briefing e a mesma fonte. Mude de fato o argumento e todas as peças associadas. Se houver apenas inferência indevida, remova a conclusão sem substituir por outra suposição. Preserve data, formato, público combinado e função da evidência. No carrossel entregue três lâminas numeradas. Use cenas ilustrativas sem inventar depoimento. Não cite pareceres nos textos públicos. "+JSON.stringify({briefing:d.brief,ficha:plano?{id:ficha.id,formato:ficha.formato,evidencia:ficha.evidencia,publico:ficha.publico}:original,novoRecorteObrigatorio:plano?.escolhida,elementosDaCenaDescartada:plano?.evitar,problemas:plano?["Escreva do zero partindo exclusivamente do novo recorte. Evite os elementos da cena descartada em todos os textos."]:atual,outros:plano?[]:state.pautas.filter(x=>x.id!==ficha.id).map(resumo)}),
          obj(Object.fromEntries(editar.map(k=>[k,str]))),"Refação comparada da ficha "+ficha.id);
        const candidata={...original,...proposta};
        const restantes=analisar(candidata,state.pautas,ai,obj,str);
        if(plano) restantes.push(...checarTroca({ai,obj,str,achados:atual,candidata,plano}));
        for(const outra of state.pautas.filter(x=>x.id>ficha.id)){
          const p=repeticoes(outra,candidata); if(p) restantes.push(p);
        }
        if(Object.values(proposta).some(v=>!v.trim()) || (ficha.formato==="Carrossel" && incompleto(candidata.arte)))
          restantes.push({tipo:"formato",trecho:candidata.arte,motivo:"Campo em branco ou lâminas incompletas."});
        const validacao=ai("Avaliando esta refação: cada problema original foi resolvido, a nova cena e a ação diferem das outras, e a fonte citada ainda sustenta a decisão? Não aceite mera troca de vocabulário. Confira também que não introduz relato atribuído nem conclusão sem base. Aponte o trecho concreto se recusar. "+JSON.stringify({problemas:achados,proposta:candidata,demais:state.pautas.filter(x=>x.id!==ficha.id).map(resumo)}),obj({apta:{type:"boolean"},motivo:str}),"Validação independente da refação "+ficha.id);
        if(!validacao.apta) restantes.push({tipo:"parecer",trecho:candidata.legenda,motivo:validacao.motivo});
        caso.tentativas.push({antes:original,proposta:candidata,restantes,validacao,plano});
        if(!restantes.length){Object.assign(ficha,candidata);caso.aplicada=true;break}
        atual=[...achados,...restantes];
      }
      const conf=state.conferencias.find(c=>c.id===ficha.id);
      if(!caso.aplicada) conf.estado="Precisa de direção humana";
      conf.tentativas.push({etapa:"Revisão do mês",parecer:{apta:!!caso.aplicada,motivo:(caso.aplicada?"Refação aplicada. ":"Refação retida. ")+achados.map(a=>a.motivo).join(" ")}});
    }
    log.fichas.push(caso);
    registrar("Supervisão","Comparou a ficha "+ficha.id+" com o calendário e suas fontes. "+(achados.length?(caso.aplicada?"Aplicou a refação.":"Retida para revisão humana."):"Sem devolução."));
  }
  log.fim=new Date();
}
module.exports={revisar,inferencias,repeticoes};
