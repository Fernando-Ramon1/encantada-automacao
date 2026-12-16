function dispensaConteudoDaPublicacao(texto){
 const instrucao=texto.normalize('NFD').replace(/\p{M}/gu,'').trim();
 return /^(?:(?:use|usar|inclua|incluir|coloque) (?:o |esse |este )?link (?:apenas|so|somente) (?:no (?:final|fechamento)|como (?:link|destino))|(?:ignore|desconsidere) (?:a publicacao|o post|o link))[.!]?$/iu.test(instrucao);
}
function pendenciaMidia(pedido){
 const texto=pedido.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const registros=[...texto.matchAll(/\b(transcricao|trecho transcrito|descricao visual da equipe|descricao das cenas|conteudo da publicacao|complemento do pedido|pergunta anterior do fluxo)\s*:\s*/gu)];
 const partes=registros.map((m,i)=>({tipo:m[1],valor:texto.slice(m.index+m[0].length,registros[i+1]?.index).trim()}));
 const instrucoes=[texto.slice(0,registros[0]?.index),...partes.filter(p=>p.tipo==='complemento do pedido').map(p=>p.valor)].join('\n');
 const links=Array.from(instrucoes.matchAll(/https?:\/\/[^\s<>"']+/g),m=>m[0]);
 const publicacao=links.some(link=>{try{
  const url=new URL(link);return /^(?:www\.|m\.)?instagram\.com$/u.test(url.hostname)&&/^\/p\/[^/]+/u.test(url.pathname);
 }catch{return false}});
 const video=links.some(link=>{try{
  const url=new URL(link),hostname=url.hostname.replace(/^(?:www\.|m\.)/,'');
  return /^(?:youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|(?:vm\.|vt\.)?tiktok\.com)$/.test(hostname)||hostname==='instagram.com'&&/^\/(?:reels?|tv)\//.test(url.pathname);
 }catch{return false}});
 if(!video&&!publicacao)return null;
 const instrucao=instrucoes.replace(/https?:\/\/[^\s<>"']+/g,'').replace(/\b(?:nao (?:precisa|e preciso) (?:de )?(?:transcrever|transcricao)|sem transcrever)\b/g,'').trim();
 if(!instrucao.replace(/[\s.,;:!?-]/g,''))return {tipoPendencia:'contexto',texto:publicacao?'Como você quer usar essa publicação do Instagram na peça?':'Como você quer usar esse link na peça? Se precisar das falas do vídeo, cole também o trecho ou a transcrição.'};
 const depende=/\b(?:transcrev\w*|transcri\w*|assista|assiste|assisti\w*|minutagem|o que (?:ela|ele) (?:falou|disse)|resuma|resumir|extraia|extrair)\b/.test(instrucao)||/\b(?:use|usa|baseie|basead[oa])\b.{0,45}\b(?:video|fala do video|trecho)\b/.test(instrucao);
 const entregue=valor=>{
  const conteudo=(valor||'').replace(/https?:\/\/\S+|\b\d+:\d+(?::\d+)?\b/gu,'').trim();
  return conteudo.length>=6&&/\p{L}/u.test(conteudo)&&!/^(?:nao (?:tenho|sei|consigo)|sem (?:acesso|transcricao|descricao)|(?:so |apenas |segue |aqui (?:esta|vai) )(?:tenho |recebi )?(?:(?:o|esse|este|um) )?link|(?:ainda )?vou (?:pedir|buscar|mandar|enviar|conseguir) (?:a |o )?(?:transcricao|trecho|descricao|video|material)\s*[.!…]*$)/u.test(conteudo);
 };
 if(publicacao){
  const querConteudo=/\bmais informacoes para\b|\b(?:resuma|extraia|aproveite|use|consulte|veja)\b[^.!?\n]{0,70}\b(?:informacoes|conteudo|legenda do post|dados da publicacao)\b/u.test(instrucao);
  const complemento=partes.findLast(p=>p.tipo==='complemento do pedido')?.valor||'';
  if(querConteudo&&!dispensaConteudoDaPublicacao(complemento)&&!entregue(partes.findLast(p=>p.tipo==='conteudo da publicacao')?.valor)){
   return {tipoPendencia:'conteudoPublicacao',texto:'Recebi o link do Instagram. Pode colar a legenda ou as informações da publicação que devo usar? Ainda não tenho esse conteúdo conferido.'};
  }
  if(!video)return null;
 }
 const instrucaoVisual=instrucao.replace(/\b(?:nao (?:precisa |e preciso )?(?:de )?|sem )(?:(?:descrev|analis|avali|identifiq)\w*)\s+(?:(?:o|a|os|as)\s+)?(?:cenas?|imagens?|enquadramentos?|iluminacao|cortes?|montagem)\b/gu,'');
 const visual=/\b(?:o que (?:aparece|se ve)|(?:descreva|descreve|descrever|identifique|analise|avalie)\s+(?:(?:o|a|os|as)\s+)?(?:cenas?|imagens?|enquadramentos?|iluminacao|cortes?|montagem))\b/u.test(instrucaoVisual);
 if(visual&&!entregue(partes.findLast(p=>p.tipo.startsWith('descricao'))?.valor))return {tipoPendencia:'descricaoVisual',texto:'O que aparece nas cenas que devo considerar? Recebi o link. Posso trabalhar a partir da sua descrição e indicar que ela veio da equipe.'};
 const precisaDasFalas=depende&&(!visual||/\b(?:transcrev\w*|transcri\w*|falas?|disse|falou|dialogos?|narracao)\b/u.test(instrucao));
 if(precisaDasFalas&&!entregue(partes.findLast(p=>p.tipo==='transcricao'||p.tipo==='trecho transcrito')?.valor))return {tipoPendencia:'transcricao',texto:'Pode colar a transcrição ou o trecho que devo usar? Recebi o link e ainda preciso do conteúdo do vídeo para conferir as falas.'};
 return null;
}
const solicitarMidia=pedido=>pendenciaMidia(pedido)?.texto||null;
function reconstruirContexto(atual,lerAnterior){
 const partes=[],complementos=[],semPublicacao=[],vistos=new Set([atual.id]);
 let publicacao;
 let alinhamentoConfirmado;
 let item=atual;
 while(item.respondeA){
  if(vistos.has(item.respondeA))throw Error('Vínculo circular entre pedidos.');
  vistos.add(item.respondeA);
  const {pedido:anterior,resultado}=lerAnterior(item.respondeA);
  if(anterior.cliente!==atual.cliente||anterior.ator!==atual.ator||anterior.tipo!==atual.tipo||(atual.tipo==='mensal'&&anterior.mes!==atual.mes))throw Error('Contexto de outro pedido.');
  if(resultado.alinhamentoCom&&require('./alinhamento-do-pedido.cjs').confirmaConversa(item.pedido,resultado.alinhamentoCom))alinhamentoConfirmado??=resultado.alinhamentoCom;
  const rotulo={contexto:'Complemento do pedido',descricaoVisual:'Descrição visual da equipe',conteudoPublicacao:'Conteúdo da publicação'};
  const complemento=resultado.tipoPendencia==='contexto'||resultado.tipoPendencia==='conteudoPublicacao'&&dispensaConteudoDaPublicacao(item.pedido);
  if(resultado.tipoPendencia==='conteudoPublicacao'&&publicacao===undefined){
   publicacao=complemento?null:{texto:item.pedido,pedido:item.id,cliente:item.cliente,informadoPor:item.ator};
  }
  const resposta=(complemento?'Complemento do pedido':rotulo[resultado.tipoPendencia]||'Trecho transcrito')+': '+item.pedido;
  if(complemento)complementos.unshift(item.pedido);
  if(resultado.tipoPendencia==='contexto'&&resultado.etapasConferidas?.faltantes?.length&&resultado.texto){
   partes.unshift('Pergunta da gerência: '+resultado.texto+'\n'+resposta);
  }else if(resultado.tipoPendencia==='contexto'&&resultado.texto){
   partes.unshift('Pergunta anterior do fluxo: '+resultado.texto+'\n\n'+resposta);
  }else partes.unshift(resposta);
  if(resultado.tipoPendencia!=='conteudoPublicacao'||complemento)semPublicacao.unshift(partes[0]);
  item=anterior;
 }
 if(publicacao){
  const enderecos=[...new Set([item.pedido,...complementos].join('\n').match(/https?:\/\/(?:www\.|m\.)?instagram\.com\/p\/[^\s<>"']+/giu)||[])];
  if(enderecos.length===1)publicacao.linkInformado=enderecos[0];
 }
 return {pedido:[item.pedido,...partes].join('\n\n'),instrucoes:[item.pedido,...complementos].join('\n\n'),...(alinhamentoConfirmado&&{alinhamentoConfirmado}),...(publicacao&&{publicacao,pedidoSemPublicacao:[item.pedido,...semPublicacao].join('\n\n')})};
}
function reconstruirPedido(atual,lerAnterior){return reconstruirContexto(atual,lerAnterior).pedido}
module.exports={solicitarMidia,pendenciaMidia,reconstruirPedido,reconstruirContexto};
