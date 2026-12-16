const catalog=require('./clientes.cjs');
const {textoPlano:tidy,textosFormularios,comFormulario,complementarArquivo}=require('./texto-formulario.cjs');
const {readConnector,lerRevisaoDropbox}=require('../conector-leitura.cjs');
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function linhasDoDocumento(texto,titulo,minimo=16){
 const linhas=texto.split(/\r?\n/).map(tidy);
 if(!/\.pdf$/iu.test(titulo))return linhas.filter(l=>l.length>=minimo);
 const blocos=[];
 for(const linha of linhas){
  if(!linha)continue;
  const anterior=blocos.at(-1);
  // O extrator do Dropbox põe linhas em branco até no meio de uma frase.
  // Reúna continuações na ordem original, antes de selecionar por palavra-chave.
  if(anterior?.length>15&&linha.length>=5&&!/[.!?;:]$/u.test(anterior)&&/^\p{Ll}/u.test(linha)&&!/^\p{Lu}[\p{Lu}\s\d-]+$/u.test(anterior)){
   blocos[blocos.length-1]+=' '+linha;
  }else blocos.push(linha);
 }
 return blocos.filter(l=>l.length>=minimo);
}
const caminhoTecnico=caminho=>/\b(?:artigos?|manuais|procedimentos?|memoriais|especificac(?:ao|oes))\b/u.test(normalize(caminho).replace(/[_-]/gu,' '));
function passagensDeTransicao(linhas){
 const movimento=/\b(?:transporte|encaminhamento|remessa|despacho|entrega|recebimento|transferencia|triagem|embarque|desembarque|descarga|montagem|instalacao)\b/u;
 const acao=/\b(?:passam? por|seguem? (?:para|ate)|(?:e|sao) (?:(?:encaminhad|enviad|transportad|recebid|transferid)[oa]s?|entregues?)|(?:sai|saem) (?:da|do)|chegam? (?:ao|a))\b/u;
 return linhas.filter(linha=>{
  const texto=normalize(linha);
  return linha.length<=1200&&movimento.test(texto)&&acao.test(texto)&&!linha.includes('?');
 }).slice(0,2);
}
function passagensPorAmbiente(linhas,consultas){
 const normal=s=>' '+normalize(s).replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const trechos=[];
 for(const termos of consultas){
  let encontrados=0;
  for(const [i,linha] of linhas.entries()){
   if(linha.length<16||!termos.some(t=>normal(linha).includes(normal(t))))continue;
   const referencia=/^(?:ess[ae]|est[ae]) (coleção|linha|família|modelo|produto|projeto)\b/iu.exec(linha);
   const anterior=linhas[i-1];
   const contextual=referencia&&anterior&&anterior.length<=900&&normal(anterior).includes(normal(referencia[1]));
   trechos.push(contextual?anterior+' '+linha:linha);
   if(++encontrados===3)break;
  }
 }
 return trechos;
}
const stop=new Set('para como este mesmo quero preciso vamos fazer entao agora novo nova criar monte montar preparar trabalhar trazer definir planejamento planejar mensal janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro semanas semana cada qual quais pessoa pessoas anteriores anterior acordo disponiveis disponivel deixe deixar informe incluir informar propor proposta propostas pedidos equipe cliente briefing mes pautas pauta ja bases base dados tarefas tarefa canais canal conferir verifique antes ativos cadastradas comprovado evidencia validacao datas distribuicao publicacao caso gente pode fonte fontes outro outros aquela aquele sobre isso essa esse esta nesta nessa pelos pelas pelos publicar publicar estruturar referencias resultado resultados'.split(' '));
const words=s=>[...new Set(normalize(s).match(/[a-z0-9]{4,}/g)||[])].filter(w=>!stop.has(w));
function contextosDoAssunto(trecho){
 const lista=trecho.match(/\bem\s+([^,;:]{2,50}(?:,\s*[^,;:]{2,50}){1,4}\s+e\s+[^,;:]{2,50})$/iu);
 const itens=lista?lista[1].split(/,\s*|\s+e\s+/u).map(s=>s.trim()):[];
 return itens.length>=3&&itens.every(s=>/^[\p{L}\d-]+(?:\s+[\p{L}\d-]+){0,3}$/u.test(s))?itens:[];
}
function modeloDoPedido(brief){
 if(!/\b(?:produto|modelo|ficha técnica|especificaç\p{L}*)\b/iu.test(brief))return '';
 const citacao=String(brief).match(/\b(?:sobre [oa]|modelo|produto)\s+([\p{Lu}][\p{L}\d-]*(?:\s+[\p{Lu}\d][\p{L}\d-]*){0,4})\s+d[ao]\s+\p{Lu}/u);
 return citacao?.[1]||'';
}
function contextoDoModelo(pedido,refs){
 const modelo=modeloDoPedido(pedido);
 if(!modelo)return;
 const produto=' '+normalize(modelo).replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const menciona=s=>(' '+normalize(s).replace(/[^a-z0-9]+/g,' ').trim()+' ').includes(produto);
 const porFonte=[];
 for(const r of refs){
  if(r.id==='B'||r.type==='cadastro de tarefa'||String(r.estado)==='40')continue;
  const documentoDoProduto=menciona(r.title)&&!(/\b(?:comparativo|comparacao|versus|vs|catalogo geral)\b/u.test(normalize(r.title)));
  const diretas=[],porTitulo=[];
  for(const trecho of require('./afirmacoes.cjs').units(r.text)){
   if(!trecho||trecho.length>2200)continue;
   const explicita=menciona(trecho);
   if(!documentoDoProduto&&!explicita)continue;
   const lista=explicita?diretas:porTitulo;
   if(lista.length<6)lista.push({fonte:r.id,documento:r.title,trecho});
   if(diretas.length===6)break;
  }
  if(diretas.length||porTitulo.length)porFonte.push({diretas,porTitulo});
 }
 const passagens=[];
 for(const categoria of ['diretas','porTitulo']){
  for(let i=0;i<6&&passagens.length<6;i++)for(const fonte of porFonte){
   if(fonte[categoria][i])passagens.push(fonte[categoria][i]);
   if(passagens.length===6)break;
  }
 }
 return {modelo,passagens,orientacao:'Use o briefing para os atributos explicitamente informados. Para qualquer função adicional, confira se uma passagem vincula a função a este modelo. Material geral da categoria pode contextualizar o assunto. Não atribua ao produto recursos de outros modelos ou efeitos do ambiente.'};
}
function fontesDaApresentacaoDoProduto(pedido,modelo,fontes,classificar){
 if(!modelo)return fontes;
 const {object,string}=require('../consulta-editorial.cjs');
 const escopo=classificar('Leia o pedido e classifique o assunto da legenda. Se pede somente apresentar o produto identificado, use produto. Se pede também explicar um conceito, fazer uma comparação, usar uma campanha, adotar referência de voz, consultar outra peça ou desenvolver outra situação, use contexto. Citar o formato, orientar a composição da foto ou pedir que se confiram especificações são condições de produção. Em caso de dúvida use contexto. '+JSON.stringify({pedido,modelo:modelo.modelo}),object({escopo:{type:'string',enum:['produto','contexto']},motivo:string}),{somenteConteudoPublico:true});
 if(escopo.escopo!=='produto'||!escopo.motivo?.trim())return fontes;
 return fontes.flatMap(f=>{
  if(f.id==='B'||f.task&&pedido.match(/\b\d{6,9}\b/gu)?.includes(String(f.task)))return [f];
  const trechos=modelo.passagens.filter(p=>p.fonte===f.id).map(p=>p.trecho);
  return trechos.length?[{...f,text:trechos.join('\n')}]:[];
 });
}
function termosDoAssunto(brief,soContextos=false){
 const trecho=String(brief||'').match(/\b(?:sobre|a respeito de|com foco em|tema\s*:)\s*([^.!?\n]{3,240})/iu)?.[1];
 if(!trecho)return [];
 const termos=new Set(words(trecho));
 const genericas=new Set(['POST','POSTS','REELS','STORY','STORIES','CTA','SEO','PDF','IA','RH','DO','DA','DE','EM','COM']);
 const siglas=[...new Set(trecho.match(/(?<![\p{L}\p{N}])[A-Z]{2,6}(?![\p{L}\p{N}])/gu)||[])].filter(s=>!genericas.has(s));
 const locais=[...trecho.matchAll(/\bem\s+([\p{Lu}][\p{L}]{3,}(?:\s+(?:de\s+)?[\p{Lu}][\p{L}]{2,})*)/gu)].map(m=>m[1]);
 const palavras=[...new Set(trecho.match(/[\p{L}\p{N}]{4,}/gu)||[])].filter(t=>termos.has(normalize(t)));
 const modelos=[...trecho.matchAll(/\b([\p{Lu}][\p{L}\d]{3,})\s+([A-Z]|\d+[A-Z]?)(?![\p{L}\d])/gu)]
  .filter(m=>termos.has(normalize(m[1]))&&!['A','E','O'].includes(m[2])).map(m=>m[0]);
 const contextos=contextosDoAssunto(trecho);
 if(soContextos)return contextos;
 return [...new Set([modeloDoPedido(brief),...modelos,...siglas,...locais,...contextos,...palavras].filter(Boolean))].slice(0,Math.max(4,contextos.length));
}
const adOps=s=>/remarketing|trafego pago|pmax|configura.{0,8} campanha|estrutura de campanhas no google|google ads|pixel da meta|campanha de pesquisa/.test(normalize(s));
function belongs(p,path){
 if(!path||!p.folder||!path.startsWith(p.folder+'/'))return false;
 const segment=normalize(path.slice(p.folder.length+1));
 if(p.workspace===141102&&/\biesapm\b|instituto de ensino/.test(segment))return false;
 if(p.workspace===99683&&/palavra speakers/.test(segment))return false;
 return true;
}
async function list(call,path){
 const entries=[];let page=await call('list_folder',{path,recursive:false,max_results:600});
 while(true){entries.push(...page.entries);if(!page.has_more)return entries;page=await call('list_folder',{cursor:page.cursor})}
}
async function buscarHistoricoDasPautas(p,packet,pecas,call,reserva){
 if(packet.client!==p.id||!p.dossier)return {sources:[],notes:[]};
 const raiz=p.dossier+'/TAREFAS',existentes=new Set((packet.dropbox?.sources||[]).map(s=>String(s.task)));
 const excluidas=require('./escopo.cjs').tarefasComContaDivergente(packet);
 for(const id of reserva?.tarefasReservadas||[])excluidas.add(String(id));
 if(reserva)excluidas.add(String(reserva.tarefa));
 const titulos=pecas.map(f=>f.titulo).filter(Boolean);
 const fontes=[],notas=[];
 const pastas=(await list(call,raiz)).filter(f=>f.object_type==='folder'&&/^\d+_/u.test(f.name)&&
  !existentes.has(String(parseInt(f.name)))&&!excluidas.has(String(parseInt(f.name))));
 const candidatas=new Set();
 for(const titulo of titulos){
  const termos=words(titulo);
  if(termos.length<2)continue;
  const porNome=pastas.map(f=>{
   const componentes=new Set(normalize(f.name).split(/[^a-z0-9]+/u));
   return {f,pontos:termos.filter(t=>componentes.has(t)).length};
  }).filter(x=>x.pontos>=Math.max(2,Math.ceil(termos.length*0.6)));
  porNome.sort((a,b)=>b.pontos-a.pontos||parseInt(b.f.name)-parseInt(a.f.name));
  for(const {f} of porNome.slice(0,2))candidatas.add(f);
 }
 for(const f of candidatas){
  const pasta=raiz+'/'+f.name;
  if((f.path_display||f.path)!==pasta)continue;
  let files;
  try{files=await list(call,pasta)}
  catch(erro){
   notas.push('Pasta histórica com consulta incompleta: '+f.name);
   if(/RATE_LIMIT_EXCEEDED|tempo da consulta|conector encerrado/iu.test(erro.message))break;
   continue;
  }
  const doc=await lerDossie(p,f,files,call,notas);
  if(!doc||!/^\d{4}-\d{2}-\d{2}/u.test(doc.date||'')||doc.date.slice(0,7)>=packet.month||
     packet.project&&String(doc.project)!==String(packet.project))continue;
  if(!titulos.some(t=>require('../../calendario-entrega.cjs').paraleloHistorico(t,doc.title,doc.excerpt)))continue;
  fontes.push({...doc,usoNaConsulta:'Comparação com o histórico após a primeira redação'});
 }
 const escopo=require('./escopo.cjs').scoped(p,{sources:fontes},packet.brief);
 if(escopo.sources.length){
  try{await require('./historicos.cjs').attach(p,escopo.sources,call,packet.brief)}
  catch{
   notas.push('Conferência de inventários e recibos históricos incompleta.');
   for(const s of escopo.sources)s.cobertura=require('./cobertura.cjs').reconciliar(s.cobertura||{},{situacao:'Conferência parcial de inventários e recibos.'});
  }
 }
 const autorizadas=reserva?require('../../reserva-editorial.cjs').filtrar({client:p.id,dropbox:escopo},reserva).dropbox:escopo;
 return {sources:autorizadas.sources,notes:notas};
}
async function conferirHistoricoDasPautas(p,packet,pecas,reserva,connect=readConnector){
 const encontrados=await connect('dropbox',call=>buscarHistoricoDasPautas(p,packet,pecas,call,reserva));
 if(!encontrados.sources.length)return encontrados;
 const historico={client:p.id,dropbox:encontrados,ekyte:{tasks:[]}};
 await conferirTarefasCitadas(p,encontrados.sources.map(s=>s.task).join(' '),historico,connect);
 for(const s of encontrados.sources){
  const registro=historico.ekyte.verificacoesDeTarefa?.find(t=>String(t.id)===String(s.task));
  if(registro)s.conferenciaHistoricaNoEkyte=registro;
 }
 return encontrados;
}
async function lerDossie(p,folder,files,call,notes){
 const atualizados=files.filter(f=>/^DADOS_ATUAIS_FORMULARIOS_\d{8}_V\d+\.json$/iu.test(f.name))
  .sort((a,b)=>b.name.localeCompare(a.name,'pt-BR',{numeric:true}));
 const original=files.find(f=>f.name==='DADOS_V1.json');
 const candidatos=[...atualizados,...(original?[original]:[])];
 for(const f of candidatos){
  try{
   const meta=(await call('get_file_metadata',{path_or_file_id:f.file_id})).file;
   const pastaEsperada=p.dossier+'/TAREFAS/'+folder.name+'/';
   if(!meta?.rev||meta.path_display!==pastaEsperada+f.name)continue;
   const data=await lerRevisaoDropbox(call,f.file_id,meta);
   const j=JSON.parse(data.text),tarefa=j.task,id=parseInt(folder.name);
   const ids=[j.task_id,j.id,tarefa?.id].filter(v=>v!=null);
   const workspaces=[j.workspace_id,tarefa?.workspaceId,tarefa?.workspace?.id].filter(v=>v!=null);
   if(!tarefa?.title||!ids.length||!ids.every(v=>Number(v)===id)||!workspaces.length||!workspaces.every(v=>Number(v)===Number(p.workspace)))continue;
   const formularios=textosFormularios({...j,task_id:id});
   if(f!==original&&!formularios.length)continue;
   const outrasColetas=candidatos.filter(a=>a!==f).map(a=>({arquivo:a.file_id,nome:a.name}));
   const descricoesDosFormularios=require('./texto-formulario.cjs').descricoesDosFormularios(j,id);
   return comFormulario({id:f.file_id,title:tarefa.title,task:id,date:tarefa.currentDueDate,...(tarefa.placementStartDate&&{veiculacaoPrevistaNoCadastro:tarefa.placementStartDate}),project:tarefa.ctcTaskProjectId,kind:'tarefa Dropbox',path:meta.path_display,rev:meta.rev,url:data.url,estado:tarefa.situation,cadastradoPor:tarefa.createBy?.userName||tarefa.createdBy?.userName||null,autoria:'O cadastro da tarefa não comprova autoria do texto',excerpt:tidy(tarefa.description).slice(0,3200),outrasColetas,descricoesDosFormularios,...(j.status?{limiteDaColeta:j.status}:{})},formularios);
  }catch{notes.push('Dossiê com leitura incompleta: '+folder.name+'/'+f.name)}
 }
}
async function lerBriefingsAnexos(p,folder,fonte,call,notes){
 const dir=p.dossier+'/TAREFAS/'+folder.name+'/ANEXOS';
 const saida=[];
 try{
  const files=await list(call,dir);
  const entradas=files.filter(f=>f.object_type==='file'&&/briefing/i.test(f.name)&&/\.(docx|pdf|txt|md)$/i.test(f.name)&&!/aprovad|gabarito|resultado final|vers[aã]o final|resposta final/i.test(f.name));
  for(const f of entradas.slice(0,2)){
   try{
    const antes=(await call('get_file_metadata',{path_or_file_id:f.file_id})).file;
    if(!antes?.rev||antes.path_display!==dir+'/'+f.name)continue;
    const data=await lerRevisaoDropbox(call,f.file_id,antes);
    const txt=String(data.text||'').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[contato omitido]').trim();
    if(txt.length<40||/Unable to extract|Não foi possível extrair/i.test(txt.slice(0,140)))throw Error('Sem texto');
    saida.push({task:fonte.task,project:fonte.project,estado:fonte.estado,date:fonte.date,id:f.file_id,title:f.name,rev:antes.rev,path:antes.path_display,url:data.url,kind:'briefing anexado à tarefa',autoria:'Autoria do briefing a confirmar',excerpt:txt.slice(0,24000),limite:txt.length>24000?'Trecho inicial do briefing. Há conteúdo adicional no arquivo.':'Orientações do pedido original.'});
   }catch{notes.push('Leitura incompleta do briefing anexado: '+f.name)}
  }
 }catch{notes.push('Anexos da tarefa '+fonte.task+' indisponíveis para conferência.')}
 return saida;
}
function modeloDePlannerVazio(texto){
 const marcador=/^\s*LINHA EDITORIAL\b/im.exec(texto);
 if(!marcador)return false;
 const cabecalho=texto.slice(0,marcador.index).trim().split(/\r?\n/).filter(s=>s.trim());
 if(!cabecalho.every(s=>/^\s*(?:CLIENTE|MÊS|RESPONSÁVEL)\b/iu.test(s)))return false;
 const corpo=texto.slice(marcador.index+marcador[0].length).trim().replace(/\s+/gu,' ');
 // Corpo integral do modelo em branco identificado em dois arquivos do acervo.
 return require('node:crypto').createHash('sha256').update(corpo).digest('hex')==='067be855a23ad65972e170003e04c840020fb9e67c729c4efceced657a655043';
}
function divergenciaDoMes(titulo,texto){
 const meses='janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
 const noNome=String(titulo).match(new RegExp('(?:^|[^\\p{L}])('+meses+')(?=$|[^\\p{L}])','iu'))?.[1];
 const noCabecalho=String(texto).slice(0,3500).match(new RegExp('(?:^|\\n)[ \\t]*mês[ \\t]*:?[ \\t]*('+meses+')\\b','iu'))?.[1];
 if(noNome&&noCabecalho&&normalize(noNome)!==normalize(noCabecalho))return 'Mês a conferir. O nome do arquivo indica '+noNome+' e o cabeçalho indica '+noCabecalho+'.';
}
const pedidoMensal=(brief,tipo)=>tipo==='mensal'||/planejamento|calendário editorial|planejar o mês/iu.test(brief);
function motivoDocumentoMensal(titulo,texto){
 return divergenciaDoMes(titulo,texto)||(modeloDePlannerVazio(texto)&&'Modelo de planejamento em branco, sem pautas preenchidas.');
}
function aberturasDasPautas(texto){
 const linhas=texto.split(/\r?\n/u).map(t=>t.trim()).filter(Boolean);
 const aberturas=new Set();
 let emPauta=false;
 for(const linha of linhas){
  if(/^(?:post|feed|stories|reels?|carrossel)\s*(?:n[º°.]?\s*)?\d{1,2}\b/iu.test(linha)){emPauta=true;continue}
  if(!emPauta)continue;
  if(/^(?:legenda|referência arte|link)\s*:/iu.test(linha)){emPauta=false;continue}
  if(/\b(?:mudar|trocar|substituir|ajustar)\s+(?:[ao]\s+)?(?:imagem|foto|arte)\b|\.(?:png|jpe?g|webp)\s*(?:-|$)|https?:\/\//iu.test(linha))continue;
  if(/^#\s*1\s+(?!referência|https?:|foto\s*:|imagem\s*:).{3,165}$/iu.test(linha)){
   aberturas.add(linha);emPauta=false;
  }
 }
 return [...aberturas];
}
function camposVaziosDoPlanejamento(texto){
 const linhas=texto.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
 const rotulos=['LINHA EDITORIAL','PERSONAS'];
 const inicioDeSecao=/^(?:LINHA EDITORIAL|PERSONAS|#?HASHTAGS(?: TRENDS)?|OBSERVAÇÕES DO CLIENTE|INSTRUÇÕES PLANEJAMENTO)(?:\s*\([^\n]*\))?\s*:?$/iu;
 return rotulos.filter(rotulo=>{
  const candidatas=linhas.flatMap((s,i)=>s.toUpperCase().startsWith(rotulo)&&/^(?:\s|:|$)/u.test(s.slice(rotulo.length))?[i]:[]);
  return candidatas.length>0&&candidatas.every(i=>{
   const cabecalho=linhas[i].replace(/\s*\(Lembrando que [^\n]*\)\s*:?$|:$/iu,'').trim();
   return cabecalho.toUpperCase()===rotulo&&inicioDeSecao.test(linhas[i+1]||'');
  });
 });
}
function publicoDoDocumentoCitado(p,brief,doc,texto){
 if(!normalize(brief).includes(normalize(doc.title))||!/(?:público|prioridades|segmentos)/iu.test(brief))return;
 if(!divergenciaDoMes(doc.title,texto)||modeloDePlannerVazio(texto))return;
 if(require('./escopo.cjs').excluded(p,{...doc,excerpt:texto}))return;
 const linhas=texto.split(/\r?\n/u).map(s=>s.trim());
 const grupos=linhas.filter(s=>/^\d{1,3}(?:[,.]\d+)?\s*%\s*[|–—]\s*\p{L}[^.!?]{1,100}$/u.test(s));
 if(!grupos.length)return;
 const fim=linhas.findIndex(s=>/^(?:personas|observações do cliente)\s*:?$/iu.test(s));
 const titulos=[];
 if(fim>linhas.indexOf(grupos.at(-1))&&/\bprioridades\b/iu.test(brief)){
  for(const linha of linhas.slice(linhas.indexOf(grupos[0]),fim)){
   if(grupos.includes(linha))titulos.push(linha);
   else if(/^\p{Lu}[\p{L} &-]{4,75}:$/u.test(linha)&&!/^(?:conteúdo|referência|legenda|copy|imagem|roteiro|link|data|horário):$/iu.test(linha))titulos.push(linha);
  }
 }
 const comTemas=titulos.length>grupos.length;
 const limite=divergenciaDoMes(doc.title,texto)+' Distribuição editorial registrada nesse documento. A aplicação ao mês solicitado precisa de validação.'+
  (comTemas?' Os títulos por público são sugestões históricas. Confirme prioridades atuais e a existência de casos, depoimentos e imagens antes de usá-los.':'');
 return {...doc,kind:'Público no documento citado',excerpt:(comTemas?titulos:[...new Set(grupos)]).join('\n'),limite};
}
function conferirAcervoMensal(packet,excluidosAoVivo=[],perfil,brief=''){
 const retidos=new Set(excluidosAoVivo.map(d=>d.id).filter(Boolean));
 const excluidos=[...(packet.excluidos||[])];
 const sources=(packet.sources||[]).flatMap(d=>{
  if(retidos.has(d.id))return [];
  const razao=!d.task&&motivoDocumentoMensal(d.title,d.excerpt||'');
  if(!razao)return [d];
  const publico=perfil&&publicoDoDocumentoCitado(perfil,brief,d,d.excerpt||'');
  if(publico)return [publico];
  excluidos.push({id:d.id,titulo:d.title,rev:d.rev,razao});
  return [];
 });
 return {...packet,sources,excluidos};
}
function leituraDropbox(consultar,esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const listagens=new Map();
 return async(nome,args)=>{
  const chave=nome==='list_folder'?JSON.stringify(args):null;
  if(chave&&listagens.has(chave))return listagens.get(chave);
  for(const atraso of [0,5000,20000]){
   if(atraso)await esperar(atraso);
   try{
    const resultado=await consultar(nome,args);
    if(chave)listagens.set(chave,resultado);
    return resultado;
   }catch(e){
    if(atraso===20000||!/RATE_LIMIT_EXCEEDED/.test(e.message))throw e;
   }
  }
 };
}
async function dropbox(p,brief,consultar,tipo,esperar){
 const call=leituraDropbox(consultar,esperar);
 const sources=[],anexos=[],notes=[],terms=words(brief);
 let consultaParcial=false;
 const excluidos=new Map();
 const planejamento=pedidoMensal(brief,tipo);
 function conferirDocumento(id,titulo,rev,texto){
  if(!planejamento)return true;
  const razao=motivoDocumentoMensal(titulo,texto);
  if(!razao)return true;
  excluidos.set(id,{id,titulo,rev,razao});
  return false;
 }
 const contextos=termosDoAssunto(brief,true);
 const consultasDeContexto=contextos.map(t=>normalize(t)==='varejo'?[t,'lojas']:[t]);
 const campanha=require('./fases-do-pedido.cjs').campanhaNomeada(brief,p.name||catalog.find(c=>c.id===p.id)?.name);
 const pontos=require('./fases-do-pedido.cjs').percursoPedido(brief);
 const percurso=pontos.length?pontos:(brief.match(/\bentre (?:a|o) ([\p{L}-]+) e (?:a|o) ([\p{L}-]+)\b/iu)?.slice(1)||[]);
 const assunto=[...new Set([campanha,...termosDoAssunto(brief),...percurso].filter(Boolean))];
 const institucional=/\binstitucional\b/iu.test(brief);
 const {etapasPedidas,termosDaFase}=require('./fases-do-pedido.cjs');
 const fases=etapasPedidas(brief).map(termosDaFase);
 const materialInstitucional=t=>/\b(?:institucional|portfolio|apresentacao comercial|sobre a empresa|quem somos)\b/u.test(normalize(t).replaceAll('_',' '));
 const tokens=s=>' '+normalize(s).replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const pesoTematico=s=>assunto.reduce((peso,t)=>peso+(tokens(s).includes(tokens(t))?(/^[A-Z]{2,6}$/.test(t)?3:1):0),0);
 if(p.folder){
  const consultasBase=institucional?['institucional','portfólio','apresentação','briefing']:['planejamento','briefing','editorial'];
  if(planejamento)consultasBase.push('planner','cronograma');
  const consultasDeFase=fases.flatMap(grupo=>grupo.slice(0,3));
  const queries=[...new Set([...(assunto.length?assunto:terms.slice(0,2)),...consultasDeContexto.flat(),...consultasDeFase,...consultasBase])];
  const files=new Map();
  for(let inicio=0;inicio<queries.length;inicio+=3){
   const grupo=queries.slice(inicio,inicio+3);
   const respostas=await Promise.allSettled(grupo.map(query=>call('search',{query,path:p.folder,...(percurso.includes(query)?{filename_only:false}:{}),max_results:30,file_extensions:['doc','docx','md','txt','xlsx','xlsm','pdf','pptx']})));
   for(const [i,resposta] of respostas.entries()){
    const query=grupo[i];
    if(resposta.status==='rejected'){
     if(/rate.limit|link_id|credencial|unauth|tempo da consulta excedido/i.test(String(resposta.reason?.message)))throw resposta.reason;
     notes.push('Busca incompleta no Dropbox para o termo '+query+'.');continue;
    }
    const res=resposta.value;
    for(const f of res.results||[]){
     if(!belongs(p,f.path_display)||!(/\.(docx?|md|txt|pdf|xls[xm]?|pptx?)$/i.test(f.title))||/senha|credencial|contrato|curr[ií]culo|pagamento/i.test(f.title))continue;
     const documentoDeServico=consultasDeFase.includes(query)&&/\b(?:book|portf[oó]lio|cat[aá]logo|manual t[eé]cnico|memorial|escopo de servi[cç]os)\b/iu.test(f.title);
     const tituloEditorial=/planejamento|calend[aá]rio editorial/i.test(f.title)||(planejamento&&/planner/i.test(f.title));
     const score=pesoTematico(f.title)*12+(documentoDeServico?32:0)+(institucional&&materialInstitucional(f.title)?20:0)+(!institucional&&tituloEditorial?8:0)+(query==='briefing'?2:0)+terms.filter(t=>normalize(f.title).includes(t)).length*4;
     const anterior=files.get(f.id);
     const consultasDoPedido=anterior?.consultasDoPedido||new Set();
     if(assunto.includes(query)||consultasDeContexto.flat().includes(query))consultasDoPedido.add(query);
     if(!anterior||anterior.score<score)files.set(f.id,{...f,score,consultasDoPedido});
    }
   }
  }
  if(files.size<3){
   const queue=[{dir:p.folder,depth:0}];let visits=0;
   while(queue.length&&visits++<18&&files.size<16){
    const {dir,depth}=queue.shift();
    const found=await list(call,dir);
    for(const item of found){
     const e={...item,path_display:item.path_display||dir+'/'+item.name};
     if(!belongs(p,e.path_display)||/bagunca|_para_deletar|financeir|contrato|credencial|senhas|dados pessoais/i.test(e.path_display))continue;
     if(e.object_type==='folder'&&depth<4&&(depth>0||/document|criaç|planeja|marca|brief|conte[uú]do/i.test(e.name)))queue.push({dir:e.path_display,depth:depth+1});
     if(e.object_type==='file'&&/\.(docx?|md|txt|xls[xm]?|pdf|pptx?)$/i.test(e.name)&&/planeja|brief|pauta|roteiro|legenda|conte[uú]do|copy|post|manual|marca|institucional|apresenta/i.test(e.path_display))files.set(e.file_id,{id:e.file_id,title:e.name,path_display:e.path_display,rank:50,score:/planeja|brief|roteiro/i.test(e.name)?5:1});
    }
   }
  }
  const prioridade=f=>f.score+Math.max(0,(f.consultasDoPedido?.size||0)-1)*6;
  const ordenados=[...files.values()].sort((a,b)=>prioridade(b)-prioridade(a)||(b.path_display.match(/20\d\d/g)||[]).sort().at(-1)?.localeCompare((a.path_display.match(/20\d\d/g)||[]).sort().at(-1)||'')||a.rank-b.rank);
  const porPercurso=[];
  for(const etapa of percurso){
   const correspondentes=ordenados.filter(f=>f.consultasDoPedido?.has(etapa)&&!porPercurso.includes(f));
   const documentoTecnico=correspondentes.find(f=>caminhoTecnico(f.path_display));
   if(documentoTecnico||correspondentes[0])porPercurso.push(documentoTecnico||correspondentes[0]);
  }
  const porConsulta=[...porPercurso,...consultasDeContexto.flat().map(t=>ordenados.find(f=>f.consultasDoPedido?.has(t))).filter(Boolean)];
  const citados=ordenados.filter(f=>normalize(brief).includes(normalize(f.title)));
  for(const f of [...new Set([...citados,...porConsulta,...ordenados])].slice(0,8)){
   if(sources.length>=4)break;
   const {excluded,joint,projectDocument}=require('./escopo.cjs');
   if(excluded(p,f)&&!joint(p,f))continue;
   try{
    const meta=(await call('get_file_metadata',{path_or_file_id:f.id})).file;
    if(!meta?.rev||!belongs(p,meta.path_display))continue;
    let data,extracao;
    try{data=await lerRevisaoDropbox(call,f.id,meta)}catch(erro){
     if(!/\.pdf$|\.docx$/iu.test(f.title)||/rate.limit|credencial|mudou durante|tempo da consulta excedido/iu.test(erro.message))throw erro;
    }
    let txt=(data?.text||'').trim();
    if(txt.length<90||/Não foi possível extrair|Unable to extract/i.test(txt.slice(0,140))){
     if(!/\.(?:pdf|docx)$/iu.test(f.title))continue;
     extracao=await require('./ler-arte.cjs').read(p,{name:f.title,file_id:f.id},call,belongs,{textoParaSelecao:true});
     if(!extracao||extracao.rev!==meta.rev||extracao.path!==meta.path_display)throw Error('Extração local sem revisão comprovada.');
     txt=extracao.excerpt;data={url:extracao.url};
    }
    const foraDoEscopo=excluded(p,{...f,excerpt:txt});
    if(foraDoEscopo&&!joint(p,f)){excluidos.set(f.id,{id:f.id,titulo:f.title,razao:foraDoEscopo});continue}
    if(!conferirDocumento(f.id,f.title,meta.rev,txt)){
     const publico=publicoDoDocumentoCitado(p,brief,{id:f.id,title:f.title,path:meta.path_display,rev:meta.rev,url:f.url||data.url,autoria:'Autoria intelectual a confirmar'},txt);
     if(publico)sources.push(publico);
     continue;
    }
    const linhasComTitulos=linhasDoDocumento(txt,f.title,1);
    const lines=linhasComTitulos.filter(l=>l.length>15);
    const tematicas=assunto.length?lines.filter(l=>pesoTematico(l)>0).slice(0,10):[];
    const porEtapa=fases.map(grupo=>lines.flatMap((linha,i)=>{
     const termos=grupo.filter(t=>tokens(linha).includes(tokens(t)));
     if(!termos.length)return [];
     const continua=lines[i+1]&&/\b(?:para|conforme|segundo|quando|desde que|desde|da|das|do|dos)\s*$/iu.test(linha)&&!/^[-—•]/u.test(lines[i+1]);
     const trecho=continua?linha+' '+lines[i+1]:linha;
     const prioridade=Math.max(...termos.map(t=>t.split(/\s+/u).length))+Number(/^[—•›-]/u.test(trecho))+Number(trecho.length<=350);
     return [{trecho,prioridade}];
    }).sort((a,b)=>b.prioridade-a.prioridade).slice(0,3));
    const porFase=[0,1,2].flatMap(i=>porEtapa.flatMap(passagens=>passagens[i]?[passagens[i].trecho]:[]));
    const porAmbiente=passagensPorAmbiente(linhasComTitulos,consultasDeContexto);
    const aberturas=planejamento?aberturasDasPautas(txt).slice(0,32):[];
    const etapasEncontradas=percurso.filter(t=>f.consultasDoPedido?.has(t));
    const transicoes=etapasEncontradas.length&&caminhoTecnico(meta.path_display)?passagensDeTransicao(lines):[];
    const chosen=[...new Set([...transicoes,...porAmbiente,...aberturas,...porFase,...lines.slice(0,2),...tematicas,...lines.slice(2,10),...lines.filter(l=>terms.some(w=>normalize(l).includes(w))).slice(0,18),...lines.filter(l=>/pauta|post |roteiro|legenda|story|objetivo/i.test(l)).slice(0,10)])];
    if(!chosen.length)continue;
    const planilhaDePrazos=/\.xls[xm]?$/iu.test(f.title)&&/vai ao ar|data de publica[çc][ãa]o|data de veicula[çc][ãa]o/iu.test(txt)&&/\t/.test(txt);
    const trecho=planilhaDePrazos?txt.replace(/https?:\/\/[^\s]+/gu,'[link no arquivo]').slice(0,12000):chosen.join('\n').slice(0,4500);
    const doc=projectDocument(p,{id:f.id,title:f.title,path:meta.path_display,rev:meta.rev,url:f.url||data.url,kind:'documento Dropbox',atualizado:meta.modified_time||f.last_modified,autoria:'Autoria intelectual não confirmada por este metadado',excerpt:joint(p,f)?txt:trecho});
    doc.hashTextoExtraido=require('node:crypto').createHash('sha256').update(txt.normalize('NFC').replace(/\r\n?/gu,'\n')).digest('hex');
    if(transicoes.length)doc.transicaoDocumentada={etapasConsultadas:etapasEncontradas,passagem:transicoes[0]};
    if(extracao){doc.metodoDeLeitura=extracao.kind;doc.contentHash=extracao.contentHash;doc.limite=extracao.limite}
    if(doc.transicaoDocumentada)doc.limite=[doc.limite,'A consulta localizou uma descrição de processo. Preserve as condições do parágrafo. Para atribuir a ação a uma obra, pessoa ou empresa específica, confira se a fonte identifica esse caso.'].filter(Boolean).join(' ');
    if(planejamento&&normalize(brief).includes(normalize(doc.title))&&/(?:público|prioridades|personas|segmentos)/iu.test(brief)){
     const vazios=camposVaziosDoPlanejamento(txt);
     if(vazios.length)doc.limite=[doc.limite,'Seções sem preenchimento neste documento: '+vazios.join(', ')+'. Para atribuir público ou prioridade ao cliente, cite uma passagem explícita deste arquivo ou de outra fonte. Se houver apenas indícios, apresente a proposta para validação.'].filter(Boolean).join(' ');
    }
    if(excluded(p,doc))continue;
    const consultaDeVersoes=/hist[oó]rico|vers[oõ]es|revis[oõ]es|antes e depois/iu.test(brief);
    const igual=!planejamento&&!consultaDeVersoes&&sources.find(s=>s.kind===doc.kind&&s.title===doc.title&&s.excerpt===doc.excerpt&&s.id!==doc.id);
    if(igual){
     excluidos.set(doc.id,{id:doc.id,titulo:doc.title,rev:doc.rev,caminho:doc.path,razao:'O trecho selecionado para este pedido já consta de '+igual.path+'.',mesmoTrechoDe:igual.id});
     continue;
    }
    sources.push(doc);
   }catch{notes.push('Leitura incompleta: '+f.title)}
  }
 }
 try{if(p.dossier){
  const folders=(await list(call,p.dossier+'/TAREFAS')).filter(f=>/^\d+_/.test(f.name));
  const score=f=>pesoTematico(f.name)*16+terms.filter(t=>normalize(f.name).includes(t)).length*6+(/planejamento|post|reels|carrossel|briefing/.test(normalize(f.name))?2:0);
  const explicitIds=new Set(String(brief).match(/\b\d{6,9}\b/g)||[]);
  const ranked=folders.filter(f=>explicitIds.has(String(parseInt(f.name)))||!adOps(f.name.replaceAll('_',' '))||adOps(brief));
  ranked.sort((a,b)=>Number(explicitIds.has(String(parseInt(b.name))))-Number(explicitIds.has(String(parseInt(a.name))))||score(b)-score(a)||parseInt(b.name)-parseInt(a.name));
  const {snapshot,assess}=require('./cobertura.cjs'),matrix=snapshot(p.id,undefined,folders.map(f=>parseInt(f.name)));
  const reviewed=ranked.filter(f=>{const r=assess(parseInt(f.name),matrix);return r.completaNoEscopo&&r.situacao==='CONCLUIDA'}).slice(0,5);
  const porContexto=termosDoAssunto(brief,true).map(contexto=>{
   const literal=ranked.find(f=>tokens(f.name).includes(tokens(contexto)));
   if(literal)return literal;
   const qualificador=contexto.match(/^(?:espaços?|ambientes?|setor(?:es)?|áreas?)\s+([\p{L}-]+)$/iu)?.[1];
   return qualificador&&ranked.find(f=>tokens(f.name).includes(tokens(qualificador)));
  }).filter(Boolean);
  for(const folder of new Set([...ranked.filter(f=>explicitIds.has(String(parseInt(f.name)))),...porContexto,...ranked.slice(0,4),...reviewed])){
   const files=await list(call,folder.path);
   const fonte=await lerDossie(p,folder,files,call,notes);
   if(!fonte)continue;
   sources.push(fonte);
   if(explicitIds.has(String(fonte.task))&&files.some(f=>f.name==='ANEXOS'&&f.object_type==='folder')){
    anexos.push(...await lerBriefingsAnexos(p,folder,fonte,call,notes));
   }
  }
 }}catch(e){
  if(!/RATE_LIMIT_EXCEEDED/.test(e.message)||!sources.length)throw e;
  consultaParcial=true;
  notes.push('A consulta ao dossiê foi interrompida pelo limite temporário do Dropbox. Os documentos já lidos foram preservados.');
 }
 if(p.folder&&!sources.some(s=>s.excerpt?.length>=70)){
  try{const more=await require('./busca-ampliada.cjs').search(p,call,belongs,conferirDocumento);sources.push(...more.sources.filter(s=>!excluidos.has(s.id)));notes.push(...more.notes)}catch{notes.push('A busca ampliada na pasta precisa de nova tentativa.')}
 }
 if(p.dossier&&!consultaParcial){
  try{await require('./historicos.cjs').attach(p,sources,call,brief)}
  catch(e){
   if(!/RATE_LIMIT_EXCEEDED/.test(e.message)||!sources.length)throw e;
   consultaParcial=true;
   notes.push('Históricos das tarefas com conferência incompleta por limite temporário do Dropbox.');
  }
 }
 if(consultaParcial)for(const s of sources.filter(d=>d.task)){
  s.cobertura=require('./cobertura.cjs').reconciliar(s.cobertura||{},{situacao:'Conferência pendente após limite temporário do Dropbox.'});
 }
 sources.push(...anexos);
 const result=require('./escopo.cjs').scoped(p,{sources,notes,excluidos:[...excluidos.values()]},brief);
 return {...result,state:result.sources.length
  ? (consultaParcial?'Consulta ao vivo parcial · ':'Consulta ao vivo · ')+result.sources.length+' referências localizadas'
  : 'Consulta ao vivo sem referências recuperadas'};
}
async function ekyte(p,month,call,brief=''){
 if(!p.workspace)return {state:'Workspace sem correspondência comprovada'};
 const res=await call('list_projects',{workspaceId:String(p.workspace)});
 const normalizarNome=s=>' '+normalize(s).replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const pedido=normalizarNome(brief);
 const citado=o=>{
  const nome=normalizarNome(o.name).trim();
  return nome.length>=8&&nome.includes(' ')&&pedido.includes(' '+nome+' ');
 };
 const projects=(res.items||[]).filter(o=>o.workspaceId===p.workspace&&(/planeja|editorial|conte[uú]do/i.test(o.name)||citado(o)));
 const target=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(month+'-15T12:00:00Z'));
 const selected=projects.sort((a,b)=>Number(citado(b))-Number(citado(a))||Number(normalize(b.name).includes(target))-Number(normalize(a.name).includes(target))||String(b.startDate).localeCompare(String(a.startDate))).slice(0,4);
 const tasks=[];for(const project of selected){const r=await call('list_tasks',{ctcTaskProjectId:String(project.id),workspaceId:String(p.workspace),limit:200});for(const t of r.items||[])if(t.workspaceId===p.workspace&&t.ctcTaskProjectId===project.id)tasks.push({id:t.id,title:t.title,date:t.currentDueDate,...(t.placementStartDate&&{veiculacaoPrevistaNoCadastro:t.placementStartDate}),project:project.id,type:t.ctcTaskTypeId,situation:t.situation})}
 return {state:'Consulta MCP parcial de projetos ativos e tarefas',projects:selected.map(({id,name})=>({id,name})),tasks};
}
async function reportei(p,month,call){
 if(!p.report)return {state:'Conta sem vínculo confirmado'};
 const reports=[];
 for(let page=1;;page++){const r=await call('list_reports',{projectId:p.report,page,perPage:50});reports.push(...r.data);if(r.data.length<50||page>=Number(r.meta?.last_page))break;if(page===100)throw Error('Paginação incompleta')}
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const limit=[today,month+'-01'].sort()[0];
 const found=reports.filter(r=>r.client_id===p.report&&String(r.end_date).slice(0,10)<limit).sort((a,b)=>b.end_date.localeCompare(a.end_date)||b.id-a.id)[0];if(!found)return {state:'Sem relatório com período encerrado antes do mês e da consulta'};
 const d=await call('get_report_data',{reportId:found.id});
 if(d.report?.id!==found.id||d.report?.client_id&&d.report.client_id!==p.report)throw Error('Identidade inconsistente no Reportei');
 return {state:'Consultado',id:found.id,start:found.start_date,end:found.end_date,url:'https://app.reportei.com/client/'+p.report+'/report/'+found.id,sources:(d.sources||[]).map(s=>{
  const widgets=s.widgets||[],posts=[];
  for(const w of widgets.filter(w=>Array.isArray(w.rows)&&/post|publica|mídia/i.test(w.label||''))){
   for(const row of w.rows.slice(0,12)){
    const cells=Array.isArray(row)?Object.fromEntries(row.map((v,i)=>[(Array.isArray(w.columns)?w.columns[i]:w.columns?.[i])||String(i),v])):row;
    const rec={};for(const [key,val] of Object.entries(cells||{})){
     if(!/media|page_posts|caption|text|descrip|link|url|reach|interact|comment|share|likes|type|format|date/i.test(key)||val==null)continue;
     if(typeof val==='object'){if(val.text)rec[key]=String(val.text).slice(0,300);if(val.url)rec.url=String(val.url)}
     else rec[key]=typeof val==='string'?val.slice(0,350):val;
    }
    if(Object.keys(rec).length)posts.push(rec);
   }
  }
  const numero=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/u.test(v)&&Number.isFinite(Number(v))?Number(v):undefined;
  const metrics=widgets.filter(w=>w.label&&numero(w.value)!==undefined).slice(0,24).map(w=>[w.label,numero(w.value)]);
  if(s.platform==='Google Analytics 4'){
   for(const w of widgets){
    const colunas=Object.keys(w.columns||{});
    if(w.columns?.firstUserPrimaryChannelGroup?.isDimension!==true||w.columns?.totalUsers?.isDimension!==false)continue;
    for(const row of (w.rows||[]).slice(0,12)){
     const celula=k=>Array.isArray(row)?row[colunas.indexOf(k)]:row?.[k];
     const grupo=celula('firstUserPrimaryChannelGroup'),usuarios=numero(celula('totalUsers'));
     if(typeof grupo==='string'&&grupo.trim()&&Number.isSafeInteger(usuarios)&&usuarios>=0)metrics.push(['Usuários por primeiro canal de aquisição · '+grupo,usuarios]);
    }
   }
  }
  return {platform:s.platform,account:s.account_name,metrics,posts:posts.slice(0,12),limite:'Amostra de até 12 registros de publicação. Confira a cobertura antes de comparar.'};
 })};
}
async function conferirTarefasCitadas(perfil,pedido,pacote,connect){
 if(pacote.client!==perfil.id||!perfil.workspace)return;
 const ids=new Set(pedido.match(/\b\d{6,9}\b/g)||[]),consulta=pacote.ekyte||{};
 if(!ids.size)return;
 const presentes=new Map((consulta.tasks||[]).map(t=>[String(t.id),t]));
 const docs=pacote.dropbox?.sources||[];
 const grupos=new Map();
 for(const id of ids){
  if(presentes.has(id)&&/consulta MCP parcial/i.test(consulta.state||'')&&!/acervo|anterior|incompleta/i.test(consulta.state))continue;
  const fontes=docs.filter(d=>String(d.task)===id&&(!d.workspace||String(d.workspace)===String(perfil.workspace)));
  const projetos=[...new Set(fontes.map(d=>String(d.project||'')).filter(x=>/^\d+$/.test(x)))];
  if(projetos.length!==1)continue;
  if(!grupos.has(projetos[0]))grupos.set(projetos[0],[]);
  grupos.get(projetos[0]).push(id);
 }
 if(!grupos.size)return;
 const verificacoes=[];
 for(const [projeto,alvos] of grupos){
  let encontrados=[];
  try{
   const dados=await connect('ekyte',call=>call('list_tasks',{workspaceId:String(perfil.workspace),ctcTaskProjectId:projeto,limit:200}));
   encontrados=(dados.items||[]).filter(t=>String(t.workspaceId)===String(perfil.workspace)&&String(t.ctcTaskProjectId)===projeto&&alvos.includes(String(t.id)));
   for(const t of encontrados)presentes.set(String(t.id),{id:t.id,title:t.title,date:t.currentDueDate,...(t.placementStartDate&&{veiculacaoPrevistaNoCadastro:t.placementStartDate}),project:t.ctcTaskProjectId,type:t.ctcTaskTypeId,situation:t.situation,origem:'Consulta do projeto indicado no acervo'});
  }catch{
   verificacoes.push(...alvos.map(id=>({id,projeto,estado:'Consulta do projeto indisponível'})));continue;
  }
  for(const id of alvos){
   const t=encontrados.find(t=>String(t.id)===id);
   verificacoes.push(t?{id,projeto,estado:'Situação conferida no projeto',situacao:t.situation}:{id,projeto,estado:'Tarefa não localizada na consulta parcial do projeto'});
  }
 }
 const confirmadas=verificacoes.filter(v=>v.situacao!=null).length;
 pacote.ekyte={...consulta,tasks:[...presentes.values()],verificacoesDeTarefa:verificacoes,state:[consulta.state,confirmadas+' de '+verificacoes.length+' tarefas citadas conferidas pelo projeto do acervo'].filter(Boolean).join(' · ')};
}
async function collect(p,month,brief,connect=readConnector,tipo){
 if(!catalog.some(c=>c.id===p.id))throw Error('Cliente fora do catálogo');
 const work=[['dropbox',dropbox,brief],['ekyte',ekyte,month],['reportei',reportei,month]];
 const results=await Promise.allSettled(work.map(([app,fn,arg])=>connect(app,async call=>{
  const ler=()=>fn(p,arg,call,app==='dropbox'?tipo:brief);
  if(app!=='dropbox'||tipo!=='mensal')return ler();
  const arquivo=require('../../cronogramas-coletados.cjs');
  const {documentos,planos}=await arquivo.consultarComDocumentos(p,call,ler);
  return {...documentos,cronogramasAnteriores:arquivo.historicoMensal(planos,month)};
 })));
 const result={client:p.id,month,brief,at:new Date().toISOString()};
 results.forEach((r,i)=>result[work[i][0]]=r.status==='fulfilled'?r.value:{state:'Consulta incompleta',error:String(r.reason?.message||r.reason).slice(0,240)});
 {
  const fs=require('node:fs'),path=require('node:path');
  const file=path.join(__dirname,'rodada-dezembro',p.id+'-dropbox.json');
  if(fs.existsSync(file)){
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   if(saved.client===p.id&&saved.at){
    const current=require('./escopo.cjs').scoped(p,result.dropbox||{},brief);
    const origem=pedidoMensal(brief,tipo)?conferirAcervoMensal(saved,current.excluidos,p,brief):saved;
    const checked=require('./escopo.cjs').scoped(p,origem,brief);
    const live=current.sources.filter(d=>d.rev&&d.excerpt?.length>=70);
    const verified=checked.sources.filter(d=>d.rev&&d.excerpt?.length>=70&&!live.some(x=>x.id===d.id||x.path===d.path));
    const citadas=require('./tarefas-citadas.cjs').tarefasCitadas(brief);
    const named=d=>d.task?citadas.has(String(d.task)):normalize(brief).includes(normalize(d.title.replace(/\.[^.]+$/,'')));
    const wanted=live.length?verified.filter(named):verified;
    if(wanted.length){
     const terms=words(brief),score=d=>terms.filter(w=>normalize(d.title+' '+d.excerpt).includes(w)).length;
     const arquivadas=complementarArquivo(p.id,wanted,require('./formularios-verificados.json'));
     result.dropbox={...current,sources:[...live,...arquivadas.sort((a,b)=>score(b)-score(a)).map(d=>({...d,origem:'acervo verificado',coletadoEm:saved.at}))],state:(live.length?'Consulta ao vivo complementada pelo acervo de ':'Acervo de ')+saved.at,modo:live.length?'misto':'coleta anterior',notes:[...(current.notes||[]),'Alterações posteriores às revisões arquivadas precisam de conferência.']};
    }
   }
  }
 }
 // Load transcripts after the other connectors finish starting their sessions.
 for(let attempt=0;attempt<2;attempt++){
  try{result.read_ai=await connect('read_ai',call=>require('./reunioes.cjs').meetings(p,brief,call));break}
  catch(error){
   result.read_ai={state:'Consulta incompleta',error:String(error.message).slice(0,240),excerpts:[]};
   if(!/timeout|timed out|startup|internal error|tempo da consulta|conector encerrado/i.test(error.message))break;
  }
 }
 await conferirTarefasCitadas(p,brief,result,connect);
 return result;
}
async function fontesDoAmbiente(profile,month,brief,archiveOnly=false,tipo){
 if(!archiveOnly&&require('node:fs').existsSync('/data/conectores/auth.json'))return collect(profile,month,brief,readConnector,tipo);
 const packet={client:profile.id,name:profile.name,month,brief,at:new Date().toISOString()};
 for(const key of ['dropbox','ekyte','reportei']){
  const src=require('./rodada-dezembro/'+profile.id+'-'+key+'.json');
  if(src.client!==profile.id)throw Error('Acervo fora do cliente');
  const status='Acervo consultado em '+src.at+' · atualização ao vivo pendente';
  packet[key]=key==='reportei'&&src.end&&src.end.slice(0,7)>=month?{state:'Sem relatório arquivado encerrado antes deste mês'}:{...src,state:[status,src.state].filter(Boolean).join(' · ')};
 }
 packet.dropbox={...packet.dropbox,sources:complementarArquivo(profile.id,packet.dropbox.sources||[],require('./formularios-verificados.json'))};
 if(pedidoMensal(brief,tipo))packet.dropbox=conferirAcervoMensal(packet.dropbox,[],profile,brief);
 const store=require('./store.cjs'),db=store.open();
 try{
  const candidates=[...store.list(db,'versions',profile.id),...store.list(db,'pieces',profile.id)]
   .map(v=>v.packet).filter(p=>p?.client===profile.id&&p.read_ai?.excerpts?.length)
   .sort((a,b)=>b.at.localeCompare(a.at));
  const prior=candidates[0];
  packet.read_ai=prior?{...prior.read_ai,state:'Trechos da consulta arquivada em '+prior.at+' · nova busca no Read.ai pendente'}:{state:'Sem trechos arquivados neste piloto · nova consulta ao Read.ai pendente',excerpts:[]};
 }finally{db.close()}
 return packet;
}
async function cloudSources(profile,month,brief,archiveOnly=false,tipo){
 const packet=await fontesDoAmbiente(profile,month,brief,archiveOnly,tipo);
 if(tipo!=='mensal')return packet;
 const anteriores=packet.dropbox.cronogramasAnteriores||[];
 for(const plano of require('./historico.cjs').planosVinculados(profile.id)){
  const c=plano.calendarioArquivado;
  if(!c||c.periodo>=month||anteriores.some(p=>p.path===plano.source&&p.revisao===plano.revision))continue;
  anteriores.push({...c,id:plano.id,path:plano.source,revisao:plano.revision,documento:plano.title,origem:plano.origin,...(plano.estadoFonte&&{estadoFonte:plano.estadoFonte})});
 }
 packet.dropbox.cronogramasAnteriores=anteriores;
 return packet;
}
module.exports={collect:cloudSources,dropbox,ekyte,reportei,belongs,words,adOps,termosDoAssunto,contextoDoModelo,modeloDoPedido,fontesDaApresentacaoDoProduto,lerDossie,conferirTarefasCitadas};
module.exports.consultarDropboxDaRefacao=(perfil,pedido)=>readConnector('dropbox',call=>dropbox(perfil,pedido,call,'copy'));
module.exports.divergenciaDoMes=divergenciaDoMes;
module.exports.modeloDePlannerVazio=modeloDePlannerVazio;
module.exports.camposVaziosDoPlanejamento=camposVaziosDoPlanejamento;
module.exports.conferirAcervoMensal=conferirAcervoMensal;
module.exports.leituraDropbox=leituraDropbox;
module.exports.aberturasDasPautas=aberturasDasPautas;
module.exports.linhasDoDocumento=linhasDoDocumento;
module.exports.passagensPorAmbiente=passagensPorAmbiente;
module.exports.buscarHistoricoDasPautas=buscarHistoricoDasPautas;
module.exports.conferirHistoricoDasPautas=conferirHistoricoDasPautas;
