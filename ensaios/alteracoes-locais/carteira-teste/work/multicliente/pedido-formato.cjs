function pedidoDeFormato(pedido,documentos){
 let instrucoes=String(pedido);
 for(const d of documentos){
  const titulo=d.title?.trim();
  if(!titulo||titulo.length<12)continue;
  const i=instrucoes.toLocaleLowerCase('pt-BR').indexOf(titulo.toLocaleLowerCase('pt-BR'));
  if(i<0)continue;
  const antes=instrucoes.slice(0,i);
  if(/(?:\bsobre|\btarefa|\bintitulad[ao]|\bchamad[ao]|\breferência)\s*[:“"«]?\s*$/iu.test(antes))
   instrucoes=antes+'o trabalho referenciado'+instrucoes.slice(i+titulo.length);
 }
 // Uma tarefa citada por número pode vir do acervo com o título abreviado.
 // Preserve pedidos adicionais depois do título, mesmo quando solicitam Stories.
 return instrucoes.replace(/(\bsobre\s+)(?:post|story|stories)\s*(?:\+\s*(?:post|story|stories)\s*)?\d+\s*[|│][^|│\n]+[|│]\s*([\p{L} &-]{2,60})(?=\.\s*(?:retome|consulte|confira)\s+(?:a\s+)?(?:demanda|tarefa)\s+#?\d+\b)/giu,
  (titulo,prefixo,assinatura)=>assinatura===assinatura.toLocaleUpperCase('pt-BR')&&!/\b(?:STOR(?:Y|IES)|POST|CARROSSEL)\b/u.test(assinatura)?prefixo+'o trabalho referenciado':titulo);
}
const cardinais={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10};
const numero='(?:\\d+|'+Object.keys(cardinais).join('|')+')';
const unidades={laminas:'(?:laminas?|slides?)',telas:'(?:stories|story|telas?(?: de stories)?)'};
function limitesDoFormato(pedido,campo){
 const laminasDeStory=new RegExp('\\bstor(?:y|ies)\\s+(?:em|com|de)\\s+((?:(?:ate|no maximo|pelo menos)\\s+)?'+numero+'(?:\\s*(?:a|[-–])\\s*'+numero+')?)\\s+laminas?\\b','g');
 const texto=pedido.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(laminasDeStory,'$1 telas de stories');
 const unidade=unidades[campo],valor=s=>cardinais[s]??Number(s);
 const quantidade=new RegExp('\\b(?:(?:(?:de|entre)\\s+)?('+numero+')\\s*(?:a|e|[-–])\\s*|(ate|(?:no )?maximo(?: de)?|pelo menos|(?:no )?minimo(?: de)?|mais de|menos de)\\s+)?('+numero+')\\s+'+unidade+'\\b','g');
 const ocorrencias=[...texto.matchAll(quantidade)];
 if(ocorrencias.length===2&&campo==='telas'){
  const [a,b]=ocorrencias;
  const umStory=/^(?:1|um) story$/u.test(a[0]),contaTelas=/\btelas?(?: de stories)?$/u.test(b[0]);
  const entre=texto.slice(a.index+a[0].length,b.index);
  const apos=texto.slice(b.index+b[0].length).split(/[.!?;]/u,1)[0];
  // Um Story pode ser descrito pelo número de telas que compõem a entrega.
  if(umStory&&contaTelas&&!/\b(?:mais|extra|outr[oa]|tambem|alem|adicion\w*)\b/u.test(entre+apos)&&
     (/^\s+de\s+$/u.test(entre)||/(?:\b(?:em|com)\s+|[.!?]\s*(?:prepare|crie|escreva|entregue|monte)\s+)$/u.test(entre)))ocorrencias.shift();
 }
 if(ocorrencias.length!==1)return null;
 const [,inicio,limite,fim]=ocorrencias[0],n=valor(fim);
 if(inicio)return {min:valor(inicio),max:n};
 if(limite==='ate'||limite?.includes('maximo'))return {min:1,max:n};
 if(limite==='menos de')return {min:1,max:n-1};
 if(limite)return {min:n+(limite==='mais de'?1:0),max:null};
 return {min:n,max:n};
}
function conferirQuantidade(itens,limites,nome){
 const n=itens.filter(t=>t.trim()).length;
 if(itens.length===n&&n>=limites.min&&(limites.max==null||n<=limites.max))return null;
 const alvo=limites.min===limites.max?String(limites.min):limites.max==null?'pelo menos '+limites.min:'entre '+limites.min+' e '+limites.max;
 return 'Entregue '+alvo+' '+nome+' com texto. Esta versão tem '+n+'.';
}
function solicitaCarrossel(pedido){
 let pedidoTextual=pedido;
 if(/\b(?:legenda|caption)\b/iu.test(pedido)){
  // A ficha de arte pode permitir duas fotografias sem pedir copy para as lâminas.
  pedidoTextual=pedido.replace(/\b(?:conteúdo|arte|formato visual|referência visual)\s*:\s*(?:post\s+estático(?:\s+fotográfico)?\s+ou\s+)?carrossel\s+(?:de|com)\s+(?:(?:no máximo|até)\s+)?(?:\d+|duas|três|quatro)\s+(?:fotos|imagens)\s*[,;]?\s*sem\s+(?:lettering|texto)\b/giu,'formato fotográfico');
 }
 const restante=pedidoTextual.replace(/\b(?:legenda|caption)\s+(?:externa\s+)?(?:(?:de|do|desse|deste)\s+|para\s+(?:(?:o|um|esse|este)\s+)?)carrossel\b/giu,'legenda');
 if(/\bcarrossel\b/iu.test(restante))return true;
 return restante!==pedido&&/\b(?:e|também|inclua|escreva|redija|prepare|crie)\s+(?:(?:os|as|todos|todas|textos|das|dos|\d+|duas|dois|três|quatro|cinco|seis|sete|oito|nove|dez)\s+)*(?:lâminas?|cards?|slides?)\b/iu.test(restante);
}
function temasEnumerados(pedido){
 const lista=pedido.match(/\b(?:apresente|inclua|aborde|explique|mostre)\s+([^.!?\n:]+?)\s+como\s+(?:dimensões|dimensao|pilares|aspectos|frentes|formas|etapas)\b/iu)?.[1];
 if(!lista)return [];
 const itens=lista.split(/,\s*|\s+e\s+/iu).map(t=>t.trim()).filter(Boolean);
 return itens.length>=2&&itens.every(t=>t.split(/\s+/u).length<=6)?[...new Set(itens)]:[];
}
function conviteExplicito(bloco){
 const texto=bloco.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 return /(?:^|[.!?]\s+|\be\s+)(?:(?:voce pode|voces podem|podemos) participar|participem?)\s*:\s*(?:compartilhe|colabore|envie|contribua|ajude|converse|acompanhe|doe)m?\s+\p{L}/u.test(texto);
}
function conferirTemasNosFormatos(temas,blocos,infer){
 if(!temas.length)return [];
 const normal=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const termosCorridos=s=>' '+(normal(s).match(/[\p{L}\p{N}]+/gu)||[]).join(' ')+' ';
 const trechos=blocos.flatMap(bloco=>bloco.split(/[.!?;\n]/u)).map(termosCorridos);
 const conviteComExemplo=blocos.some(conviteExplicito);
 const semMencao=temas.filter(t=>{
  if(normal(t)==='participacao')return !conviteComExemplo;
  if(normal(t)==='escuta'&&blocos.some(bloco=>
   /(?:^|[.:!?\n]\s*|,\s*)escutar (?:e|significa|envolve) (?:prestar atencao|ouvir|acolher)\b/u.test(normal(bloco))))return false;
  return !trechos.some(s=>s.includes(termosCorridos(t)));
 });
 if(!semMencao.length)return [];
 const {object}=require('../consulta-editorial.cjs'),{units}=require('./afirmacoes.cjs');
 const frases=blocos.flatMap(units);
 const opcoes={type:'string',enum:['ausente',...frases.map((_,i)=>'F'+(i+1))]};
 const termos=Object.fromEntries(semMencao.map((tema,i)=>['tema'+(i+1),tema]));
 const r=infer('Localize onde a sequência realiza cada tema explicitamente pedido. Aceite sinônimo ou ação concreta que o expresse. Só proximidade temática é insuficiente. Para cada tema escolha a frase pertinente, ou ausente. '+JSON.stringify({termos,frases:Object.fromEntries(frases.map((s,i)=>['F'+(i+1),s]))}),object(Object.fromEntries(Object.keys(termos).map(k=>[k,opcoes]))));
 return Object.entries(termos).filter(([k])=>!opcoes.enum.slice(1).includes(r[k])).map(([,tema])=>'Falta apresentar na sequência o tema pedido pela equipe: '+tema+'. Use palavras que façam sentido para o público.');
}
function distribuirTemas(temas,telas){
 if(!telas.length||temas.length<telas.length)return [];
 // Conserva a ordem pedida e aproxima temas vizinhos quando eles dividem uma tela.
 return telas.map((campo,i)=>({campo,temas:temas.slice(Math.floor(i*temas.length/telas.length),Math.floor((i+1)*temas.length/telas.length))}));
}
function conferirConviteFinal(pedido,telas,inferir,referencias=[]){
 const fechamento=/\b(?:encerramento|fechamento|finaliz(?:e|ar)|termin(?:e|ar)|encerr(?:e|ar))\s+com\s+(?:um[a]?\s+)?(?:convite|cta|chamada (?:para (?:a )?|à )ação)\b/giu;
 const solicitado=[...pedido.matchAll(fechamento)].some(m=>!/(?:\bnão(?: (?:precisa|deve)(?: de)?)?|\bnem|\bevit(?:e|ar))\s*$/iu.test(pedido.slice(0,m.index)));
 if(!telas.length)return [];
 const {object}=require('../consulta-editorial.cjs'),{units}=require('./afirmacoes.cjs');
 const canais=texto=>[...new Set((texto.match(/\b(?:linkedin|instagram|youtube|facebook|tiktok|site|blog)\b/giu)||[]).map(s=>s.toLowerCase()))];
 const encaminhamentos=units(telas.at(-1)).filter(f=>
  /\b(?:post|artigo|vídeo|matéria|conteúdo|publicação)\s+complet[oa]\b/iu.test(f)||
  (/\b(?:saiba mais|leia|assista|confira|veja|acesse)\b/iu.test(f)&&canais(f).length));
 const prometePeca=encaminhamentos.length>0;
 if(!solicitado&&!prometePeca)return [];
 const falta=['Falta o convite solicitado no encerramento. Termine a última tela com uma ação concreta e coerente com a sequência.'];
 const frases=units(telas.at(-1)).filter(s=>{
  const dirigido=/\?|\b(?:você|vocês|se quiser|vamos|que tal|convidamos|convida|convite|com a gente|com você)\b/iu.test(s);
  const relato=/^\s*(?:a gente|nós)\s+\p{L}+/iu.test(s);
  const generalizacao=/\b(?:ajudam? (?:a|todos)|contribu(?:i|em) para|são importantes para)\b/iu.test(s);
  return dirigido||(!relato&&!generalizacao)||/[,;:]\s*(?:participe|converse|compartilhe|venha|conte|veja|saiba|confira)\b/iu.test(s);
 });
 if(!frases.length)return falta;
 const opcoes=frases.map((_,i)=>'F'+(i+1));
 const fontes=prometePeca?[{id:'pedido',text:pedido},...referencias.flatMap(r=>{
  if(!r.id||!r.text)return [];
  const trechos=units(r.text).filter(f=>canais(f).length||/\b(?:artigo|matéria|complet[oa])\b/iu.test(f));
  return trechos.length?[{id:r.id,titulo:r.title,text:trechos.join('\n')}]:[];
 })]:[];
 const orientacao=prometePeca?' O texto remete o leitor a outra peça. Identifique a fonte e copie em evidencia o trecho literal que confirma a peça de destino e o canal para esta campanha. Uma publicação anterior avulsa não confirma o encaminhamento atual. Se faltar esse vínculo, escolha ausente.':'';
 const vinculo=prometePeca?{fonte:{type:'string',enum:['ausente',...new Set(fontes.map(f=>f.id))]},evidencia:{type:'string'}}:{};
 const r=inferir('A última tela precisa convidar o leitor a realizar uma ação pertinente ao tema do pedido. Indique a frase que faz o convite, inclusive em linguagem indireta. Uma afirmação sobre o que a organização já faz ou sobre o que o público faria não é um convite por si. Se não houver convite, escolha ausente.'+orientacao+' '+JSON.stringify({pedido,ultimaTela:Object.fromEntries(opcoes.map((id,i)=>[id,frases[i]])),...(prometePeca&&{fontes})}),object({convite:{type:'string',enum:['ausente',...opcoes]},...vinculo}));
 if(prometePeca&&(!r.evidencia?.trim()||!fontes.some(f=>f.id===r.fonte&&f.text.includes(r.evidencia.trim()))||
  !canais(encaminhamentos.join(' ')).every(c=>canais(r.evidencia).includes(c))))return ['Tela '+telas.length+': o convite encaminha a outra peça sem confirmação do destino. Use uma ação executável nesta tela ou confirme no briefing a peça e o canal.'];
 return opcoes.includes(r.convite)?[]:falta;
}
module.exports={pedidoDeFormato,limitesDoFormato,conferirQuantidade,solicitaCarrossel,temasEnumerados,conferirTemasNosFormatos,distribuirTemas,conferirConviteFinal,conviteExplicito};
