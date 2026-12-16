function pendenciaMidia(pedido){
 const texto=pedido.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const links=Array.from(texto.matchAll(/https?:\/\/[^\s<>"']+/g),m=>m[0]);
 const video=links.some(link=>{try{
  const url=new URL(link),hostname=url.hostname.replace(/^(?:www\.|m\.)/,'');
  return /^(?:youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|(?:vm\.|vt\.)?tiktok\.com)$/.test(hostname)||hostname==='instagram.com'&&/^\/(?:reels?|tv)\//.test(url.pathname);
 }catch{return false}});
 if(!video)return null;
 const registros=[...texto.matchAll(/\b(transcricao|trecho transcrito|descricao visual da equipe|descricao das cenas|complemento do pedido)\s*:\s*/gu)];
 const partes=registros.map((m,i)=>({tipo:m[1],valor:texto.slice(m.index+m[0].length,registros[i+1]?.index).trim()}));
 const instrucoes=[texto.slice(0,registros[0]?.index),...partes.filter(p=>p.tipo==='complemento do pedido').map(p=>p.valor)].join('\n');
 const instrucao=instrucoes.replace(/https?:\/\/[^\s<>"']+/g,'').replace(/\b(?:nao (?:precisa|e preciso) (?:de )?(?:transcrever|transcricao)|sem transcrever)\b/g,'').trim();
 if(!instrucao.replace(/[\s.,;:!?-]/g,''))return {tipoPendencia:'contexto',texto:'Como você quer usar esse link na peça? Se precisar das falas do vídeo, cole também o trecho ou a transcrição.'};
 const depende=/\b(?:transcrev\w*|transcri\w*|assista|assiste|assisti\w*|minutagem|o que (?:ela|ele) (?:falou|disse)|resuma|resumir|extraia|extrair)\b/.test(instrucao)||/\b(?:use|usa|baseie|basead[oa])\b.{0,45}\b(?:video|fala do video|trecho)\b/.test(instrucao);
 const entregue=valor=>{
  const conteudo=(valor||'').replace(/https?:\/\/\S+|\b\d+:\d+(?::\d+)?\b/gu,'').trim();
  return conteudo.length>=6&&/\p{L}/u.test(conteudo)&&!/^(?:nao (?:tenho|sei|consigo)|sem (?:acesso|transcricao|descricao)|(?:so |apenas |segue |aqui (?:esta|vai) )(?:tenho |recebi )?(?:(?:o|esse|este|um) )?link|(?:ainda )?vou (?:pedir|buscar|mandar|enviar|conseguir) (?:a |o )?(?:transcricao|trecho|descricao|video|material)\s*[.!…]*$)/u.test(conteudo);
 };
 const instrucaoVisual=instrucao.replace(/\b(?:nao (?:precisa |e preciso )?(?:de )?|sem )(?:(?:descrev|analis|avali|identifiq)\w*)\s+(?:(?:o|a|os|as)\s+)?(?:cenas?|imagens?|enquadramentos?|iluminacao|cortes?|montagem)\b/gu,'');
 const visual=/\b(?:o que (?:aparece|se ve)|(?:descreva|descreve|descrever|identifique|analise|avalie)\s+(?:(?:o|a|os|as)\s+)?(?:cenas?|imagens?|enquadramentos?|iluminacao|cortes?|montagem))\b/u.test(instrucaoVisual);
 if(visual&&!entregue(partes.findLast(p=>p.tipo.startsWith('descricao'))?.valor))return {tipoPendencia:'descricaoVisual',texto:'O que aparece nas cenas que devo considerar? Recebi o link. Posso trabalhar a partir da sua descrição e indicar que ela veio da equipe.'};
 const precisaDasFalas=depende&&(!visual||/\b(?:transcrev\w*|transcri\w*|falas?|disse|falou|dialogos?|narracao)\b/u.test(instrucao));
 if(precisaDasFalas&&!entregue(partes.findLast(p=>p.tipo==='transcricao'||p.tipo==='trecho transcrito')?.valor))return {tipoPendencia:'transcricao',texto:'Pode colar a transcrição ou o trecho que devo usar? Recebi o link e ainda preciso do conteúdo do vídeo para conferir as falas.'};
 return null;
}
const solicitarMidia=pedido=>pendenciaMidia(pedido)?.texto||null;
function reconstruirPedido(atual,lerAnterior){
 const partes=[],vistos=new Set([atual.id]);
 let item=atual;
 while(item.respondeA){
  if(vistos.has(item.respondeA))throw Error('Vínculo circular entre pedidos.');
  vistos.add(item.respondeA);
  const {pedido:anterior,resultado}=lerAnterior(item.respondeA);
  if(anterior.cliente!==atual.cliente||anterior.ator!==atual.ator||anterior.tipo!==atual.tipo||(atual.tipo==='mensal'&&anterior.mes!==atual.mes))throw Error('Contexto de outro pedido.');
  const rotulo={contexto:'Complemento do pedido',descricaoVisual:'Descrição visual da equipe'};
  const resposta=(rotulo[resultado.tipoPendencia]||'Trecho transcrito')+': '+item.pedido;
  if(resultado.tipoPendencia==='contexto'&&resultado.etapasConferidas?.faltantes?.length&&resultado.texto){
   partes.unshift('Pergunta da gerência: '+resultado.texto+'\n'+resposta);
  }else partes.unshift(resposta);
  item=anterior;
 }
 return [item.pedido,...partes].join('\n\n');
}
module.exports={solicitarMidia,pendenciaMidia,reconstruirPedido};
