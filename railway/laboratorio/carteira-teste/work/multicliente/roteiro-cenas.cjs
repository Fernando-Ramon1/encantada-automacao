const {escrever:ask,object,string,array}=require('../consulta-editorial.cjs');
function usaCenas(pedido){
 return !/\bsem (?:locução|narração|falas?|diálogo)|\b(?:s[oó]|somente|apenas) (?:a |as |o )?(?:locução|narração|falas?|texto da locução|texto falado)\b/iu.test(pedido);
}
function fatosDoCaso(pedido,fontes,inferir=ask){
 const disponiveis=fontes.filter(f=>!['cadastro de tarefa','métrica','instrução da equipe'].includes(f.tipo));
 if(!disponiveis.length)return [];
 const passagens=disponiveis.flatMap(f=>require('./afirmacoes.cjs').units(f.trecho).flatMap(t=>t.split(/\s+(?=-\s*\d+\s*-|[-•]\s+\p{Lu})/u)).map((trecho,i)=>({chave:f.id+'.'+(i+1),id:f.id,titulo:f.titulo,trecho})));
 if(!passagens.length)return [];
 const opcao={type:'string',enum:passagens.map(p=>p.chave)};
 const dados=inferir('Identifique as passagens que descrevem o que foi registrado sobre o caso específico do pedido. Confira a identidade pelo título e pelo texto. Selecione seus identificadores. Exclua sugestões editoriais, generalidades, promessas e exemplos de outros projetos. Se não houver prova do caso, devolva lista vazia. '+JSON.stringify({pedido,passagens}),object({fatos:array(opcao)}));
 const selecionadas=new Set(dados.fatos);
 return passagens.filter(p=>selecionadas.has(p.chave)).map(({id,titulo,trecho})=>({id,titulo,trecho}));
}
function preparar(pedido,inferir=ask){
 const palavras=['','uma','duas','três','quatro','cinco','seis','sete','oito','nove','dez'];
 const m=pedido.toLowerCase().match(/\b(\d+|uma|duas|três|quatro|cinco|seis|sete|oito|nove|dez)\s+cenas?\b/u);
 const quantidade=m?(Number(m[1])||palavras.indexOf(m[1])):0;
 const cena=object({acao:string,fala:string});
 const slots=quantidade>0&&quantidade<=24?Object.fromEntries(Array.from({length:quantidade},(_,i)=>['cena'+(i+1),cena])):null;
 const documental=/\b(?:obra (?:da|do|na|no)|case (?:da|do)|caso real|(?:projeto|trabalho) (?:realizado|executado|entregue))\b/iu.test(pedido);
 const dataPedida=/\b(?:quando|cronograma|datas?|prazo|período (?:da|de)|mês (?:da|de)|previsão de (?:término|conclusão))\b/iu.test(pedido);
 const previsaoDeTermino=texto=>/(?:conclusão|conclusao|término|termino|entrega|encerramento)[^.!?]{0,100}(?:previsão|previsao|previst[ao]|estimad[ao])|(?:previsão|previsao|previst[ao]|estimad[ao])[^.!?]{0,60}(?:conclusão|conclusao|término|termino|entrega|encerramento)/iu.test(texto);
 let fatos;
 return {redigir(contexto){
  if(documental){
   fatos??=fatosDoCaso(pedido,contexto.fontes,inferir);
   if(!fatos.length)return {titulo:'Roteiro aguardando referência do caso',abertura:'',corpo:'',final:'',pendencias:'Qual documento descreve o trabalho realizado neste caso? As fontes recuperadas não sustentam as cenas e falas sobre a execução.'};
   const fontesDeRedacao=dataPedida?fatos:fatos.filter(f=>!previsaoDeTermino(f.trecho));
   contexto={...contexto,fontes:fontesDeRedacao.length?fontesDeRedacao:fatos};
   if(dataPedida&&fatos.some(f=>previsaoDeTermino(f.trecho))&&/\b(?:quando (?:terminou|foi concluíd[ao])|data (?:real|efetiva|confirmada|exata) (?:de|da) (?:conclusão|entrega|finalização|término))\b/iu.test(pedido)){
    const efetiva=fatos.some(f=>!previsaoDeTermino(f.trecho)&&/(?:concluíd[ao]|terminou|entregue|finalizad[ao]|encerrad[ao])\s+em\s+(?:\d|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/iu.test(f.trecho));
    if(!efetiva)return {titulo:'Confirmar a data de conclusão',abertura:'',corpo:'',final:'',pendencias:'A documentação indica uma previsão. Qual registro confirma a data efetiva da conclusão solicitada?'};
   }
  }
  const shape=object({titulo:string,cenas:slots?object(slots):array(cena)});
  let erro='';
  for(let i=0;i<2;i++){
   const orientacao=documental?'As fontes são passagens do caso. A ação visual também afirma fatos se pedir para mostrar um dano, causa, intervenção ou resultado real. Só mostre ocorrências documentadas. Sugira enquadramentos neutros ou cartelas quando não houver registro visual. Na falta de detalhes, limite o roteiro ao que o briefing e as passagens sustentam. ':'';
   const r=inferir('Você é o funcionário de redação. Escreva um roteiro original filmável. Para cada cena proponha uma ação visual concreta e a fala correspondente em português. Respeite o tempo total do briefing, a quantidade pedida e use as fontes específicas. Em refação, mantenha as cenas e corrija as afirmações apontadas. Nunca invente gravações ou resultados. '+orientacao+erro+JSON.stringify(contexto),shape);
   const cs=slots?Object.keys(slots).map(k=>r.cenas[k]):r.cenas;
   if(documental&&cs.every(x=>x?.acao&&x?.fala)){
    const {apresentaPrevisaoComoRealizada}=require('./fidelidade.cjs');
    const falhas=[];
    for(const frase of [r.titulo,...cs.flatMap(c=>[c.acao,c.fala])]){
     if(fatos.some(f=>apresentaPrevisaoComoRealizada(f.trecho,frase)))falhas.push({frase,motivo:'A previsão não comprova a data de execução.'});
     const garantia=/\b(?:garant(?:e[m]?|indo|iu|em|iram)|assegur(?:a[m]?|ando|ou|aram))\s+([^.;!?]+)/iu.exec(frase);
     if(garantia&&!fatos.some(f=>f.trecho.toLocaleLowerCase('pt-BR').includes(garantia[0].trim().toLocaleLowerCase('pt-BR'))))falhas.push({frase,motivo:'Descreva a intervenção documentada. Uma garantia de resultado precisa de comprovação específica.'});
    }
    if(falhas.length){
     if(i===1)return {titulo:r.titulo,abertura:'',corpo:'',final:'',pendencias:'A refação manteve uma afirmação sem comprovação. Qual trecho da documentação sustenta esta passagem? '+falhas[0].frase};
     erro='Revise a versão anterior preservando as passagens válidas. '+(!dataPedida?'O pedido dispensa a data de conclusão. Omita esse detalhe em todas as cenas e use a intervenção documentada para desenvolver o roteiro. ':'')+JSON.stringify({anterior:r,problemas:falhas})+' ';
     continue;
    }
   }
   if(cs.length&&(!quantidade||cs.length===quantidade)&&cs.every(x=>x?.acao.trim()&&x?.fala.trim()))return {titulo:r.titulo,abertura:'',corpo:cs.map((c,i)=>'Cena '+(i+1)+'\nAção: '+c.acao.trim()+'\nFala: '+c.fala.trim()).join('\n\n'),final:''};
   erro='Preencha todas as cenas, ações e falas. ';
  }throw Error('Faltam cenas com ação e fala no roteiro.');
 }};
}
module.exports={preparar,usaCenas,fatosDoCaso};
