const {ask,string,object,array}=require('../consulta-editorial.cjs');
const normalizar=texto=>String(texto||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const compacto=texto=>String(texto||'').replace(/\s+/gu,' ').trim();
const sitio=/\b(?:site|website|home|landing page|paginas? de (?:servico|produto))\b/u;
function chaveDaPagina(pagina){
 const chave=normalizar(compacto(pagina)).replace(/[.:]+$/u,'').trim();
 return /^(?:home(?:page)?|pagina inicial|banner (?:da |de |na )?(?:home(?:page)?|pagina inicial)|home\s*[-·/]\s*banner)$/u.test(chave)?'home':chave;
}

function localizar(pedido,docs,tarefas,consultar=ask){
 const texto=normalizar(pedido),principal=texto.split('complemento do pedido:')[0];
 if(!sitio.test(principal)||!/\b(?:revis(?:ar|e|ao|amos)|refac(?:ao|a)|ajust(?:ar|e|es)|reescrev(?:er|a))\b/u.test(principal))return;
 if(!/\b(?:textos?|redacao|copy|conteudos?)\b/u.test(principal))return;
 const ids=new Set(principal.match(/\b\d{6,9}\b/g)||[]);
 const fontes=[];
 function incluir(id,titulo,conteudo){
  const trecho=String(conteudo||'').trim();
  const valor=normalizar(trecho);
  if(id!=='B'&&/\b(?:cliente|equipe) (?:vai definir|definira) os textos\b/.test(valor)&&
     !/(?:texto (?:original|atual)|redacao (?:atual|anterior)|home|banner|pagina[^:\n]{0,35})\s*:|["“«]/u.test(valor))return;
  if(trecho)fontes.push({id,titulo,trecho});
 }
 // O pedido pode conter os originais, inclusive numa resposta de continuação.
 const inicio=pedido.search(/complemento do pedido\s*:|(?:^|[.\n]\s*|\b)(?:banner|home|página[^:\n]{0,55}|original|texto atual|texto original)\s*:|[“«"]/iu);
 if(inicio>=0)incluir('B','Texto fornecido pela equipe',pedido.slice(inicio));
 docs.forEach((d,i)=>{
  if(d.task&&ids.size&&!ids.has(String(d.task)))return;
  if(ids.has(String(d.task))||sitio.test(normalizar(d.title)))incluir(d.key||'D'+(i+1),d.title,d.excerpt);
 });
 for(const t of tarefas)if(t.situation!==40&&ids.has(String(t.id)))incluir('T'+t.id,t.title,t.description||t.excerpt);
 const schema=object({originais:array(object({pagina:string,fonte:string,texto:string}))});
 const encontrados=fontes.length?consultar('Localize redações já escritas para as páginas que a equipe quer revisar. Transcreva literalmente o texto completo disponível de cada banner ou página, inclusive as quebras de linha. Informe a página e o ID da fonte. Instruções de trabalho, descrições de tarefa, tema, intenção futura de definir o texto e pedidos de aprovação não são redações originais. Se houver só isso, devolva uma lista vazia. Se um item não tiver original identificável, omita-o. Não complete textos. '+JSON.stringify({pedido,fontes}),schema).originais:[];
 const vistos=new Set();
 const originais=(Array.isArray(encontrados)?encontrados:[]).flatMap(o=>{
  const exato=String(o.texto||'').trim(),fonte=fontes.find(f=>f.id===o.fonte);
  const chave=chaveDaPagina(o.pagina)+'\n'+compacto(exato);
  if(!fonte||!exato||!fonte.trecho.includes(exato)||!compacto(o.pagina)||vistos.has(chave))return [];
  if(/\b(?:revisar e aprovar|acionar (?:um |o )?desenvolvedor|(?:cliente|equipe) (?:vai definir|definira)|preciso revisar|conforme o combinado|faca a revisao)\b/u.test(normalizar(exato)))return [];
  vistos.add(chave);
  return [{pagina:compacto(o.pagina),fonte:o.fonte,texto:exato}];
 });
 const contagem=principal.match(/\b(duas|tres|quatro|cinco|[2-9]) paginas de (?:servico|produto)/);
 const quantidade=contagem?(Number(contagem[1])||({duas:2,tres:3,quatro:4,cinco:5})[contagem[1]])+Number(/\b(?:home|banner)\b/.test(principal)):0;
 if(originais.length){
  const complementos=pedido.split(/complemento do pedido\s*:/iu);
  const ultimo=complementos.length>1?complementos.at(-1).trim():'';
  return escopo(originais,quantidade,ultimo);
 }
 const paginas=quantidade===4&&/\btres paginas de servico|\b3 paginas de servico/.test(principal)?'do banner da home e das três páginas de serviços':'das páginas mencionadas no pedido';
 return {pergunta:'Quais são os textos originais '+paginas+'? Pode colá-los aqui, identificando cada página, ou indicar o arquivo no acervo. A busca deste pedido não localizou uma redação que eu possa comparar antes e depois.'};
}
function escopo(originais,quantidade,complemento=''){
 const paginas=new Set(originais.map(o=>chaveDaPagina(o.pagina)));
 for(const pagina of paginas){
  const versoes=originais.filter(o=>chaveDaPagina(o.pagina)===pagina);
  if(versoes.length>1){
   const separador=complemento.indexOf(':');
   if(separador>0&&chaveDaPagina(complemento.slice(0,separador))===pagina){
    const escolhido=versoes.find(o=>compacto(o.texto)===compacto(complemento.slice(separador+1)));
    if(escolhido){
     originais=originais.filter(o=>chaveDaPagina(o.pagina)!==pagina||o===escolhido);
     continue;
    }
   }
   return {conflito:true,pergunta:'Encontrei versões diferentes para '+versoes[0].pagina+'. Qual é o original que devo revisar? Cole a versão escolhida, identificando a página.\n\n'+versoes.map(v=>v.fonte+' · '+v.texto).join('\n\n')};
  }
 }
 const faltam=quantidade-paginas.size;
 return {originais,quantidade,pendencia:faltam>0?'O pedido abrange '+quantidade+' páginas ou blocos. Localizei texto para '+paginas.size+'. '+(faltam===1?'Falta 1 original.':'Faltam '+faltam+' originais.')+' Envie o material restante para completar a revisão.':''};
}
function parecerParcial(parecer,pendencia){
 if(!pendencia)return parecer;
 // A quantidade vem dos blocos identificados. A gerência continua responsável pela redação.
 const trechos=require('./afirmacoes.cjs').units(parecer);
 const esperado=Number(pendencia.match(/\bFaltam? (\d+) origina/iu)?.[1]);
 const numeros={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9};
 const incorreto=s=>{
  const t=normalizar(s);
  if(!/\b(?:faltam?|restam?|localizar|pendentes?|sem textos?|sem originais?|ainda precisam)\b/u.test(t))return false;
  return [...t.matchAll(/\b(uma?|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|\d+)\s+(?:outras?\s+)?(?:paginas?|blocos?|originais?|textos?)\b/gu)].some(m=>(numeros[m[1]]||Number(m[1]))!==esperado);
 };
 return [...trechos.filter(s=>!esperado||!incorreto(s)),pendencia].join(' ');
}
function retomar(anterior,pedido,consultar=ask){
 const originais=anterior.revisaoSite.map(r=>({pagina:r.pagina,fonte:r.fonte==='B'&&anterior.id?'B-'+anterior.id:r.fonte,texto:r.depois,...(anterior.id?{versaoAntes:anterior.id}:{})}));
 const novos=localizar('Revisar os textos das páginas do site. Complemento do pedido: '+pedido,[],[],consultar);
 if(novos?.conflito)return novos;
 for(const r of novos?.originais||[]){
  const indice=originais.findIndex(x=>chaveDaPagina(x.pagina)===chaveDaPagina(r.pagina));
  if(indice<0)originais.push(r);else originais[indice]=r;
 }
 return escopo(originais,anterior.quantidadeSite||0);
}
function referencias(ledger,tarefas,originais,anterior){
 const usadas=new Set(originais.map(r=>r.fonte));
 const anteriores=(anterior?.fontesSite||[]).map(f=>f.id==='B'?{...f,id:'B-'+anterior.id,title:'Texto fornecido no pedido anterior'}:f);
 const refs=new Map([...anteriores,...ledger].filter(f=>usadas.has(f.id)).map(f=>[f.id,f]));
 for(const t of tarefas){
  const id='T'+t.id;
  if(t.situation!==40&&refs.has(id)&&(t.description||t.excerpt))refs.set(id,{...refs.get(id),text:compacto(t.description||t.excerpt)});
 }
 return [...refs.values()];
}
function revisar(originais,pedido,regras,escrever=require('../consulta-editorial.cjs').escrever){
 return originais.map(original=>{
  const resposta=escrever('Revise o texto da página para o público do site seguindo o pedido e as orientações. Preserve os fatos e o significado do original. Entregue o texto revisado completo e uma explicação curta das alterações. Se o texto já atender ou o ajuste for de outra página, mantenha-o e explique. '+JSON.stringify({original,pedido,regras}),object({depois:string,mudanca:string}));
  if(!resposta.depois?.trim()||!resposta.mudanca?.trim())throw Error('A revisão da página não trouxe texto e justificativa.');
  return {...original,depois:resposta.depois.trim(),mudanca:resposta.mudanca.trim()};
 });
}
module.exports={localizar,revisar,retomar,referencias,parecerParcial};
