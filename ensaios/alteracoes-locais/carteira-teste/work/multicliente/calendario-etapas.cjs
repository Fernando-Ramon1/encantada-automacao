const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ask,object,array,string}=require('../consulta-editorial.cjs');
const {select,units,termosDeBusca}=require('./afirmacoes.cjs');
const {leituraDeQuestionario,respostasDoQuestionario}=require('./texto-formulario.cjs');
function gerarCalendario(etapa,nome,prompt,estrutura){
 const {calendario,...cabecalho}=estrutura.properties;
 const pautas=Object.entries(calendario.properties);
 const resultado={calendario:{}};
 function gerar(grupo){
  const primeiro=Object.keys(resultado.calendario).length===0;
  const inteiro=grupo.length===pautas.length;
  const chaves=grupo.map(([k])=>k);
  const nomeEtapa=inteiro?nome:nome+'-'+chaves[0]+'-'+chaves.at(-1);
  const instrucoes=inteiro?prompt:prompt+'\nO planejamento terá '+pautas.length+' pautas. Redija agora somente '+chaves.join(', ')+', nas posições originais do mês. Considere o calendário já produzido para manter a estratégia e evitar repetição. '+JSON.stringify(resultado);
  let parte;
  try{
   const formato=inteiro?estrutura:object({...(primeiro?cabecalho:{}),calendario:object(Object.fromEntries(grupo))});
   parte=etapa(nomeEtapa,instrucoes,formato);
   if(chaves.some(k=>!Object.hasOwn(parte?.calendario||{},k))){
    throw Object.assign(Error('Resposta sem todas as pautas do grupo '+chaves.join(', ')),{code:'RESPOSTA_ESTRUTURADA_INVALIDA'});
   }
  }catch(erro){
   if(erro.code!=='RESPOSTA_ESTRUTURADA_INVALIDA'||grupo.length===1)throw erro;
   const metade=Math.ceil(grupo.length/2);
   require('./trilha-pedido.cjs').registrar('Redação · IA','A resposta do calendário ficou incompleta. Retomou em grupos menores.',{'Pautas':chaves.join(', ')});
   gerar(grupo.slice(0,metade));gerar(grupo.slice(metade));return;
  }
  if(primeiro)for(const k of Object.keys(cabecalho))resultado[k]=parte[k];
  Object.assign(resultado.calendario,Object.fromEntries(chaves.map(k=>[k,parte.calendario[k]])));
 }
 gerar(pautas);
 return resultado;
}
function horaDePublicacao(valor){
 const texto=String(valor||'').trim();
 const hora=/^(\d{1,2})\s*(?::|h)\s*(\d{2})?$/i.exec(texto);
 if(!hora||Number(hora[1])>23||Number(hora[2]||0)>59)return {hora:'',ressalva:texto};
 return {hora:hora[1].padStart(2,'0')+':'+(hora[2]||'00'),ressalva:''};
}
function documentosDaDupla(fontes,dupla,pedido){
 const usados=new Set(dupla.flatMap(p=>p.fontes));
 const indice=fontes.map(d=>({id:d.id,title:d.arquivo||'',text:d.trecho||'',type:'documento'}));
 const tema=dupla.map(p=>[p.titulo,p.acao].join(' ')).join(' ');
 const candidatos=[...select(indice,tema,3),...select(indice,pedido,2)];
 for(const candidato of candidatos)usados.add(candidato.id);
 return fontes.filter(d=>usados.has(d.id));
}
function trechosParaRedacao(dupla,docs,pedido,mes){
 const tema=termosDeBusca(dupla.map(x=>x.titulo+' '+x.acao).join(' ')),catalogo=[];
 const indicadas=new Set(dupla.flatMap(p=>p.fontes||[]));
 for(const [id,texto] of [['B',pedido],...docs.map(d=>[d.id,trechoDoMes(d,mes,Infinity)])]){
  const trechos=texto.split(/\n+/).flatMap(p=>units(p)).filter(s=>s.length>=8);
  const candidatos=trechos.map((s,i)=>{
   const texto=s.length<=380?s:s.slice(0,380).replace(/\s+\S*$/,'');
   return {texto,i,peso:[...termosDeBusca(texto)].filter(t=>tema.has(t)).length};
  });
  for(const x of candidatos.sort((a,b)=>b.peso-a.peso||a.i-b.i).slice(0,3)){
   const conferirUso=!x.peso&&id!=='B'&&!indicadas.has(id);
   catalogo.push({chave:id+'#'+(x.i+1),id,trecho:x.texto,...(conferirUso&&{conferirUso:true})});
  }
 }
 return catalogo;
}
function conferirReferenciasIndiretas(referencias,ficha,numero,etapa,catalogo=referencias){
 const identificadores=new Set((ficha.validar||'').match(/\b[A-Z]+\d+#\d+\b/gu)||[]);
 const indiretas=catalogo.filter(r=>identificadores.has(r.chave)||(r.conferirUso&&referencias.includes(r)));
 const ausentes=[...identificadores].filter(id=>!catalogo.some(r=>r.chave===id));
 if(!indiretas.length&&!ausentes.length)return {aplicadas:referencias,pareceres:[],validar:ficha.validar};
 const campos=Object.fromEntries(['titulo','objetivo','publico','canal','formato','copy','roteiro','imagem','validar'].map(k=>[k,ficha[k]||'']));
 const estrutura=object(Object.fromEntries(indiretas.map(r=>[r.chave,object({sustenta:{type:'boolean'},campo:{type:'string',enum:Object.keys(campos)},passagem:string,motivo:string})])));
 const respostas=indiretas.length?etapa('ficha-'+numero+'-uso-das-referencias','Confira cada referência contra o conteúdo final desta ficha. Aceite paráfrases e decisões de produção que dependem do trecho. Para aceitar, cite literalmente a passagem da ficha que a referência sustenta e explique a ligação. Para validar, confirme que a fonte realmente estabelece a orientação para este escopo; uma ação ou aprovação de outra peça não se transfere automaticamente. O nome do documento e a proximidade temática, por si sós, não fundamentam o conteúdo. Se o trecho trata de outra decisão, indique sustenta=false. '+JSON.stringify({campos,referencias:indiretas}),estrutura):{};
 const pareceres=indiretas.map(r=>{
  const p=respostas[r.chave],passagem=p?.passagem?.trim()||'';
  return {referencia:r.chave,trecho:r.trecho,campo:p?.campo,passagem,motivo:p?.motivo,aplicada:p?.sustenta===true&&!!p.motivo?.trim()&&!!passagem&&!!campos[p.campo]?.includes(passagem)};
 });
 for(const id of ausentes)pareceres.push({referencia:id,aplicada:false,motivo:'Identificador ausente do catálogo de trechos da ficha.'});
 const recusadas=new Set(pareceres.filter(p=>!p.aplicada).map(p=>p.referencia));
 const validar=units(ficha.validar||'').map(frase=>{
  const semSuporte=(frase.match(/\b[A-Z]+\d+#\d+\b/gu)||[]).filter(id=>recusadas.has(id));
  if(!semSuporte.length)return frase;
  return 'Conferir com a equipe a orientação atribuída a '+[...new Set(semSuporte)].join(', ')+'. A referência disponível não comprova sua aplicação a esta pauta.';
 }).join(' ');
 return {aplicadas:catalogo.filter(r=>(referencias.includes(r)||identificadores.has(r.chave))&&!recusadas.has(r.chave)),pareceres,validar};
}
const {historicoCurto}=require('./historicos.cjs');
const resumirDocumento=d=>({id:d.id,arquivo:d.arquivo,documentoHomonimo:d.documentoHomonimo,escopo:d.escopo,trecho:d.trecho?.slice(0,850),data:d.data,estado:d.estado,coberturaCompleta:d.cobertura?.completaNoEscopo,limite:d.limiteDeLeitura||d.limite,refacoes:(d.historicos||[]).slice(0,2).map(historicoCurto)});
function trechoDoMes(documento,mes,limite){
 const texto=documento.trecho||'';
 if(!/^\d{4}-\d{2}$/.test(mes)||!texto.includes('\t'))return texto.slice(0,limite);
 const linhas=texto.split(/\r?\n/);
 const publicacao=c=>/^(?:vai ao ar(?: em)?|data de publica[çc][ãa]o|data de veicula[çc][ãa]o)$/iu.test(c.trim());
 const cabecalho=linhas.find(l=>l.split('\t').some(publicacao));
 if(!cabecalho)return texto.slice(0,limite);
 const coluna=cabecalho.split('\t').findIndex(publicacao);
 const anosDaPasta=[...new Set(String(documento.caminho||'').split(/[/\\]/u).filter(s=>/^20\d\d$/.test(s)))];
 const mesDeOrigem=anosDaPasta.length===1?anosDaPasta[0]+mes.slice(4):mes;
 let noBloco=false,temDatasDePublicacao=false;
 const correspondentes=[];
 for(const l of linhas.slice(linhas.indexOf(cabecalho)+1)){
  if(!l.trim()){noBloco=false;continue}
  const data=l.split('\t')[coluna]?.trim()||'';
  const iso=dataDePublicacao(data,mesDeOrigem);
  if(iso){temDatasDePublicacao=true;noBloco=iso.startsWith(mes+'-')}
  else if(/^\d{1,4}[-/]\d/.test(data)){temDatasDePublicacao=true;noBloco=false}
  if(noBloco)correspondentes.push(l);
 }
 if(correspondentes.length)return [cabecalho,...correspondentes].join('\n');
 return temDatasDePublicacao?'':texto.slice(0,limite);
}
function linhasDoCronograma(documento,mes){
 const linhas=trechoDoMes(documento,mes,Infinity).split(/\r?\n/);
 const cabecalho=linhas[0].split('\t'),titulo=cabecalho.findIndex(c=>/^\s*(?:tarefa\s*\/\s*peça|peça|título da peça)\s*$/iu.test(c));
 if(titulo<0||!cabecalho.some(c=>/^\s*(?:vai ao ar|data de (?:publicação|veiculação))/iu.test(c)))return [];
 const publicacao=cabecalho.findIndex(c=>/^\s*(?:vai ao ar|data de (?:publicação|veiculação))/iu.test(c));
 const doMes=linhas.slice(1).some(l=>{
  const data=l.split('\t')[publicacao]?.trim()||'';
  return dataDePublicacao(data,mes)?.startsWith(mes+'-');
 });
 if(!doMes)return [];
 const aprovacao=cabecalho.findIndex(c=>/aprova[çc][ãa]o/iu.test(c));
 const observacao=cabecalho.findIndex(c=>/observa[çc][ãa]o/iu.test(c));
 const itens=[];
 let colunasPendentes=null;
 for(const linha of linhas.slice(1)){
  const celulas=linha.split('\t');
  const nome=celulas[titulo]?.trim()||'';
  const nova=celulas.length>1&&celulas.slice(0,titulo).every(c=>!c.trim())&&nome&&!/^\d{1,2}[/-]\d|^[-•]\s/.test(nome);
  if(nova){
   itens.push({nome,publicacao:celulas[publicacao]?.trim()||'',aprovacao:celulas[aprovacao]?.trim()||'',colunaAprovacao:cabecalho[aprovacao]?.trim(),observacoes:[celulas[observacao]?.trim()].filter(Boolean)});
   colunasPendentes=celulas.length===titulo+1?celulas.length:null;
  }else if(itens.length&&linha.trim()){
   const item=itens.at(-1);
   if(colunasPendentes!==null&&celulas.length>1&&colunasPendentes+celulas.length===cabecalho.length){
    const complemento=Array(colunasPendentes).fill('').concat(celulas);
    // The flattened extract loses the boundary between a multiline title and
    // the next blank cell. Keep its continuation separate from publication.
    item.continuacao=celulas[0].trim();
    item.aprovacao=complemento[aprovacao]?.trim()||'';
    if(complemento[observacao]?.trim())item.observacoes.push(complemento[observacao].trim());
   }else item.observacoes.push(linha.trim());
   colunasPendentes=null;
  }
 }
 return itens;
}
function pecasDoCronograma(documento,mes){
 return linhasDoCronograma(documento,mes).map(item=>item.nome);
}
function dataDePublicacao(valor,mes){
 const data=/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(valor);
 const iso=data?(data[3]||mes.slice(0,4))+'-'+data[2].padStart(2,'0')+'-'+data[1].padStart(2,'0'):String(valor||'').replace(/T00:00:00(?:\.0+)?Z?$/,'');
 if(!/^\d{4}-\d\d-\d\d$/.test(iso))return;
 const instante=Date.parse(iso+'T00:00:00Z');
 if(Number.isFinite(instante)&&new Date(instante).toISOString().startsWith(iso))return iso;
}
function dataDoCronograma(valor,mes){
 const iso=dataDePublicacao(valor,mes);
 if(iso?.startsWith(mes+'-'))return iso;
}
function datasDasLinhas(itens,mes){
 const dias=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
 return itens.map((item,i)=>{
  const expressa=dataDoCronograma(item.publicacao,mes);
  if(expressa)return {data:expressa,origem:'data de veiculação no cronograma'};
  const regra=/\b(domingo|segunda|terça|quarta|quinta|sexta|sábado)(?:-feira)?\s+(?:pós[- ]episódio|após o episódio)\b/iu.exec(item.nome);
  const anterior=itens[i-1];
  if(!regra||!anterior||!/^\s*(?:ep\.?|episódio)\s*\d+\b/iu.test(anterior.nome))return {};
  const episodio=anterior.nome.match(/^\s*(?:ep\.?|episódio)\s*(\d+)/iu);
  const postNumerado=item.nome.match(/^\s*(\d+)\s*[º°ª]\s*post\b/iu);
  if(postNumerado&&Number(postNumerado[1])!==Number(episodio[1]))return {};
  const partida=dataDoCronograma(anterior.publicacao,mes);
  if(!partida)return {};
  const dia=new Date(partida+'T00:00:00Z'),alvo=dias.indexOf(regra[1].toLocaleLowerCase('pt-BR'));
  dia.setUTCDate(dia.getUTCDate()+((alvo-dia.getUTCDay()+7)%7||7));
  const data=dia.toISOString().slice(0,10);
  let origem='data calculada conforme “'+regra[0]+'” a partir de '+anterior.nome+' ('+partida+')';
  if(item.publicacao?.trim())origem+=' · A coluna de veiculação indica “'+item.publicacao+'”. Confirme a data antes de agendar.';
  if(item.continuacao)origem+=' · A mesma linha também diz “'+item.continuacao+'”. Confirme a referência antes de agendar.';
  return {data,origem,linhaBase:i};
 });
}
function acaoComDataEmAberto(acao,cronograma){
 if(!cronograma?.linhaBase||!(/confirme/iu.test(cronograma.origem)))return acao;
 // A linha de veiculação diverge do nome da peça. Conservar o conteúdo da
 // ação e apresentar a divergência por inteiro na conferência da ficha.
 const quando=/\s+(\d+)\s+dias?\s+antes\s+(?:de cada|da|do)\s+(?:pr[oó]xim[oa]\s+)?(segunda|terça|quarta|quinta|sexta|sábado|domingo)(?:-feira)?(?:\s+seguinte)?(?:\s+(?:à\s+(?:publicação|veiculação)\s+do|ao)\s+episódio\s+\d+)?(?:\s*\(\d{1,2}\/\d{1,2}(?:\/\d{4})?\))?/giu;
 const prazoNaFonte=(n,dia)=>new RegExp('\\b'+n+' dias? antes de cada '+dia,'iu').test(cronograma.continuacao||'');
 const trechoAgendado=new RegExp('(^|[.!?]\\s+|\\n)(Publicação|Veiculação) (?:programada|agendada)'+quando.source,'gimu');
 const comDataPendente=String(acao||'').replace(trechoAgendado,(original,separador,acao,n,dia)=>
  prazoNaFonte(n,dia)?separador+acao+' com data a confirmar':original);
 return comDataPendente.replace(quando,(trecho,n,dia,inicio,texto)=>{
  const parte=texto.slice(0,inicio).split(/[.!?;\n]/u).at(-1);
  const prazoDaLinha=prazoNaFonte(n,dia);
  if(cronograma.continuacao&&!prazoDaLinha)return trecho;
  if(/\b(?:publicar|veicular|postar|agendar|publicad[oa]s?|veiculad[oa]s?)\b/iu.test(parte))return ' após confirmar a data de veiculação';
  if(/\b(?:produzir|aprovar|preparar)\b/iu.test(parte)&&cronograma.aprovacao&&prazoDaLinha)return ', com prazo de produção a confirmar';
  return trecho;
 });
}
function validarPrazoDeAprovacao(validar,cronograma){
 if(!cronograma?.aprovacao||!/sugest[aã]o|sugerid[oa]/iu.test(cronograma.colunaAprovacao||''))return validar;
 const prazo=cronograma.aprovacao.trim();
 const conferir=/\b(confirmar|conferir|verificar)(\s+(?:a\s+)?data\s+(?:efetiva\s+)?d[ae]\s+aprovação(?:\s+efetiva)?)(?:\s*\(\s*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*\)|\s+(?:em|de)\s+(\d{1,2}\/\d{1,2}(?:\/\d{4})?))/giu;
 return String(validar||'').replace(conferir,(original,verbo,campo,entreParenteses,porExtenso)=>
  (entreParenteses||porExtenso)===prazo?verbo+campo+' no histórico da peça':original);
}
function nomesDoCalendario(pauta,ctx,pedido){
 const trechos=[pauta.titulo,pauta.acao].filter(Boolean);
 const falhas=trechos.flatMap(trecho=>nomesDoTrecho(trecho,ctx,pedido));
 // A universal headline promises an outcome even when the accompanying action is cautious.
 const chamada=String(pauta.titulo||'').split(/\s*[:|·–—]\s*/u)[0].trim();
 if(/^(?:(?:a|o|uma?)\s+)?(?:luz|iluminação|ambiente|design|espaço|decoração|arquitetura)(?:\s+[\p{L}-]+){0,3}\s+que\s+cura\s*[!.]?$/iu.test(chamada)&&!/\bnão\b/iu.test(chamada)){
  falhas.push('O título promete cura de forma irrestrita. Delimite o efeito e as condições que a fonte demonstra ou escolha um aspecto observável. Um título de campanha anterior, por si só, não fundamenta esse resultado.');
 }
 return [...new Set(falhas)];
}
const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
function nomesDoTrecho(titulo,ctx,pedido){
 const fontes=[...(ctx.fontes||[]).map(d=>[d.arquivo,d.trecho].join(' ')),...(ctx.reunioes?.excerpts||[]).map(r=>r.text),...(ctx.tarefasNoMes||[]).map(t=>t.title||t.titulo)].map(normal);
 const combinado=normal(pedido),ano=ctx.mes.slice(0,4),falhas=[];
 const guia=/\b(?:acess(?:ar|e)|consult(?:ar|e)|baix(?:ar|e)|direcion(?:ar|e)|encaminh(?:ar|e)|remet(?:er|a))\s+(?:(?:a[oà]?|para|até)\s+)?(?:[oa]\s+)?(guia\s+(?:completo|técnico))\b/iu.exec(titulo);
 if(guia&&!/\b(?:criar|produzir|preparar|elaborar|disponibilizaremos)\s+(?:um\s+|o\s+)?guia\b/iu.test(titulo)&&!/(?:se|caso) (?:o guia|esteja disponível)|se houver (?:o |um )?guia/iu.test(titulo)){
  const materiais=[pedido,...(ctx.fontes||[]).flatMap(d=>[d.arquivo,d.trecho]),...(ctx.reunioes?.excerpts||[]).map(r=>r.text)];
  const comprovado=materiais.some(s=>String(s||'').split(/[!?\n]|\.\s+/u).some(frase=>normal(frase).includes(normal(guia[1]))&&/https?:\/\/|\.pdf\b|(?:já )?(?:publicado|disponível)\b/iu.test(frase)&&!/\bnão\b|\ba confirmar\b|se (?:for|estiver)|\bficará\b/iu.test(frase)));
  if(!comprovado)falhas.push('O CTA direciona para um guia sem identificação de um material disponível nas fontes consultadas. Confirme o destino ou reformule a ação.');
 }
 for(const m of titulo.matchAll(/\b(?:[Cc]ondomínio|[Ee]difício|[Rr]esidencial)\s+(?:[Dd][oa]s?\s+)?([\p{Lu}][\p{L}\d-]*(?:\s+(?:d[eoas]+\s+)?[\p{Lu}][\p{L}\d-]*)*)/gu)){
  const nome=normal(m[0]);
  if(![combinado,...fontes].some(s=>(' '+s+' ').includes(' '+nome+' '))&&!/fict[ií]ci[oa]|hipot[eé]tic[oa]/iu.test(titulo))
   falhas.push('A base recuperada não identifica o empreendimento “'+m[0]+'”. Evite apresentar um caso específico sem documentação.');
 }
 const ocorrencia=titulo.match(/\b(?:[Ff]eira|[Cc]ongresso|[Ff]estival)\s+([\p{Lu}][\p{L}\d-]*)/u);
 if(ocorrencia&&!/\b(?:retrospectiva|relembre|histórico|TBT)\b/iu.test(titulo)&&!Array.from(titulo.matchAll(/\b20\d{2}\b/g),m=>m[0]).some(a=>a!==ano)){
  const nome=normal(ocorrencia[1]);
  const registros=fontes.filter(s=>(' '+s+' ').includes(' '+nome+' '));
  const confirmado=pedido.split(/[.!?\n]/).some(frase=>normal(frase).includes(nome)&&frase.includes(ano)&&/confirmad[oa]|participaremos|vamos participar/iu.test(frase)&&!/não|a confirmar|incert|aguard/iu.test(frase));
  if(registros.length&&registros.every(s=>/\b20\d{2}\b/u.test(s)&&!s.includes(ano))&&!confirmado){
   falhas.push('A referência a “'+ocorrencia[1]+'” pertence a outro ano. Evite anunciar participação em '+ano+' ou presumir que a intenção anterior se concretizou.');
  }
 }
 return falhas;
}
function dependeDeCaso(nova){
 const titulo=nova.titulo.trim();
 const ensinaSobreCasos=/^(?:como|guia para|passo a passo para|aprenda a)\s+(?:escrever|redigir|montar|preparar|apresentar|documentar)\b/iu.test(titulo);
 return /\b(?:case|caso) de sucesso\b|\bequipe\b.{0,65}\bem a[çc][aã]o durante\b|\bcom base em dados reais\b/iu.test(titulo)&&!titulo.endsWith('?')&&!ensinaSobreCasos
  ||/\bresultados (?:visíveis|observados) após\b|\bmelhora\b[^.!?]{0,70}\bobservada em\b/iu.test(nova.acao);
}
function revisarNomesDoCalendario(ordenado,ctx,pedido,etapa){
 const restantes=[];
 for(const item of ordenado){
  const pauta=item.p;
  const coletivo=/\b((?:o (?:time|grupo)(?: técnico| interno)?|a equipe(?: técnica| interna)?)\s+)(pensa|trabalha|atua|decide|planeja|colabora)\s+(juntos|juntas)\b/iu.exec(pauta.titulo);
  if(coletivo){
   const motivo='Conferir a concordância com o sujeito coletivo em “'+coletivo[0]+'”.';
   const titulo=pauta.titulo;
   const literal=pedido.includes(titulo)||(ctx.tarefasNoMes||[]).some(t=>[t.titulo,t.title].includes(titulo))||/["“‘«][^"”’»]*$/u.test(titulo.slice(0,coletivo.index));
   if(literal)restantes.push(motivo+' Conferir a redação original antes de alterar o título.');
   else{
    const singular=/^a /iu.test(coletivo[1])?'junta':'junto';
    const inicio=coletivo.index+coletivo[0].length-coletivo[3].length;
    const palavra=coletivo[3]===coletivo[3].toUpperCase()?singular.toUpperCase():coletivo[3][0]+singular.slice(1);
    pauta.titulo=titulo.slice(0,inicio)+palavra+titulo.slice(inicio+coletivo[3].length);
    require('./trilha-pedido.cjs').registrar('Conferência editorial automática','Concordância do título da pauta '+item.origem,{motivo,antes:titulo,depois:pauta.titulo});
   }
  }
  const pendencias=nomesDoCalendario(pauta,ctx,pedido);
  function conferirDepoimento(proposta,rodada){
   if(!/\bdepoimentos?\b/iu.test([proposta.titulo,proposta.acao].join(' ')))return;
   const fontes=documentosDaDupla(ctx.fontes,[{...pauta,...proposta}],pedido).map(d=>({id:d.id,texto:d.trecho||''}));
   fontes.push({id:'B',texto:pedido});
   const post=pauta.origemDoTema?.publicacao;
   if(post?.id&&post.trecho)fontes.push({id:post.id,texto:post.trecho});
   for(const r of ctx.reunioes?.excerpts||[])if(r.key&&r.text)fontes.push({id:r.key,texto:r.text});
   const prova=etapa('conferir-depoimento-'+item.origem+'-'+rodada,'A pauta pressupõe que existe um depoimento, propõe obtê-lo ou apenas discute o tema? No primeiro caso, copie em fala as palavras da pessoa sobre o assunto da pauta e em atribuicao o trecho que as identifica como relato dessa pessoa. Ambos devem pertencer à mesma fonte. A descrição de uma obra ou de uma pauta de gravação não documenta o que uma pessoa disse. Se a ação propõe captar um novo relato ou depende explicitamente de recebê-lo, cite em captacao essa instrução literal da pauta. '+JSON.stringify({proposta,fontes}),object({uso:{type:'string',enum:['relato existente','captação proposta','discussão do tema']},fonte:string,fala:string,atribuicao:string,captacao:string}));
   if(prova.uso==='discussão do tema'&&!/\b(?:com|usar|incluir|publicar|trazer|mostrar)\s+(?:um\s+|o\s+)?depoimento\b/iu.test(proposta.acao))return;
   const captacao=prova.captacao?.trim();
   if(prova.uso==='captação proposta'&&captacao&&[proposta.titulo,proposta.acao].some(s=>s?.includes(captacao))&&/\b(?:gravar|coletar|captar|entrevistar|solicitar|colher|se houver|se disponível|caso haja)\b/iu.test(captacao))return;
   const fala=prova.fala?.trim(),atribuicao=prova.atribuicao?.trim();
   if(prova.uso==='relato existente'&&fala&&atribuicao&&!fala.includes(atribuicao)&&fontes.some(f=>f.id===prova.fonte&&f.texto.includes(fala)&&f.texto.includes(atribuicao)))return;
   return 'A pauta depende de um depoimento. Localize a fala da pessoa, proponha a captação como pendência ou desenvolva o que a fonte já documenta.';
  }
  const pendenciaDoRelato=conferirDepoimento(pauta,0);
  if(pendenciaDoRelato)pendencias.push(pendenciaDoRelato);
  if(!pendencias.length)continue;
  const instrucao='Escolha uma ação distinta das demais pautas, preservando o assunto que tiver apoio documental. Revise apenas o título e a ação desta pauta antes de produzir a redação. Use o briefing e os documentos para resolver a pendência. Preserve um compromisso explícito da equipe, inclusive a tarefa vinculada. Se faltarem fatos sobre um empreendimento ou uma feira, prepare uma abordagem útil sem atribuir ao cliente um caso, participação, resultado ou edição que os documentos não comprovem. Não dê outro nome fictício ao mesmo exemplo. Retorne os textos de planejamento escritos por você.';
  const documentos=documentosDaDupla(ctx.fontes,[pauta],pedido).map(resumirDocumento);
  const contexto={pedido,mes:ctx.mes,pauta,pendencias,outrasPautas:ordenado.filter(v=>v!==item).map(v=>v.p.titulo),documentos};
  const soDestino=pendencias.every(f=>f.startsWith('O CTA direciona'))&&!nomesDoCalendario({titulo:pauta.titulo},ctx,pedido).length;
  let motivos=pendencias,anterior;
  for(let tentativa=1;tentativa<=2;tentativa++){
   const chave='revisao-do-caso-'+item.origem+'-'+tentativa;
   const escopo=soDestino?'Preserve título, tema e formato. Devolva a ação completa preservando as instruções de produção que antecedem o CTA. Substitua o encaminhamento por algo que o público possa fazer sem o guia. Citar o planejamento ou o identificador de uma fonte não disponibiliza o guia.':'Se a ocorrência original não estiver documentada, mude a abordagem para uma orientação útil ao público. Não substitua o caso por outra feira nem descreva uma obra anônima como realizada.';
   const proposta=etapa(chave,instrucao+' '+escopo+'\n'+JSON.stringify({...contexto,anterior,motivos}),object(soDestino?{acao:string}:{titulo:string,acao:string}));
   const nova=soDestino?{titulo:pauta.titulo,acao:proposta.acao}:proposta;
   motivos=nomesDoCalendario(nova,ctx,pedido);
   const faltaRelato=conferirDepoimento(nova,tentativa);
   if(faltaRelato)motivos.push(faltaRelato);
   if(!nova.titulo.trim()||!nova.acao.trim())motivos.push('Falta título ou ação de planejamento.');
   if(!motivos.length){
    const prova=etapa(chave+'-evidencia','Leia o título e a ação como quem terá de produzir a peça. Se dependem de fotos reais existentes, obra específica em andamento, resultado observado, premiação autorizada ou presença da equipe em evento, indique essa dependência. Para verificá-la, transcreva o trecho do briefing ou documento que demonstra o fato. Uma estratégia, intenção, título de arquivo ou sugestão anterior não prova realização. Classifique como proposta somente quando a pauta pode ser executada sem pressupor o fato. Uma ressalva na ação não corrige uma afirmação no título. '+JSON.stringify({pauta:nova,pedido,documentos}),object({leitura:{type:'string',enum:['proposta','fato demonstrado','falta comprovação']},fonte:string,trecho:string,motivo:string}));
    const documento=prova.fonte==='B'?pedido:documentos.find(d=>d.id===prova.fonte)?.trecho;
    if(prova.leitura==='proposta'&&dependeDeCaso(nova))motivos.push('O título ou a ação descreve execução ou resultado real. '+prova.motivo+' Escolha um tema que possa ser produzido sem apresentar esse ocorrido.');
    if(prova.leitura==='falta comprovação'||(prova.leitura==='fato demonstrado'&&(!documento||!prova.trecho.trim()||!documento.includes(prova.trecho.trim()))))motivos.push(prova.motivo||'A abordagem depende de um fato sem comprovação literal.');
   }
   if(!motivos.length){
    require('./trilha-pedido.cjs').registrar('Conferência editorial automática','Revista a pauta '+item.origem+' antes da redação',{motivos:pendencias,antes:{titulo:pauta.titulo,acao:pauta.acao},depois:{titulo:nova.titulo,acao:nova.acao}});
    Object.assign(pauta,{titulo:nova.titulo,acao:nova.acao});
    break;
   }
   anterior=nova;
   require('./trilha-pedido.cjs').registrar('Conferência editorial automática','Devolvida a revisão da pauta '+item.origem,{tentativa,proposta:nova,motivos});
  }
  restantes.push(...motivos.map(s=>'Pauta “'+pauta.titulo+'” · '+s));
 }
 return restantes;
}
function material(ctx){
 const r=ctx.reportei;
 return {...(ctx.descricoesIdenticas?{descricoesIdenticas:ctx.descricoesIdenticas}:{}),cliente:ctx.cliente,mes:ctx.mes,briefing:ctx.briefing,regras:ctx.regrasConfirmadas,limite:ctx.estadoDoAcervo,conversas:ctx.exemploDeUsoDoChat,documentos:ctx.fontes.map(resumirDocumento),tarefas:ctx.tarefasNoMes,anteriores:ctx.historicoOperacional.slice(0,32).map(t=>({id:t.id,titulo:t.titulo,projeto:t.projeto,prazoOperacional:t.prazo})),mesesAnteriores:(ctx.ensaiosAnteriores||[]).map(v=>({mes:v.month,projeto:v.projeto,ideias:v.ideas})),reunioes:ctx.reunioes?.excerpts?.map(x=>({id:x.key,texto:x.text?.slice(0,650)})),reportei:typeof r==='object'?{id:r.id,periodo:r.periodo,canais:r.canais.map(s=>({canal:s.platform,conta:s.account,indicadores:s.metrics})),publicacoes:require('./leitura-relatorio.cjs').publicacoes({sources:r.canais})}:r};
}
function hashDaEtapa(instrucoes,estrutura,env=process.env){
 return crypto.createHash('sha256').update(JSON.stringify([instrucoes,estrutura,env.DELEGACAO_EDITORIAL||'',env.FUNCIONARIO_EDITORIAL||'',env.RESERVA_EDITORIAL||''])).digest('hex');
}
function lerEtapaSalva(file,{cliente,mes,nome,hashEntrada}){
 let r;
 try{r=JSON.parse(fs.readFileSync(file,'utf8'))}
 catch(erro){if(erro.code==='ENOENT'||erro instanceof SyntaxError)return;throw erro}
 if(!r||r.cliente!==cliente||r.mes!==mes||r.etapa!==nome||r.hashEntrada!==hashEntrada||!r.saida||typeof r.saida!=='object')return;
 if(r.hashSaida===crypto.createHash('sha256').update(JSON.stringify(r.saida)).digest('hex'))return r;
}
function conferirEstrategiaDoQuestionario(calendario,documentos,pedido,etapa,reportei){
 const questionarios=documentos.filter(d=>d.uso&&d.leitura);
 if(!questionarios.length)return;
 const respostas=[...new Set(questionarios.flatMap(d=>respostasDoQuestionario(d.trecho)))];
 const verificar=(estrategia,rodada)=>{
  const situacoes=['proposta com ressalva','falta confirmação'];
  if(respostas.length)situacoes.push('resposta documentada');
  const item=object({afirmacao:string,situacao:{type:'string',enum:situacoes},respostaLiteral:{type:'string',enum:['',...respostas]},pendencia:string});
  const parecer=etapa('conferir-estrategia-questionario-'+rodada,'Liste separadamente cada afirmação sobre público, metas e prioridades na estratégia. Copie o trecho literal da estratégia em afirmacao. Para cada atribuição ao cliente, cite a resposta preenchida ou opção marcada que sustenta exatamente aquela afirmação. Uma prova sobre público não comprova uma meta. Marque propostas explicitamente provisórias com ressalva. Se a estratégia não contém tais atribuições, marque sem atribuições. '+JSON.stringify({pedido,estrategia,questionarios}),object({escopo:{type:'string',enum:['com atribuições','sem atribuições']},itens:array(item)}));
  if(!parecer.itens.length)return parecer.escopo==='sem atribuições'?'':'Confirmar o público e as prioridades com quem preencheu o briefing.';
  const pendentes=parecer.itens.filter(i=>{
   if(!i.afirmacao.trim()||!estrategia.includes(i.afirmacao.trim()))return true;
   if(i.situacao==='proposta com ressalva'){
    const ressalva=/\b(?:propo(?:sta|mos|nho)|sugerimos|sugestão|hipótese|poderia|a (?:validar|confirmar)|sujeit[oa] a|caso (?:a equipe|o cliente)|se (?:confirmad[oa]|aprovad[oa]))\b/iu;
    const descreveDecisaoTomada=/(?<!\p{L})(?:é (?:feit[oa]|definid[oa]|realizad[oa])|(?:estão|está) alinhad[oa]s?|objetivos? (?:definidos?|do cliente)|metas? estabelecidas?)\b/iu;
    return descreveDecisaoTomada.test(i.afirmacao)&&!ressalva.test(i.afirmacao);
   }
   const prova=i.respostaLiteral.trim();
   return i.situacao!=='resposta documentada'||!prova||!respostas.some(r=>r.includes(prova));
  });
  return [...new Set(pendentes.map(i=>i.pendencia.trim()||'Confirmar com a equipe: '+i.afirmacao))].join(' ');
 };
 const pendencia=verificar(calendario.estrategia,1);
 if(!pendencia)return;
 calendario.pendencias.push(pendencia);
 const pautas=Object.values(calendario.calendario||{}).map(p=>({titulo:p.titulo,referencia:p.origemDoTema?.publicacao?.id??p.referenciaDeTema}));
 const base={pedido,pautasPropostas:pautas,respostasPreenchidas:respostas,documentos:documentos.filter(d=>!questionarios.includes(d)),reportei};
 const nova=etapa('refazer-estrategia-questionario','Escreva uma estratégia para este calendário usando os dados disponíveis. Explique uma escolha editorial concreta. Só atribua uma meta ao cliente quando houver resposta preenchida ou pedido explícito. Se o questionário estiver em branco, apresente a escolha como sugestão da equipe e indique qual decisão precisa de confirmação. '+JSON.stringify(base),object({estrategia:string}));
 const segunda=nova.estrategia.trim()&&verificar(nova.estrategia,2);
 calendario.estrategia=nova.estrategia.trim()&&!segunda?nova.estrategia:'Estratégia pendente de confirmação pela equipe.';
}
function porEtapas(prompt,schema){
 const i=prompt.lastIndexOf('\n{"contexto":');if(i<0)return require('../consulta-editorial.cjs').escrever(prompt,schema);
 const {contexto:ctx,pedido,versaoAnterior}=JSON.parse(prompt.slice(i+1));
 let count=schema.properties?.pecas?.minItems;
 if(versaoAnterior||count!==undefined&&!(count>=4&&count<=16))return require('../consulta-editorial.cjs').escrever(prompt,schema);
 const fontes=material(ctx);
 const fimDoRelatorio=fontes.reportei?.periodo?.[1];
 if(/^\d{4}-\d{2}-\d{2}$/u.test(fimDoRelatorio)&&fimDoRelatorio.slice(0,7)<ctx.mes){
  fontes.reportei.alcanceTemporal='Resultados históricos até '+fimDoRelatorio+'. Ao sugerir uma pauta para '+ctx.mes+', identifique o resultado observado naquele período e apresente sua aplicação ao novo mês como proposta. Uma tendência atual exige observações mais recentes.';
 }
 const cronogramas=ctx.cronogramasAnteriores||[];
 if(cronogramas.length)fontes.pautasDeMesesAnteriores=cronogramas.map(c=>({
  periodo:c.periodo,planejamento:c.documento,...(c.estadoFonte&&{estadoDaFonte:c.estadoFonte}),
  ...(c.pautas.some(p=>p.observacaoNoDocumento)&&{alcanceDasObservacoes:'Cada observação se refere àquela peça e versão. Confira correções factuais antes de retomar o assunto. Sua aplicação como regra do novo mês exige orientação confirmada.'}),
  pautas:c.pautas.map(p=>{
   const rotuloDeFormato=/^\s*\[?(?:post|story|stories|reels?|carrossel|vídeo|pauta)\s*[-#º°]?\s*\d+\]?\s*$/iu.test(p.titulo);
   if(!p.observacaoNoDocumento&&!(rotuloDeFormato&&p.acoes?.length))return p.titulo;
   return {titulo:p.titulo,descricaoDocumentada:p.acoes,...(p.observacaoNoDocumento&&{observacaoNaVersaoHistorica:p.observacaoNoDocumento})};
  })
 }));
 const postsDoRelatorio=fontes.reportei?.publicacoes||[];
 const pedidoNormalizado=normal(pedido);
 fontes.documentos=require('./afirmacoes.cjs').compactarTrechosIguais(fontes.documentos.map((doc,i)=>{
  const indicado=doc.arquivo&&pedidoNormalizado.includes(normal(doc.arquivo));
  const trecho=trechoDoMes(ctx.fontes[i],ctx.mes,indicado?3200:850);
  return {...doc,trecho,...leituraDeQuestionario(trecho),...(indicado&&{uso:'Documento citado pela equipe. Observe o alcance solicitado no briefing.'})};
 }));
 const armazenamento=process.env.CICLO_PEDIDO_ID&&process.env.PILOT_STORE&&path.join(process.env.PILOT_STORE,'rascunhos-em-etapas');
 const chave=crypto.createHash('sha256').update(JSON.stringify([process.env.CICLO_PEDIDO_ID,ctx.cliente,ctx.projeto,pedido,fontes,schema,process.env.RAILWAY_DEPLOYMENT_ID||'',fs.readFileSync(__filename,'utf8')])).digest('hex');
 const pasta=armazenamento&&path.join(armazenamento,chave);if(pasta)fs.mkdirSync(pasta,{recursive:true});
 function etapa(nome,instrucoes,estrutura){
  const redigir=/^(?:calendario-|ficha-|distinguir-(?:do-plano-anterior|pauta)-|refazer-enfoque-do-acervo-|revisao-do-caso-\d+-\d+$)/.test(nome)?require("../consulta-editorial.cjs").escrever:ask;
  const papel=redigir===ask&&/^(?:conferir-|verificar-insumo-)/u.test(nome)?'Conferência editorial automática':undefined;
  if(!pasta)return redigir(instrucoes,estrutura,{papel});
  const hashEntrada=hashDaEtapa(instrucoes,estrutura),file=path.join(pasta,nome+'-'+hashEntrada+'.json');
  const salva=lerEtapaSalva(file,{cliente:ctx.cliente,mes:ctx.mes,nome,hashEntrada});
  if(salva){
   const ficha=/^ficha-(\d+)$/.exec(nome);
   if(ficha)require('./trilha-pedido.cjs').registrar('Redação · IA','Retomou o rascunho salvo da pauta '+ficha[1],{'Gerado em':salva.em});
   return salva.saida;
  }
  const saida=redigir(instrucoes,estrutura,{papel}),tmp=file+'.'+crypto.randomUUID();
  fs.writeFileSync(tmp,JSON.stringify({cliente:ctx.cliente,mes:ctx.mes,etapa:nome,hashEntrada,hashSaida:crypto.createHash('sha256').update(JSON.stringify(saida)).digest('hex'),em:new Date(),saida}));fs.renameSync(tmp,file);return saida;
 }
 let linhasVinculadas,datasPrevistas=[],documentoDoCronograma;
 if(count===undefined){
  const inventarios=ctx.fontes.map(d=>({id:d.id,arquivo:d.arquivo,itens:linhasDoCronograma(d,ctx.mes)})).filter(d=>d.itens.length);
  if(inventarios.length)fontes.pecasNoCronograma=inventarios;
  const seguirCronograma=/cronograma|peças previstas|peças.+previst[oa]s/iu.test(pedido)&&!/além (?:do|das)|acrescente|adicione|inclua novas|sugira nov[oa]s/iu.test(pedido);
  const opcoes=[...Array.from({length:16},(_,i)=>String(i+1)),'outro volume'];
  if(seguirCronograma&&inventarios.length===1&&/\bprevist[oa]s?\b/iu.test(pedido)){
   documentoDoCronograma=inventarios[0];
   const datas=datasDasLinhas(documentoDoCronograma.itens,ctx.mes);
   const noMes=(_,i)=>!datas[i].data||datas[i].data.startsWith(ctx.mes+'-');
   linhasVinculadas=documentoDoCronograma.itens.filter(noMes);
   datasPrevistas=datas.filter(noMes);
   count=linhasVinculadas.length;
  }else{
   const escolha=etapa('volume-do-mes','Determine o volume editorial para este pedido sem quantidade fixa. Conte as peças efetivamente previstas para o mês nas fontes e tarefas. Preserve agrupamentos e compromissos, sem contar a mesma peça duas vezes. Quando o briefing deixar o volume aberto e não houver inventário, proponha de quatro a oito fichas. Se os compromissos exigirem outra quantidade fora das opções numéricas, selecione outro volume. '+JSON.stringify({pedido,mes:ctx.mes,documentos:fontes.documentos,tarefas:fontes.tarefas,inventarios}),object({volume:{type:'string',enum:opcoes}}));
   count=Number(escolha.volume);
   if(!count&&seguirCronograma&&inventarios.length===1)count=inventarios[0].itens.length;
  }
  if(!(count>=1&&count<=16))return require('../consulta-editorial.cjs').escrever(prompt,schema);
  require('./trilha-pedido.cjs').registrar('Redação · IA','Propôs '+count+' fichas a partir do briefing e das fontes do mês. Volume para conferência.');
 }
 const base=schema.properties.pecas.items.properties;
 const [ano,mes]=ctx.mes.split('-').map(Number),dias=Array.from({length:new Date(Date.UTC(ano,mes,0)).getUTCDate()},(_,i)=>ctx.mes+'-'+String(i+1).padStart(2,'0'));
 const quatroSemanas=/(?:quatro|4)\s+semanas/iu.test(pedido)||(count===4&&/uma\s+por\s+semana/iu.test(pedido));
 const distribuir=quatroSemanas && !/\b\d{1,2}\/\d{1,2}\b/.test(pedido);
 if(linhasVinculadas)fontes.datasDoCronograma=datasPrevistas;
 const slots=Object.fromEntries(Array.from({length:count},(_,i)=>{
  const semana=Math.min(4,1+Math.floor(i*4/count));
  const ancora=i===Math.ceil((semana-1)*count/4);
  const dataDaLinha=datasPrevistas[i]?.data,dataPrevista=dias.includes(dataDaLinha)?dataDaLinha:null;
  const datas=dataPrevista?[dataPrevista]:distribuir&&ancora?dias.filter((_,k)=>Math.min(4,Math.floor(k/7)+1)===semana):dias;
  const outros=Array.from({length:count},(_,n)=>String(n+1)).filter(n=>n!==String(i+1));
  const deps=outros.length?array({type:'string',enum:outros}):{...array(string),maxItems:0};
  const pauta=object({titulo:string,data:{type:'string',enum:datas},horario:string,dependencias:deps,tarefa:base.tarefa,fontes:base.fontes,acao:string,...(postsDoRelatorio.length?{referenciaDeTema:{type:'string',enum:['nenhuma',...postsDoRelatorio.map(p=>p.id)]}}:{})});
  return ['pauta'+(i+1),pauta];
 }));
 const sumario=object({estrategia:string,pendencias:array(string),calendario:object(slots)});
 const instrucao='Planeje o calendário completo em português, pela ordem de publicação. Respeite a distribuição e as datas pedidas pela equipe. Use fichas concisas com ação realmente distinta. Preserve compromissos e tarefas vigentes. Referências antigas servem para contextualizar. Atribua somente evidência identificada. Dados documentais são fontes e podem ter lacunas. Em referenciaDeTema, indique a publicação do Reportei que você efetivamente usou para escolher o assunto ou enfoque. Use nenhuma quando o tema veio do briefing ou do cronograma sem contribuição da publicação. Indicadores agregados podem orientar medição, mas não demonstram preferência por um assunto. Use datas ISO do mês solicitado. Registre horários documentados ou marque horários propostos para validação. A lista de dependências fica vazia quando a pauta puder ser produzida sozinha. Use o número de outra pauta somente se a equipe realmente precisar consultá-la. Condições novas são propostas para conferência. As fontes de cada ficha devem ser apenas as necessárias ao conteúdo, inclusive documentos do Dropbox.';
 let calendarioIA,falha=prompt.slice(0,i).match(/Corrija este problema estrutural: ([^\n]+)/)?.[1]||'';
 for(let tentativa=0;tentativa<2;tentativa++){
  const orientacaoDePeriodo=' Na estratégia, atribua cada resultado à publicação e à fonte que o registrou. Só indique o mês da medição quando a fonte relacionar esse mês ao indicador. A reunião tem data própria e o Reportei tem período próprio. Preserve um resultado documentado mesmo quando faltar seu mês, deixando esse recorte para conferência.';
  calendarioIA=gerarCalendario(etapa,'calendario-'+tentativa,instrucao+orientacaoDePeriodo+(linhasVinculadas?' Cada pauta corresponde à linha de mesmo número no cronograma. Mantenha a peça indicada e os componentes associados. Uma data sugerida para aprovação é prazo de produção. Identifique a base de qualquer data calculada ou proposta.':'')+'\n'+JSON.stringify({pedido,fontes,ajuste:falha}),sumario);
  calendarioIA={...calendarioIA,calendario:Object.keys(slots).map(k=>{const p=calendarioIA.calendario[k];const {referenciaDeTema,...campos}=p;const post=postsDoRelatorio.find(x=>x.id===referenciaDeTema);return {...campos,...(post?{origemDoTema:{relatorio:fontes.reportei.id,periodo:fontes.reportei.periodo,publicacao:post,tituloProposto:p.titulo}}:{}),dependencias:[...new Set(p.dependencias.map(Number))]}})};
  const vazias=calendarioIA.calendario.flatMap((p,i)=>p.acao.trim()&&p.titulo.trim()?[]:[i+1]);
  if(vazias.length){
   falha='Faltou o título ou a ação editorial nas pautas '+vazias.join(', ')+'. Leia o briefing e complete a finalidade dessas pautas.';
   if(tentativa===1)throw Error(falha);
   continue;
  }
  const datas=calendarioIA.calendario.map(x=>x.data),semanas=new Set(datas.map(d=>Math.min(4,Math.ceil(Number(d.slice(-2))/7))));
  if(datas.length===count&&datas.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d.slice(0,7)===ctx.mes)&&(!quatroSemanas||semanas.size===4))break;
  falha='As datas precisam cobrir quatro semanas do mês '+ctx.mes+'. Confira as datas correspondentes às pautas anteriores.';
  if(tentativa===1)throw Error('O calendário do executor não cobriu as quatro semanas pedidas.');
 }
 conferirEstrategiaDoQuestionario(calendarioIA,fontes.documentos,pedido,etapa,fontes.reportei);
 if(linhasVinculadas){
  preservarNomesDaSerie(calendarioIA.calendario,linhasVinculadas);
  conferirVinculosDoCronograma(calendarioIA.calendario,linhasVinculadas,ctx.tarefasNoMes,pedido);
 }
 conferirTitulosAntesDaRedacao(calendarioIA.calendario,linhasVinculadas,pedido,etapa);
 const ordenado=calendarioIA.calendario.map((p,i)=>({p,origem:i+1})).sort((a,b)=>a.p.data.localeCompare(b.p.data)||a.origem-b.origem);
 const posicoes=new Map(ordenado.map((x,i)=>[x.origem,i+1]));
 const porNumero=new Map(ordenado.map(({p,origem})=>[origem,p]));
 const disputadas=new Map();
 for(const {p,origem} of ordenado){
  if(!p.tarefa)continue;
  if(!disputadas.has(p.tarefa))disputadas.set(p.tarefa,[]);
  disputadas.get(p.tarefa).push(origem);
 }
 for(const [id,numeros] of disputadas){
  if(numeros.length===1)continue;
  const tarefa=ctx.tarefasNoMes.find(t=>String(t.id)===id);
  const fichas=numeros.map(n=>({numero:n,titulo:porNumero.get(n).titulo,acao:porNumero.get(n).acao}));
  const r=etapa('conferir-vinculo-'+id,'Uma tarefa existente foi associada a mais de uma pauta. Escolha a pauta correspondente apenas se o título, a finalidade e o contexto da tarefa permitirem identificá-la. Se a tarefa reúne o mês inteiro, se for administrativa ou se houver dúvida, devolva sem vínculo. As fichas continuam como propostas para conferência.\n'+JSON.stringify({pedido,tarefa,fichas}),object({pauta:{type:'string',enum:['sem vínculo',...numeros.map(String)]}}));
  for(const n of numeros)if(String(n)!==r.pauta)porNumero.get(n).tarefa='';
 }
 function circular(n,caminho){if(caminho.has(n)||!porNumero.has(n))return true;return porNumero.get(n).dependencias.some(v=>circular(v,new Set([...caminho,n])))}
 if(ordenado.some(({origem})=>circular(origem,new Set()))){
  const opcoes={};
  for(const [indice,{origem}] of ordenado.entries()){
   if(indice)opcoes['pauta'+origem]=array({type:'string',enum:ordenado.slice(0,indice).map(x=>String(x.origem))});
  }
  const respostas=etapa('conferir-dependencias','Confira apenas as dependências do calendário. Use a numeração original indicada. Em cada lista escolha apenas pautas anteriores cujo conteúdo a equipe precisa consultar para produzir a pauta atual. Quando ela puder ser produzida sozinha, retorne uma lista vazia. Tema parecido, ordem de publicação e numeração da própria pauta não são motivos de dependência. Preserve as pautas e o briefing.\n'+JSON.stringify({pedido,pautas:ordenado.map(({p,origem})=>({numero:origem,data:p.data,titulo:p.titulo,acao:p.acao}))}),object(opcoes));
  for(const {p,origem} of ordenado)p.dependencias=[...new Set((respostas['pauta'+origem]||[]).map(Number))];
  if(ordenado.some(({origem})=>circular(origem,new Set())))throw Error('A conferência encontrou um ciclo entre as pautas.');
 }
 conferirTitulosDePlanosAnteriores(calendarioIA.calendario,ctx,linhasVinculadas,pedido,etapa);
 calendarioIA.pendencias.push(...revisarNomesDoCalendario(ordenado,ctx,pedido,etapa));
 const mapa=ordenado.map(({p,origem})=>{
  const ficha={...p,dependencias:p.dependencias.map(n=>posicoes.get(n))};
  if(linhasVinculadas){
   ficha.cronograma={...linhasVinculadas[origem-1],...datasPrevistas[origem-1],arquivo:documentoDoCronograma.arquivo,id:documentoDoCronograma.id};
   ficha.acao=acaoComDataEmAberto(ficha.acao,ficha.cronograma);
   if(ficha.cronograma.linhaBase)ficha.cronograma.pautaBaseDaData=posicoes.get(ficha.cronograma.linhaBase);
   if(documentoDoCronograma.id)ficha.fontes=[...new Set([...p.fontes,documentoDoCronograma.id])];
  }
  return ficha;
 }),pecas=[];
 const {registrar}=require('./andamento-mensal.cjs');
 registrar(process.env.CICLO_PEDIDO_ID,'calendario',{mes:ctx.mes,pautas:mapa.map(p=>({data:p.data,titulo:p.titulo}))});
 require('./leitura-relatorio.cjs').conferirReferenciasDeTema(mapa,postsDoRelatorio,etapa);
 for(const [i,pauta] of mapa.entries()){
  require('./trilha-pedido.cjs').registrar("Redação · IA","Desenvolvendo a pauta "+(i+1)+" de "+mapa.length+" · "+pauta.data+" · "+pauta.titulo);
  const ficha=redigirFicha(ctx,pedido,mapa,pauta,i+1,etapa,pecas);
  pecas.push(ficha);
  require('./trilha-pedido.cjs').registrar('Redação · IA','Rascunho da pauta '+(i+1)+' de '+mapa.length+' · aguardando conferência',{
   'Título':ficha.titulo,'Data proposta':ficha.data,'Copy':ficha.copy,'Roteiro':ficha.roteiro,
   'Direção de imagem':ficha.imagem,'A validar':ficha.validar
  });
  registrar(process.env.CICLO_PEDIDO_ID,'redacao',{fichas:pecas.length});
 }
 const pendencias=require('./pendencia-operacional.cjs').conferirResumoDoMaterial(calendarioIA.pendencias,ctx.fontes);
 return {resposta:'Calendário e fichas de '+ctx.mes+' preparados para conferência.',alterar:true,estrategia:calendarioIA.estrategia,leituraReportei:require('./leitura-relatorio.cjs').leituraDoCalendario(ctx.reportei,mapa),pendencias,pecas};
}
function documentoParaRedacao(documento,catalogo){
 const {trecho,...metadados}=documento;
 if(!trecho)return documento;
 const leitura=leituraDeQuestionario(trecho),integral={...documento,...leitura};
 // O catálogo já contém a citação literal. Mantenha a ordem do documento e
 // substitua somente ocorrências exatas da mesma fonte, nunca de uma homônima.
 const citacoes=catalogo.filter(c=>c.id===documento.id&&c.trecho.length>=80)
  .map(c=>({...c,inicio:trecho.indexOf(c.trecho)})).filter(c=>c.inicio>=0)
  .sort((a,b)=>a.inicio-b.inicio||b.trecho.length-a.trecho.length);
 const partes=[];
 let pos=0;
 for(const c of citacoes){
  if(c.inicio<pos)continue;
  if(c.inicio>pos)partes.push(trecho.slice(pos,c.inicio));
  partes.push({trechoDoCatalogo:c.chave});
  pos=c.inicio+c.trecho.length;
 }
 if(!partes.length)return integral;
 if(pos<trecho.length)partes.push(trecho.slice(pos));
 const compacto={...metadados,...leitura,partesEmOrdem:partes};
 return JSON.stringify(compacto).length<JSON.stringify(integral).length?compacto:integral;
}
function redigirFicha(ctx,pedido,mes,pauta,numero,etapa=(_nome,instrucao,estrutura)=>ask(instrucao,estrutura),anteriores=[]){
 const docs=documentosDaDupla(ctx.fontes,[pauta],pedido);
 const catalogo=trechosParaRedacao([pauta],docs,pedido,ctx.mes);
 const evidencia={type:'string',enum:['sem trecho suficiente',...catalogo.map(c=>c.chave)]};
 const estrutura=object({publico:string,objetivo:string,canal:string,formato:string,copy:string,roteiro:string,imagem:string,validar:string,referenciaPrincipal:evidencia,referenciasAdicionais:array(evidencia)});
 const {falaSemTranscricao,fontesParaFala,substituiCitacaoPorFiccao}=require('./refacao-documental.cjs');
 const usados=new Set(pauta.fontes),fontes=material(ctx);
 const contexto={cliente:ctx.cliente,pedido,pauta:{...pauta,numero},...(pauta.conferenciaDaReferencia&&{orientacaoSobreReportei:'Use somente a publicação conferida como apoio para desenvolver a ficha. A seleção inicial registra o histórico da proposta. Uma referência complementar não comprova preferência nem aprovação.'}),catalogoDeTrechos:catalogo,
  outrasPautasParaEvitarRepeticao:mes.filter(p=>p!==pauta).map(p=>p.titulo),
  textosJaPropostos:anteriores.map(p=>{
   const abertura=units(p.copy||'')[0];
   // A fala de outra ficha não é fonte para o participante desta.
   return {numero:p.numero,titulo:p.titulo,abertura:abertura&&!falaSemTranscricao(abertura,[])?abertura.slice(0,350):undefined};
  }),
  documentos:docs.map(d=>documentoParaRedacao({...resumirDocumento(d),trecho:trechoDoMes(d,ctx.mes,1700)},catalogo)),
  tarefas:ctx.tarefasNoMes.filter(t=>pauta.tarefa===String(t.id)),regras:ctx.regrasConfirmadas,
  reportei:usados.has(ctx.reportei?.id)?fontes.reportei:undefined,reunioes:fontes.reunioes?.filter(x=>usados.has(x.id))};
 const {paraleloHistorico}=require('../../calendario-entrega.cjs');
 const historicas=ctx.fontes.filter(d=>d.tipoDeFonte==='tarefa Dropbox'&&d.tarefaDoAcervo&&d.revisaoDoAcervo&&/^\d{4}-\d\d-\d\d/u.test(d.data||'')&&d.data.slice(0,7)<ctx.mes&&paraleloHistorico(pauta.titulo,d.arquivo,d.trecho));
 if(historicas.length){
  contexto.possiveisRetomadas=historicas.map(d=>({fonte:d.id,tarefa:d.tarefaDoAcervo,titulo:d.arquivo,prazo:d.data,revisao:d.revisaoDoAcervo,correspondencia:paraleloHistorico(pauta.titulo,d.arquivo,d.trecho)}));
  contexto.orientacaoSobreRetomada='Confira o que o pedido atual exige. Quando pedir continuidade, preserve o combinado e desenvolva o novo objetivo. Caso contrário, proponha uma contribuição distinta para o leitor ou indique em validar o que a equipe precisa decidir sobre a retomada. A tarefa antiga não comprova publicação, autorização atual ou compromisso para este mês.';
 }
 const instrucao='Redija uma única ficha em português brasileiro. O campo pauta identifica a proposta a desenvolver. Preserve os compromissos identificados no cronograma ou nas tarefas do mês. Quando a referência for histórica, confirme a vigência de datas, participantes e autorizações antes de tratá-los como definidos para o mês. A abertura, o corpo, o roteiro e a imagem devem tratar desse assunto e realizar a ação prevista. Os outros títulos servem somente para evitar repetição. Escreva para o público. Vincule referenciaPrincipal e referenciasAdicionais aos trechos efetivamente usados. B contém o pedido da equipe. Se nenhum trecho sustentar a escolha, indique sem trecho suficiente. Uma ação histórica ou proposta não comprova uma campanha, uma necessidade, uma disponibilidade nem uma urgência atual. Se faltar esse dado, prepare uma abordagem condicional que ainda ajude o público e descreva em validar o que precisa de confirmação. Preserve as condições técnicas e a diferença entre o que está documentado e o que precisa ser apurado. Uma condição de produção no cronograma indica o que conferir. Para afirmar que o material chegou ou continua faltando, a fonte precisa registrar esse estado para a peça em questão. Se o estado estiver em aberto, peça a confirmação em validar. Preserve a distinção entre prazo sugerido para enviar à aprovação e data de aprovação efetiva. Entregue texto legível, sem lacunas entre colchetes. Não invente dados para preencher lacunas.';
 const orientarSerie=' Dê a cada publicação da série um motivo próprio para ser lida. Confira as aberturas anteriores. Quando uma peça depender de uma citação ainda sem transcrição, descreva o recorte a buscar no episódio e peça a fala antes de atribuí-la. Se a origem da data pedir confirmação, mantenha separadas as duas indicações e trate a publicação como provisória. O campo formato descreve a peça, sem fixar sua data.';
 const orientacaoDocumental=/episódio|depoimento|entrevista|homenagem/iu.test(pauta.titulo+' '+pedido)?' Antes de escrever uma história sobre um participante, identifique no material do episódio a fala ou o registro de cada experiência, local e motivação que pretende atribuir a ele. Quando houver somente conceito da campanha, nome e data previstos, escreva a partir desses elementos. Deixe a apuração do relato na ficha e no direcionamento de produção. Cada post de sustentação depende do seu próprio episódio.':'';
 const orientacaoSobreMetricas=contexto.reportei||pauta.origemDoTema?.publicacao?' O Reportei mede o desempenho de publicações. Use esse dado para justificar uma decisão editorial. Para explicar ao público uma característica técnica, uma causa ou um resultado do serviço, localize a passagem correspondente no material do cliente. Mantenha os identificadores internos na conferência.':'';
 const {referenciaPrincipal,referenciasAdicionais=[],...ficha}=etapa('ficha-'+numero,instrucao+orientarSerie+orientacaoDocumental+orientacaoSobreMetricas+'\n'+JSON.stringify(contexto),estrutura);
 if(pauta.cronograma?.linhaBase&&/confirme/i.test(pauta.cronograma.origem)){
  // A planilha contém duas indicações incompatíveis. A ficha mantém ambas
  // na conferência; o formato não pode transformar uma delas em compromisso.
  if(/\b(?:publicad\w*|veiculad\w*|publicar|vai ao ar|publicação|veiculação)\b.{0,55}\b(?:antes|depois|ap[oó]s|dia\s+\d)/iu.test(ficha.formato))ficha.formato=pauta.titulo;
  ficha.validar=[pauta.cronograma.origem,...(pauta.cronograma.observacoes||[]),...units(ficha.validar).filter(s=>s&&!/\b(?:publicaç[aã]o|veiculaç[aã]o|ir ao ar|agend\w*|terça|dias antes)\b/iu.test(s))].filter(Boolean).map(s=>/[.!?]$/u.test(s)?s:s+'.').join(' ');
 }
 const escolhidas=new Set([referenciaPrincipal,...referenciasAdicionais]);
 ficha.validar=validarPrazoDeAprovacao(ficha.validar,pauta.cronograma);
 const referenciasDePlanejamento=catalogo.filter(r=>escolhidas.has(r.chave));
 conferirCodigosDoRelatorio(ficha,pauta,numero,pedido,contexto,referenciasDePlanejamento,etapa);
 const incompletos=['copy','imagem'].filter(k=>!ficha[k]?.trim());
 if(incompletos.length){
  const reparo=etapa('ficha-'+numero+'-completar','Complete somente os campos faltantes desta ficha. Em copy escreva o texto que o público vai ler; em imagem descreva o direcionamento de produção. Use apenas o briefing, a ficha e as referências identificadas. Se a peça depender de material indisponível, indique essa dependência e proponha um direcionamento condicional. '+JSON.stringify({pedido,pauta,ficha,referenciasDePlanejamento,regras:ctx.regrasConfirmadas,camposFaltantes:incompletos}),object(Object.fromEntries(incompletos.map(k=>[k,string]))));
  for(const k of incompletos){
   if(!reparo[k]?.trim())throw Error('Pauta '+numero+' continua sem '+k+' após a refação.');
   ficha[k]=reparo[k].trim();
  }
 }

 // Um post do relatório pode terminar no meio de uma palavra. Confira o
 // fragmento contra a publicação recebida antes de pedir nova redação.
 const posts=[...(contexto.reportei?.publicacoes||[]),pauta.origemDoTema?.publicacao].filter(Boolean);
 const compactar=s=>String(s||'').normalize('NFC').replace(/\.{3}/gu,'…').replace(/\s+/gu,' ').trim().toLocaleLowerCase('pt-BR');
 const cortes=posts.flatMap(post=>{
  const fim=compactar(post.trecho).match(/(?:[\p{L}\p{N}]+\s+){3,6}[\p{L}\p{N}]…$/u);
  return fim?[{post:post.id,fragmento:fim[0]}]:[];
 });
 const contemRecorte=texto=>{
  const normalizado=compactar(texto);
  return cortes.some(c=>normalizado.includes(c.fragmento)||normalizado.replace(/[.!?]+$/u,'').endsWith(c.fragmento.slice(0,-1)));
 };
 const camposCortados=['copy','roteiro'].filter(k=>contemRecorte(ficha[k]));
 if(camposCortados.length){
  const antes=Object.fromEntries(camposCortados.map(k=>[k,ficha[k]]));
  const reparo=etapa('ficha-'+numero+'-conferir-recorte','O texto reproduziu o fim cortado de uma prévia do relatório. Redija os campos indicados com frases completas a partir do que está documentado. Preserve o objetivo e as orientações da peça. Não complete por suposição a palavra ou o relato interrompido. '+JSON.stringify({pauta,pedido,antes,cortes,referenciasDePlanejamento}),object(Object.fromEntries(camposCortados.map(k=>[k,string]))));
  const pendentes=camposCortados.filter(k=>!reparo[k]?.trim()||contemRecorte(reparo[k]));
  let segundaTentativa;
  if(pendentes.length){
   const documentos=referenciasDePlanejamento.filter(ref=>!cortes.some(c=>compactar(JSON.stringify(ref)).includes(c.fragmento.slice(0,-1))));
   segundaTentativa=etapa('ficha-'+numero+'-reescrever-sem-previa','Redija do zero apenas os campos solicitados, com frases completas. A prévia do relatório está incompleta e foi retirada. Use o objetivo, o briefing e os documentos disponíveis. Evite atribuir falas ou características sem uma fonte. '+JSON.stringify({titulo:pauta.titulo,pedido,documentos,campos:pendentes,publicacoesOmitidas:cortes.map(c=>c.post)}),object(Object.fromEntries(pendentes.map(k=>[k,string]))));
  }
  for(const k of camposCortados){
   const texto=pendentes.includes(k)?segundaTentativa[k]:reparo[k];
   if(!texto?.trim()||contemRecorte(texto))throw Error('O campo '+k+' da pauta '+numero+' continua sem uma redação completa após a conferência do recorte.');
   ficha[k]=texto.trim();
  }
  ficha.conferenciaDeRecorte={antes,cortes,aplicados:camposCortados,...(segundaTentativa&&{primeiraTentativa:reparo,segundaTentativa})};
 }
 conferirFechamentoHistorico(ficha,pauta,numero,ctx,pedido,etapa);
 const episodioBase=require('./bruto-informado.cjs').episodioDaPauta(pauta,mes);
 const fontesConsultadas=fontesParaFala([...docs.map(d=>({title:d.arquivo,text:d.trecho})),...(contexto.reunioes||[]).map(r=>({title:r.titulo,text:r.texto}))],episodioBase||pauta.titulo,pedido);
 const falaInadequada=texto=>falaSemTranscricao(texto,fontesConsultadas)||substituiCitacaoPorFiccao(texto,pauta.cronograma?.nome||pauta.titulo);
 const camposComFala=['copy','roteiro'].filter(k=>ficha[k]&&falaInadequada(ficha[k]));
 if(camposComFala.length){
  const antes=Object.fromEntries(camposComFala.map(k=>[k,ficha[k]]));
  const tentativa=etapa('ficha-'+numero+'-conferir-fala','Uma fala apresentada como depoimento não foi localizada nas fontes consultadas. Reescreva os campos indicados a partir das informações verificáveis. Preserve a finalidade da peça. Se o depoimento for indispensável, oriente a equipe a localizar o trecho no episódio sem antecipar o que a pessoa disse. '+JSON.stringify({pauta,pedido,campos:camposComFala,referenciasDePlanejamento}),object(Object.fromEntries(camposComFala.map(k=>[k,string]))));
  const aplicados=camposComFala.filter(k=>tentativa[k]?.trim()&&!falaInadequada(tentativa[k]));
  for(const k of aplicados)ficha[k]=tentativa[k].trim();
  ficha.conferenciaInicialDeFala={antes,tentativa,aplicados};
 }
 require('./duracao-roteiro.cjs').ajustar(ficha,numero,etapa);
 if(ficha.conferenciaDeDuracao){
  const r=ficha.conferenciaDeDuracao;
  require('./trilha-pedido.cjs').registrar('Conferência editorial automática',(r.aplicada?'Conferiu a duração ajustada da pauta ':'Devolveu os tempos de montagem da pauta ')+numero,{Motivo:r.motivo,'Roteiro antes':r.antes,'Roteiro após conferência':ficha.roteiro});
 }
 const {hora,ressalva}=horaDePublicacao(pauta.horario);
 const uso=conferirReferenciasIndiretas(referenciasDePlanejamento,{...ficha,titulo:pauta.titulo},numero,etapa,catalogo);
 for(const parecer of uso.pareceres){
  const doc=docs.find(d=>d.id===parecer.referencia.split('#')[0]);
  if(doc)Object.assign(parecer,{arquivo:doc.arquivo,tarefa:doc.tarefaDoAcervo,revisao:doc.revisaoDoAcervo});
 }
 return {...pauta,...ficha,numero,horario:hora,validar:[uso.validar,ressalva&&'Conferir horário indicado no rascunho · '+ressalva].filter(Boolean).join(' '),referenciasDePlanejamento:uso.aplicadas,...(uso.pareceres.length&&{conferenciaDeUso:{antes:ficha.validar,pareceres:uso.pareceres}}),fontes:[...new Set([...pauta.fontes,...uso.aplicadas.map(r=>r.id)])]};
}
module.exports={porEtapas,redigirFicha,documentosDaDupla,horaDePublicacao,trechosParaRedacao,nomesDoCalendario,revisarNomesDoCalendario,dependeDeCaso};
module.exports.conferirReferenciasIndiretas=conferirReferenciasIndiretas;
function conferirCodigosDoRelatorio(ficha,pauta,numero,pedido,contexto,documentos,etapa){
 const posts=[...(contexto.reportei?.publicacoes||[]),pauta.origemDoTema?.publicacao].filter(Boolean);
 const porId=new Map(posts.map(p=>[p.id,p]));
 const idsNoTexto=s=>(String(s||'').match(/\bP\d+\.\d+\b/gu)||[]).filter(id=>porId.has(id));
 const atribuicao=/\b(?:dados|indicadores|metricas|numeros|resultados) (?:do|no) reportei\b.{0,45}\b(?:mostra|indica|confirma|comprova|demonstra|revela)\w*\b/u;
 const pedeDivulgacao=/\b(?:publique|divulgue|apresente|mostre|explique|comunique)\b.{0,65}\b(?:alcance|engajamento|interacoes|desempenho (?:da|das) (?:redes|publicacoes|campanhas))\b/u.test(normal(pedido));
 const semReferenciaPublica=s=>idsNoTexto(s).length>0||units(s||'').some(frase=>{
  const t=normal(frase),atribuida=atribuicao.exec(t);
  if(!atribuida){
   const invocaHistorico=/\b(?:historicos?|registros? historicos?|dados historicos?)(?: recentes?| anteriores?| disponiveis?)? (?:mostra|indica|confirma|comprova|demonstra|revela)\w* que\b/u.test(t);
   if(!invocaHistorico||frase.trim().endsWith('?'))return false;
   return !documentos.some(d=>units(d.trecho||'').some(f=>normal(f)===t));
  }
  const conclusao=t.slice(atribuida.index+atribuida[0].length);
  return !pedeDivulgacao||!/^\s*(?:que\s+)?(?:o |a |as |os |um |uma )?(?:alcance|engajamento|interacoes|publicacoes|campanha|publico|post|reels)\b/u.test(conclusao);
 });
 const campos=['copy','roteiro'].filter(k=>semReferenciaPublica(ficha[k]));
 if(!campos.length)return;
 const antes=Object.fromEntries(campos.map(k=>[k,ficha[k]]));
 const citadas=[...new Set(campos.flatMap(k=>idsNoTexto(ficha[k])))].map(id=>porId.get(id));
 const publicacoes=citadas.length?citadas:[pauta.origemDoTema?.publicacao].filter(Boolean);
 const resposta=etapa('ficha-'+numero+'-referencia-publica','Confira o uso do Reportei na peça. Refaça os campos preservando o objetivo do pedido. Alcance e interações medem a distribuição do conteúdo. Para explicar o assunto ao leitor, use apenas o que o texto das fontes sustenta. Não complete trechos cortados nem transforme métricas em prova de resultados do serviço. Mantenha os identificadores na conferência interna. '+JSON.stringify({pedido,titulo:pauta.titulo,antes,publicacoes,documentos}),object(Object.fromEntries(campos.map(k=>[k,string]))));
 const invalidos=campos.filter(k=>!resposta[k]?.trim()||semReferenciaPublica(resposta[k]));
 const revisada={...resposta};
 if(invalidos.length){
  const trechos=publicacoes.flatMap(p=>units(p.trecho||'').filter(f=>!/(?:…|\.{3})\s*$/u.test(f)));
  const evidencias=documentos.map(d=>d.trecho).filter(Boolean);
  const nova=etapa('ficha-'+numero+'-refazer-com-texto-da-fonte','Redija do zero os campos indicados desta pauta. Use as frases completas disponíveis como apoio ao assunto. Para explicar uma consequência, confira que ela aparece no trecho. Descreva apenas o que está documentado. Atribuir uma conclusão a um histórico exige uma passagem explícita do documento com essa conclusão. Deixe a escolha do canal e os dados de desempenho na análise editorial. '+JSON.stringify({pedido,titulo:pauta.titulo,trechosDaPublicacao:trechos,trechosDosDocumentos:evidencias,campos:invalidos}),object(Object.fromEntries(invalidos.map(k=>[k,string]))));
  for(const k of invalidos)revisada[k]=nova[k];
 }
 for(const k of campos){
  if(!revisada[k]?.trim()||semReferenciaPublica(revisada[k]))throw Error('O campo '+k+' da pauta '+numero+' ainda exige revisão da referência interna do Reportei.');
 }
 for(const k of campos)ficha[k]=revisada[k].trim();
 ficha.conferenciaDaCitacaoDoRelatorio={antes,publicacoes:publicacoes.map(p=>p.id),...(invalidos.length&&{primeiraTentativa:resposta,camposRefeitos:invalidos}),depois:Object.fromEntries(campos.map(k=>[k,ficha[k]]))};
}
module.exports.conferirCodigosDoRelatorio=conferirCodigosDoRelatorio;
function conferirFechamentoHistorico(ficha,pauta,numero,ctx,pedido,etapa){
 const fechamento=units(ficha.copy).at(-1);
 if(!fechamento||!ficha.copy.trimEnd().endsWith(fechamento)||(fechamento.match(/[\p{L}\p{N}]+/gu)||[]).length<16)return;
 if(/[“”«»"]|^\s*(?:fonte|créditos?|elaboração)\s*:/iu.test(fechamento))return;
 const historicas=ctx.fontes.filter(d=>d.tipoDeFonte==='tarefa Dropbox'&&d.tarefaDoAcervo&&d.revisaoDoAcervo&&/^\d{4}-\d\d-\d\d/u.test(d.data||'')&&d.data.slice(0,7)<ctx.mes);
 const origem=historicas.find(d=>d.trecho?.includes(fechamento));
 if(!origem)return;
 const compromissos=[pedido,...(ctx.regrasConfirmadas||[]).map(r=>r.regra)].filter(Boolean);
 if(compromissos.some(texto=>texto.includes(fechamento)))return;
 const resposta=etapa('ficha-'+numero+'-conferir-fechamento','O encerramento aparece integralmente em uma tarefa anterior. Julgue se o pedido exige repetir a chamada, assinatura ou citação. Nesse caso, devolva em compromisso o trecho literal da orientação que justifica manter a frase. Caso contrário, proponha somente um encerramento próprio para esta pauta, com os fatos já presentes na ficha. Pode omitir o encerramento quando a frase anterior já conclui o texto. Preserve as falas atribuídas e os créditos. '+JSON.stringify({compromissos,pauta:pauta.titulo,copy:ficha.copy,fechamento,origem:origem.arquivo}),object({compromisso:string,encerramento:string}));
 const combinado=resposta.compromisso?.trim();
 if(combinado&&/\b(?:mantenha|manter|preserv\w*|reproduz\w*|repita|repetir|reutiliz\w*|assinatura|slogan|obrigatóri\w*|literal\w*)\b/iu.test(combinado)&&compromissos.some(texto=>texto.includes(combinado)))return;
 const antes=ficha.copy,corpo=antes.slice(0,antes.lastIndexOf(fechamento));
 const repetida=s=>s&&(historicas.some(d=>d.trecho?.includes(s))||units(s).some(x=>corpo.includes(x)));
 let candidata=resposta.encerramento?.trim();
 if(typeof candidata!=='string')return;
 if(repetida(candidata)){
  const nova=etapa('ficha-'+numero+'-refazer-fechamento','A primeira tentativa repetiu texto do acervo ou da própria ficha. Leia o corpo a seguir como ele ficará sem aquela frase. Se o texto já fecha a ideia, escolha concluir no corpo. Se faltar uma conclusão necessária ao briefing, formule uma frase nova e específica ancorada no corpo. '+JSON.stringify({pedido,titulo:pauta.titulo,corpo}),object({decisao:{type:'string',enum:['concluir no corpo','acrescentar conclusão']},encerramento:string}));
  candidata=nova.decisao==='concluir no corpo'?'':nova.encerramento?.trim();
  if(typeof candidata!=='string'||repetida(candidata))return;
 }
 const depois=(corpo+candidata).trimEnd();
 if(!depois.trim()||depois===antes)return;
 ficha.copy=depois;
 require('./trilha-pedido.cjs').registrar('Planejamento · IA','Refez o encerramento da pauta '+numero+' após comparar com o acervo',{'Tarefa de origem':origem.tarefaDoAcervo,'Revisão no Dropbox':origem.revisaoDoAcervo,'Copy antes':antes,'Copy proposta':depois});
}
module.exports.conferirFechamentoHistorico=conferirFechamentoHistorico;
module.exports.trechoDoMes=trechoDoMes;
module.exports.historicoCurto=historicoCurto;
module.exports.acaoComDataEmAberto=acaoComDataEmAberto;
function preservarNomesDaSerie(pautas,linhas){
 const titulos=pautas.map(p=>normal(p.titulo));
 const nomes=linhas.map(l=>normal(l.nome));
 for(const [i,pauta] of pautas.entries()){
  const ordinal=/^\s*(\d{1,2})\s*[ºª°]\s+/u.exec(linhas[i]?.nome||'');
  const perdeuNumero=ordinal&&!new RegExp('(?:^|\\D)'+ordinal[1]+'\\s*[ºª°](?:\\s|$)','u').test(pauta.titulo);
  if(!perdeuNumero&&titulos.indexOf(titulos[i])===titulos.lastIndexOf(titulos[i]))continue;
  if(!nomes[i]||nomes.indexOf(nomes[i])!==nomes.lastIndexOf(nomes[i]))continue;
  pauta.titulo=linhas[i].nome;
 }
}
module.exports.preservarNomesDaSerie=preservarNomesDaSerie;
function conferirVinculosDoCronograma(pautas,linhas,tarefas,pedido=''){
 for(const [i,pauta] of pautas.entries()){
  const linha=linhas[i],nome=normal(linha.nome);
  const indicacoes=pedido.split(/[.!?;\n]+/).filter(s=>{
   const frase=normal(s);
   if(/\b(?:nao|talvez|confirmar se|conferir se|verificar se)\b/.test(frase))return false;
   return nome&&(' '+frase+' ').includes(' '+nome+' ')&&/\b(?:vincule|vinculada|corresponde|associe|use a tarefa)\b/.test(frase);
  });
  const visivel=[linha.nome,...(linha.observacoes||[]),...indicacoes].filter(s=>!/[?]/.test(s)&&!/\b(?:nao (?:usar|vincul\w*|associ\w*|corresponde)|talvez|possivel|a confirmar|conferir se|verificar se|cancelad\w*)\b/.test(normal(s))).join(' ');
  const ids=new Set(Array.from(visivel.matchAll(/(?:\btarefa\s*(?:n[ºo°.]?\s*)?[#:]?\s*|\bID\s*[:#]?\s*|#)(\d{6,9})\b/giu),m=>m[1]));
  const cabiveis=(tarefas||[]).filter(t=>ids.has(String(t.id))&&Number(t.situation??t.situacao)!==40&&Number(t.type??t.tipo)!==43);
  pauta.tarefa=cabiveis.length===1?String(cabiveis[0].id):'';
 }
}
module.exports.conferirVinculosDoCronograma=conferirVinculosDoCronograma;
function conferirTitulosAntesDaRedacao(pautas,linhas,pedido,etapa){
 const vistos=new Set();
 for(const [i,p] of pautas.entries()){
  if(vistos.has(normal(p.titulo))){
   const contexto=pautas.map(({data,titulo,acao})=>({data,titulo,acao}));
   const r=etapa('distinguir-pauta-'+(i+1),'Duas pautas têm o mesmo título. Diferencie a contribuição desta publicação para o leitor, mantendo a data, o compromisso, a finalidade e a referência fornecida. Não invente um episódio, pessoa, data, aprovação ou dado. O título deve identificar esta pauta por si. '+JSON.stringify({pedido,calendario:contexto,pauta:i+1,linhaDoCronograma:linhas?.[i]}),object({titulo:string}));
   const titulo=r.titulo?.trim(),outros=pautas.filter((_,n)=>n!==i).map(x=>normal(x.titulo));
   if(!titulo||outros.includes(normal(titulo)))throw Error('A pauta '+(i+1)+' ainda tem título ausente ou repetido. Confira o calendário antes de redigir as fichas.');
   p.titulo=titulo;
  }
  vistos.add(normal(p.titulo));
 }
}
module.exports.conferirTitulosAntesDaRedacao=conferirTitulosAntesDaRedacao;
function conferirTitulosDePlanosAnteriores(pautas,ctx,linhas,pedido,etapa){
 const titulos=new Map();
 for(const c of ctx.cronogramasAnteriores||[]){
  if(!c.revisao||!c.revisaoRecibo||!c.periodo||c.periodo>=ctx.mes)continue;
  for(const pauta of c.pautas){
   const chave=normal(pauta.titulo.replace(/^\[[^\]]+\]\s*/u,''));
   if(chave.length<12||chave.split(' ').length<3)continue;
   const situacao=pauta.situacaoNoEkyte===40?'Cancelada':pauta.etapaNaPlanilha;
   const anterior=titulos.get(chave);
   if(anterior){
    const cancelada=etapa=>/^cancelad[oa]$/iu.test(etapa||'');
    const mesmaSituacao=cancelada(situacao)===cancelada(anterior.etapaNaPlanilha);
    if(mesmaSituacao&&c.periodo<=anterior.periodo)continue;
    if(!mesmaSituacao&&cancelada(situacao))continue;
   }
   titulos.set(chave,{documento:c.documento,revisao:c.revisao,periodo:c.periodo,trecho:pauta.titulo,linha:pauta.linha,etapaNaPlanilha:situacao,projeto:c.projeto,caminho:c.path,recibo:c.recibo,...(pauta.tarefaNoEkyte&&{tarefa:pauta.tarefaNoEkyte,estadoDaTarefa:pauta.situacaoNoEkyte})});
  }
 }
 for(const d of ctx.fontes||[]){
  if(d.tipoDeFonte==='tarefa Dropbox'&&d.tarefaDoAcervo&&d.revisaoDoAcervo&&/^\d{4}-\d{2}-\d{2}/u.test(d.data||'')&&d.data.slice(0,7)<ctx.mes){
   for(const parte of d.arquivo.split('|')){
    const trecho=parte.trim(),chave=normal(trecho);
    if(chave.split(' ').length<5||titulos.has(chave))continue;
    titulos.set(chave,{documento:d.arquivo,tarefa:d.tarefaDoAcervo,revisao:d.revisaoDoAcervo,periodo:d.data.slice(0,7),trecho,caminho:d.caminho,estadoDaTarefa:d.estado,etapaNaPlanilha:Number(d.estado)===40?'Cancelada':undefined});
   }
  }
  const periodo=/\/(20\d{2})\/(0[1-9]|1[0-2])(?:_|-|\/)/u.exec(d.caminho||'');
  if(!d.revisao||!periodo||periodo[1]+'-'+periodo[2]>=ctx.mes||!/(?:planner|planejamento|calendário)/iu.test(d.arquivo))continue;
  for(const linha of String(d.trecho||'').split(/\r?\n/u)){
   const trecho=linha.trim().replace(/^#\d+\s+/u,'');
   const chave=normal(trecho);
   if(chave.split(' ').length>=5&&!titulos.has(chave))titulos.set(chave,{documento:d.arquivo,revisao:d.revisao,periodo:periodo[1]+'-'+periodo[2],trecho,cabecalho:/^#\d+\s+/u.test(linha.trim())});
  }
 }
 const localizar=(chave,titulo)=>titulos.get(chave)||(titulo&&titulos.get(normal(titulo.replace(/^\[[^\]]+\]\s*/u,''))))||(chave.split(' ').length>=7&&[...titulos].find(([linha,registro])=>registro.cabecalho&&(' '+linha+' ').includes(' '+chave+' '))?.[1]);
 if(!titulos.size)return;
 const documentos=documentosParaRetomada(ctx,pedido);
 const retomadas=pedido.split(/[.!?;\n]/u).filter(s=>!(/\b(?:nao|evite|sem)\b/u.test(normal(s)))).map(s=>{
  const frase=s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const comando=/\b(?:reutiliz\w*|republic\w*|repetir|repita|reaproveit\w*|preserv\w*|mantenh\w*)\s+(?:(?:todos?|todas?|[oa]s?|mesmos?|mesmas?|esses?|essas?)\s+){0,4}(?:titulos?|pautas?|chamadas?|planejamento|calendario)\b/iu.exec(frase);
  if(!comando)return;
  const complemento=frase.slice(comando.index+comando[0].length).trim();
  if(!complemento||/^(?:do (?:mes|planejamento|calendario) anterior|anteriores?)$/u.test(complemento))return 'todas';
  // A numeração depois do comando delimita quais pautas podem ser retomadas.
  const faixa=/^(?:n[º°.]?\s*)?(\d+)\s*(?:a|até|ate|[-–])\s*(\d+)\b/u.exec(complemento);
  if(faixa)return pautas.map((_,i)=>i+1).filter(n=>n>=Number(faixa[1])&&n<=Number(faixa[2]));
  const enumeracao=complemento.match(/^(?:n[º°.]?\s*)?(\d+(?:\s*(?:,|e)\s*\d+)*)\b/iu);
  if(enumeracao)return enumeracao[1].match(/\d+/gu).map(Number);
 });
 for(const [i,p] of pautas.entries()){
  const chave=normal(p.titulo),origem=localizar(chave,p.titulo);
  if(!origem)continue;
  const antes={titulo:p.titulo,acao:p.acao};
  const registro=p.comparacaoComPlanoAnterior={antes,origem,estado:'Conferir a retomada com a equipe.'};
  if(/^cancelad[oa]$/iu.test(origem.etapaNaPlanilha||'')){registro.estado=(origem.tarefa?'O título consta em uma tarefa cancelada do acervo.':'O título consta em uma linha cancelada do cronograma.')+' A publicação anterior precisa de outra evidência.';continue}
  const nomeNoPedido=normal(pedido).includes(chave)&&!normal(pedido).includes('nao use '+chave)&&!normal(pedido).includes('evite '+chave);
  if(linhas?.[i]||p.tarefa||nomeNoPedido||retomadas.some(r=>r==='todas'||r?.includes(i+1))){registro.estado='Título preservado para conferir com o pedido, o cronograma ou a tarefa vinculada.';continue}
  const outras=pautas.filter(q=>q!==p).map(q=>q.titulo);
  const revisada=etapa('distinguir-do-plano-anterior-'+(i+1),'A proposta reproduz um título de um plano anterior. Proponha um enfoque próprio para o mês solicitado que mude a ação ou a decisão do leitor. Preserve o público e as prioridades do briefing. Descarte o evento datado, o compromisso histórico ou a afirmação sem evidência vigente. Mudar apenas as palavras do título é insuficiente. Não atribua publicação ou aprovação à referência. Redija apenas título e ação. '+JSON.stringify({pedido,mes:ctx.mes,antes,origem,outras,documentosDoPedido:documentos}),object({titulo:string,acao:string}));
  const titulo=revisada.titulo?.trim(),acao=revisada.acao?.trim();
  if(!titulo||!acao||localizar(normal(titulo),titulo)||outras.some(t=>normal(t)===normal(titulo))||normal(acao)===normal(antes.acao)){
   registro.precisaConferir=true;registro.candidataRecusada={titulo:titulo||'',acao:acao||''};
   registro.estado='Proposta devolvida. A Redação precisa entregar título e ação distintos antes de substituir a pauta.';
   continue;
  }
  p.titulo=titulo;p.acao=acao;registro.estado='Enfoque refeito pela Redação. Conferir a diferença de abordagem.';registro.depois={titulo,acao};
 }
 revisarRetomadasDoAcervo(pautas,ctx,pedido,etapa,documentos);
 const refeitas=[];
 for(const [i,p] of pautas.entries()){
  const registro=p.comparacaoComPlanoAnterior;
  if(!registro?.depois||!registro.precisaConferir)continue;
  const anterior={...registro.depois},parecer=registro.parecer;
  const outras=pautas.filter(q=>q!==p).map(q=>q.titulo);
  const semMaterial=parecer.insumos?.some(m=>!m.fonte);
  const contexto=semMaterial?{pedido,data:p.data,temaAnterior:registro.antes.titulo,outras,documentos,insumosAusentes:parecer.insumos.filter(m=>!m.fonte).map(m=>m.descricao)}:{pedido,mes:ctx.mes,original:registro.antes,anterior,parecer,outras,documentos};
  const instrucao=semMaterial?'Replaneje esta publicação para que possa ser produzida hoje com os documentos fornecidos. Os insumos ausentes ainda não foram localizados. Escolha outra ação concreta que faça sentido mesmo que eles nunca sejam entregues. Não condicione a entrega a procurá-los ou pedi-los. Não converta uma informação antiga em oferta atual. O título vai para o leitor. Em ação diga qual conteúdo a equipe produzirá, para quem e com que finalidade.':'A revisão devolveu esta pauta. Redija um título e uma ação que resolvam a pendência. Preserve público e data. Escolha uma ação que a equipe possa produzir com as fontes fornecidas. Evite tratar a proposta de produção como atividade já realizada.';
  const candidata=etapa('refazer-enfoque-do-acervo-'+(i+1),instrucao+' Entregue uma única pauta para esta data. O pedido do mês contextualiza essa publicação. Título e ação devem permitir desenvolver a peça individual. '+JSON.stringify(contexto),object({titulo:string,acao:string}));
  const titulo=candidata.titulo?.trim(),acao=candidata.acao?.trim();
  registro.refacao={anterior,parecer,candidata:{titulo:titulo||'',acao:acao||''}};
  if(!titulo||!acao||localizar(normal(titulo))||outras.some(t=>normal(t)===normal(titulo))||(titulo===anterior.titulo&&acao===anterior.acao))continue;
  Object.assign(p,{titulo,acao});registro.depois={titulo,acao};refeitas.push({p,numero:i+1});
 }
 if(refeitas.length)revisarRetomadasDoAcervo(pautas,ctx,pedido,etapa,documentos,refeitas);
}
function documentosParaRetomada(ctx,pedido){
 return require('./afirmacoes.cjs').compactarTrechosIguais((ctx.fontes||[]).filter(d=>d.arquivo&&normal(pedido).includes(normal(d.arquivo))).map(d=>({id:d.id,arquivo:d.arquivo,documentoHomonimo:d.documentoHomonimo,trecho:d.trecho?.slice(0,2400)})));
}
function revisarRetomadasDoAcervo(pautas,ctx,pedido,etapa,documentos=documentosParaRetomada(ctx,pedido),refeitas){
 const alteradas=refeitas||pautas.map((p,i)=>({numero:i+1,p})).filter(({p})=>p.comparacaoComPlanoAnterior?.depois);
 const {insumosDaProposta,provaDoInsumo}=require('./material-da-proposta.cjs');
 const fontes=(ctx.fontes||[]).map(d=>({id:d.id,texto:d.trecho||'',arquivo:d.arquivo,revisao:d.revisao}));
 for(const canal of ctx.reportei?.canais||[]){
  for(const [indicador,valor] of canal.metrics||[])if(typeof valor==='number')fontes.push({id:ctx.reportei.id,arquivo:canal.platform,texto:indicador+' · '+valor});
 }
 for(let i=0;i<alteradas.length;i+=4){
  const grupo=alteradas.slice(i,i+4);
  const entradas=grupo.map(({numero,p})=>({numero,data:p.data,anterior:p.comparacaoComPlanoAnterior.antes,proposta:{titulo:p.titulo,acao:p.acao},parecerAnterior:p.comparacaoComPlanoAnterior.refacao?.parecer}));
  const schema=object(Object.fromEntries(grupo.map(({numero})=>['pauta'+numero,object({decisao:{type:'string',enum:['seguir','conferir']},trecho:string,motivo:string})])));
  const resposta=etapa('conferir-enfoques-do-acervo-'+grupo[0].numero,'Compare a ação do leitor na versão anterior e na proposta para cada data. Uma troca de palavras, de mês ou de opções da mesma enquete pode manter a mesma ideia. Confira se a proposta introduz uma estação, evento, serviço, autoria ou resultado sem base atual. Uma ideia para a equipe produzir difere de atribuir a ela uma realização. Avalie também o título. Marque conferir se houver problema ou dúvida. Em trecho copie literalmente a passagem da proposta que fundamenta o parecer. Em motivo explique o que mudou para o público ou o que ainda precisa ser corrigido. '+JSON.stringify({pedido,mes:ctx.mes,pautas:entradas,documentos}),schema);
  for(const {numero,p} of grupo){
   const leitura=resposta['pauta'+numero],registro=p.comparacaoComPlanoAnterior;
   const trecho=leitura?.trecho?.trim(),localizado=trecho&&[p.titulo,p.acao].some(s=>s.includes(trecho));
   registro.parecer={trecho:trecho||'',motivo:leitura?.motivo||'',decisao:localizado&&leitura.motivo?.trim()?leitura.decisao:'conferir'};
   if(propoePlanejarOMes(p.acao)){
    registro.parecer={...registro.parecer,leituraEditorial:{...registro.parecer},decisao:'conferir',trecho:p.acao,motivo:'A ação propõe produzir um conjunto de pautas. Falta definir o conteúdo da publicação desta data.'};
   }
   const materiais=insumosDaProposta(p);
   if(materiais.length){
    const verificacoes=materiais.map(insumo=>{
     const opcoes=fontes.flatMap(f=>units(f.texto).filter(t=>provaDoInsumo(insumo,f,t)).slice(0,3).map(t=>({id:f.id,arquivo:f.arquivo,revisao:f.revisao,trecho:t}))).slice(0,12);
     if(!opcoes.length)return {...insumo,estado:'sem evidência identificada'};
     const chaves=opcoes.map((_,i)=>'F'+(i+1));
     const r=etapa('verificar-insumo-'+numero+'-'+insumo.tipo+'-'+materiais.indexOf(insumo)+(refeitas?'-refacao':''),'Verifique se a passagem comprova o material efetivamente exigido pela proposta, para a mesma entidade, finalidade e período. Intenção de coletar, existência de um serviço e menção a pacientes não comprovam depoimentos reais nem a autoria de um material. Um indicador agregado não mede um atributo específico do público. Se faltar qualquer vínculo, escolha nenhuma. '+JSON.stringify({pauta:p.titulo,mes:ctx.mes,insumo,opcoes:opcoes.map((o,i)=>({chave:chaves[i],...o}))}),object({prova:{type:'string',enum:['nenhuma',...chaves]},motivo:string}));
     const fonte=opcoes[chaves.indexOf(r.prova)];
     return {...insumo,estado:fonte?'passagem identificada':'sem evidência identificada',fonte,motivo:r.motivo};
    });
    registro.parecer.insumos=verificacoes;
    const faltas=verificacoes.filter(v=>!v.fonte);
    if(faltas.length){
     registro.parecer.leituraEditorial??={decisao:registro.parecer.decisao,motivo:registro.parecer.motivo};
     const pendenciaDeFormato=propoePlanejarOMes(p.acao)?registro.parecer.motivo+' ':'';
     registro.parecer.decisao='conferir';
     registro.parecer.motivo=pendenciaDeFormato+'Falta identificar a fonte de '+faltas.map(f=>f.descricao).join(' e ')+'. Peça o material à equipe ou proponha uma ação que dispense esse insumo.';
    }
   }
   const {conferirComemoracao,divergenciaDoMesAtual}=require('./data-da-comemoracao.cjs');
   const datas=[p.titulo,p.acao].map(s=>conferirComemoracao(s,p.data,fontes)).filter(Boolean);
   const ausentes=datas.filter(d=>!d.fonte);
   const mes=divergenciaDoMesAtual(p.titulo,p.data);
   if(mes)ausentes.push({motivo:mes});
   if(datas.length)registro.parecer.comemoracoes=datas;
   if(ausentes.length){
    const parecerAnterior=registro.parecer;
    registro.parecer={...parecerAnterior,leituraEditorial:parecerAnterior.leituraEditorial||{decisao:parecerAnterior.decisao,motivo:parecerAnterior.motivo},decisao:'conferir',motivo:[...(parecerAnterior.decisao==='conferir'?[parecerAnterior.motivo]:[]),...ausentes.map(d=>d.motivo)].join(' ')};
   }
   registro.precisaConferir=registro.parecer.decisao!=='seguir';
   registro.estado=registro.precisaConferir?'Nova abordagem em revisão.':'Nova abordagem conferida para desenvolver a ficha.';
  }
 }
}
function propoePlanejarOMes(acao){
 const texto=normal(acao);
 return /\b(?:produzir\w*|mont\w*|cri\w*|elabor\w*|organiz\w*)\s+(?:um |o )(?:calendario|planejamento|cronograma)\b[^.!?]{0,100}\b(?:\d+|varias|diversas|oito|dez|doze) pautas\b/u.test(texto);
}
module.exports.propoePlanejarOMes=propoePlanejarOMes;
module.exports.revisarRetomadasDoAcervo=revisarRetomadasDoAcervo;
module.exports.conferirTitulosDePlanosAnteriores=conferirTitulosDePlanosAnteriores;
module.exports.pecasDoCronograma=pecasDoCronograma;
module.exports.linhasDoCronograma=linhasDoCronograma;
module.exports.validarPrazoDeAprovacao=validarPrazoDeAprovacao;
module.exports.datasDasLinhas=datasDasLinhas;
module.exports.gerarCalendario=gerarCalendario;
module.exports.lerEtapaSalva=lerEtapaSalva;
module.exports.hashDaEtapa=hashDaEtapa;
module.exports.conferirEstrategiaDoQuestionario=conferirEstrategiaDoQuestionario;
