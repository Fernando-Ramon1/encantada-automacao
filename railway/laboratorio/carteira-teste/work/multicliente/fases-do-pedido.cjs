function etapasPedidas(pedido){
 const partes=pedido.split(/\n\n(?=(?:Pergunta da gerência|Complemento do pedido|Trecho transcrito|Descrição visual da equipe):)/u);
 const lista=texto=>{
  const trecho=texto.match(/\b(?:acompanhe|explique|descreva|aborde|inclua|cubra|detalhe|mostre)\s+(?:as\s+)?(?:etapas|fases)\s*(?:de\s+|:\s*)([^.!?\n]+)/iu)?.[1];
  const itens=trecho?.split(/,|\s+e\s+/iu).map(s=>s.trim()).filter(Boolean)||[];
  return itens.length>=2&&itens.length<=12?itens:[];
 };
 let etapas=lista(partes[0]);
 for(const parte of partes.slice(1)){
  const resposta=parte.match(/^(?:Pergunta da gerência:[^\n]*\n)?Complemento do pedido:[ \t]*([\s\S]+)$/u)?.[1];
  if(!resposta)continue;
  for(const frase of resposta.split(/[.!;\n]/u).map(s=>s.trim())){
   const novas=lista(frase);
   if(novas.length&&/^(?:acompanhe|explique|descreva|aborde|inclua|cubra|detalhe|mostre)\s/iu.test(frase)){etapas=novas;continue}
   const retirar=frase.match(/^(?:pode\s+(?:tirar|retirar|omitir)|tire|retire|omita|ignore|deixe de fora)\s+(?:a\s+)?(?:(?:etapa|fase)\s+de\s+)?(.+?)(?:\s+(?:da legenda|desta peça))?$/iu)?.[1];
   if(retirar)etapas=etapas.filter(e=>e.localeCompare(retirar,'pt-BR',{sensitivity:'base'})!==0);
  }
 }
 return etapas;
}
function campanhaNomeada(pedido,cliente){
 const citada=pedido.match(/\bcampanha\s+[“"]([^”"\n]{2,100})[”"]/iu);
 if(citada)return citada[1].trim();
 if(!cliente)return '';
 const trecho=pedido.match(/\bcampanha\s+(\p{Lu}[^.!?\n]{1,120})/u)?.[1]?.trim();
 if(!trecho)return '';
 const vinculo=' '+trecho.toLocaleLowerCase('pt-BR');
 for(const preposicao of [' da ',' do ']){
  const sufixo=preposicao+cliente.toLocaleLowerCase('pt-BR');
  if(vinculo.endsWith(sufixo))return trecho.slice(0,-sufixo.length).trim();
 }
 return '';
}
function termosDaFase(etapa){
 const nome=etapa.toLocaleLowerCase('pt-BR');
 const alternativas={compra:['aquisição','licitação','definição de fornecedor','seleção de fornecedores','escolha do fornecedor'],entrega:['recebimento','vistoria final'],canteiro:['instalação'],projeto:['dimensionamento']};
 return [nome,...(alternativas[nome]||[])];
}
function mencionaFase(texto,etapa){
 if(etapa.toLocaleLowerCase('pt-BR')==='entrega')texto=textoDaEntrega(texto);
 const palavras=' '+texto.toLocaleLowerCase('pt-BR').replace(/[^\p{L}]+/gu,' ')+' ';
 return termosDaFase(etapa).some(termo=>palavras.includes(' '+termo+' '));
}
function textoDaEntrega(texto){
 // O trabalho feito depois da entrega pode aparecer no mesmo documento que o recebimento.
 return texto.split(/[.;\n]+/u).flatMap(frase=>{
  const posterior=/\b(?:após|depois d[ae]|posteriormente [aà])\s+(?:a\s+)?entrega\b|\bno pós[- ]obra\b/iu.exec(frase);
  if(!posterior)return [frase];
  const antes=frase.slice(0,posterior.index);
  return /\b(?:na|durante a|no ato da) entrega\b/iu.test(antes)?[antes]:[];
 }).join(' ');
}
const vocabularioOperacional={
 projeto:/\b(?:projetos?|desenho|dimensiona\p{L}*|especifica\p{L}*)\b/iu,
 compra:/\b(?:compra\p{L}*|aquisi\p{L}*|cotaç\p{L}*|orçamento|encomenda\p{L}*|fornecedor\p{L}*|licitaç\p{L}*|pedido de material)\b/iu,
 canteiro:/\b(?:canteiro|obra|montagem|instalação)\b/iu,
 entrega:/\b(?:entrega\p{L}*|recebimento|aceite|vistoria final|inspeção final|comissionamento)\b/iu
};
function podeSituarFase(texto,etapa){
 const nome=etapa.toLocaleLowerCase('pt-BR');
 if(nome==='entrega')texto=textoDaEntrega(texto);
 const termos=vocabularioOperacional[nome];
 return !termos||termos.test(texto)||mencionaFase(texto,etapa);
}
function organizacaoDoPedido(pedido){
 return pedido.match(/\b(?:papel|função|responsabilidade) d[ao] (\p{Lu}[\p{L}\d-]*(?:[ \t]+(?:(?:d[aeo]s?|e)[ \t]+)?\p{Lu}[\p{L}\d-]*)*)/u)?.[1];
}
function passagensDaOrganizacao(pedido,refs){
 const nome=organizacaoDoPedido(pedido);
 if(!nome)return [];
 const nomeNormal=nome.toLocaleLowerCase('pt-BR');
 const encontradas=[];
 for(const r of refs){
  if(r.id==='B'||r.type==='cadastro de tarefa'||String(r.estado)==='40')continue;
  for(const linha of r.text.split('\n')){
   if(!linha.toLocaleLowerCase('pt-BR').includes(nomeNormal))continue;
   const frases=require('./afirmacoes.cjs').units(linha);
   const i=frases.findIndex(s=>s.toLocaleLowerCase('pt-BR').includes(nomeNormal));
   if(i<0)continue;
   const trecho=frases.slice(Math.max(0,i-1),i+7).join(' ');
   if(trecho.length<=2400){encontradas.push({fonte:r.id,organizacao:nome,trecho});break}
  }
  if(encontradas.length===4)break;
 }
 return encontradas;
}
function percursoPedido(pedido){
 const m=pedido.match(/\b(?:mostre|descreva|explique|conte)\s+(?:(?:o que (?:acontece|ocorre)|o (?:trajeto|percurso|fluxo))\s+)entre (?:a|o) ([\p{L}-]+) e (?:a|o) ([\p{L}-]+)\b/iu);
 return m?m.slice(1):[];
}
function referenciasPorEtapa(pedido,refs){
 const explicitas=etapasPedidas(pedido);
 const etapas=explicitas.length?explicitas:percursoPedido(pedido);
 const documentos=refs.filter(r=>r.id!=='B'&&r.type!=='cadastro de tarefa'&&String(r.estado)!=='40');
 return etapas.map(etapa=>{
  const passagens=[];
  for(const fonte of documentos){
   const frases=require('./afirmacoes.cjs').units(fonte.text);
   const candidatas=frases.filter(frase=>vocabularioOperacional[etapa.toLocaleLowerCase('pt-BR')]?podeSituarFase(frase,etapa):mencionaFase(frase,etapa));
   candidatas.sort((a,b)=>Number(mencionaFase(b,etapa))-Number(mencionaFase(a,etapa)));
   for(const trecho of [...new Set(candidatas)].filter(s=>s.length<=1000).slice(0,2)){
    passagens.push({fonte:fonte.id,trecho,contextoNoParagrafo:require('./afirmacoes.cjs').contextoDaPassagem(fonte.text,trecho)});
   }
  }
  return {etapa,consultar:[...new Set(passagens.map(p=>p.fonte))],passagens};
 });
}
module.exports={etapasPedidas,termosDaFase,mencionaFase,podeSituarFase,referenciasPorEtapa,campanhaNomeada,percursoPedido,organizacaoDoPedido,passagensDaOrganizacao};
