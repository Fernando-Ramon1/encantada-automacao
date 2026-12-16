import {exemploComUso} from "./aprendizados-redacao.mjs";
import {versaoParaConferir,conferencias,registrarConferencia} from './conferencia-humana.mjs';
import {arquivoArte,versaoDeArte,confirmarArte,retomarArte} from './troca-de-foto.mjs';
import fs from "node:fs";
import path from "node:path";
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import calendario from './carteira-teste/calendario-entrega.cjs';
import parecer from './carteira-teste/parecer-da-versao.cjs';
import afirmacoes from './carteira-teste/work/multicliente/afirmacoes.cjs';
import reservas from './carteira-teste/reserva-editorial.cjs';
import historico from './carteira-teste/work/multicliente/historico.cjs';
import edicao from './carteira-teste/historico-equipe.cjs';
import catalogoPlanos from './carteira-teste/catalogo-planos.cjs';
import prazos from './carteira-teste/work/multicliente/prazos.cjs';
import carteira from './carteira-teste/work/multicliente/store.cjs';
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
const pastaPedidos="/data/pedidos-area-de-trabalho",worker=fileURLToPath(new URL("./carteira-teste/pedido-trabalho.cjs",import.meta.url));
export const clientesDaEquipe=JSON.parse(fs.readFileSync(new URL("./carteira-teste/casos.json",import.meta.url))).map(x=>({id:x.id,nome:x.cliente}));
const exemplosBia=new Set(["c5051545-04be-4c41-933b-221fb6ab5a2d","3a065a8b-e5ca-46ed-b03b-321336a01cb4"]);
const valido=id=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
function ler(dir,n){try{return JSON.parse(fs.readFileSync(path.join(dir,n)))}catch{return null}}
export function dadosConferidosDaLegenda(dir,resultado){
 if(!resultado?.versao||typeof resultado.texto!=='string')return [];
 const conferencia=ler(dir,'conferencia-final-legenda.json');
 if(conferencia?.versao!==resultado.versao||!Array.isArray(conferencia.dados))return [];
 const compacto=s=>s.replace(/\s+/gu,' ').trim();
 const texto=compacto(resultado.texto);
 const comprovados=conferencia.dados.filter(({frase,suporte,inversao})=>
  !inversao&&suporte?.formulario&&suporte.caminho&&suporte.texto&&typeof frase==='string'&&frase.trim()&&texto.includes(compacto(frase)));
 const linha=(passagem,registro)=>({passagem,fonte:registro.id,formulario:registro.formulario,campo:registro.caminho,trecho:registro.texto});
 const linhas=comprovados.map(d=>linha(d.frase,d.suporte));
 for(const frase of afirmacoes.units(resultado.texto)){
  if(!/^(?:fonte|elaboração)\s*:/iu.test(frase)||linhas.some(l=>l.passagem===frase))continue;
  const registro=parecer.registroDoCredito(frase,comprovados);
  if(registro?.formulario&&registro.caminho)linhas.push(linha(frase,registro));
 }
 return linhas;
}
export function recuperarCalendario(dir,meta,resultado){
 if(meta.tipo!=='mensal'||!resultado?.versao||resultado.calendario&&resultado.formatoDaFicha>=3)return;
 const arquivo=path.join(dir,'carteira.sqlite');
 if(!fs.existsSync(arquivo))return;
 let db;
 try{
  db=new DatabaseSync(arquivo,{readOnly:true});
  const row=db.prepare('SELECT body FROM versions WHERE client=? AND id=?').get(meta.cliente,resultado.versao);
  const versao=row&&JSON.parse(row.body);
  if(versao?.plan?.pecas?.length){
   const atual=calendario.calendarioEntrega(versao.plan,versao.packet);
   if(!resultado.calendario)resultado.calendario=atual;
   else{
    // Preserve the saved calendar used to sign human reviews. Only supplement evidence for matching historical pieces.
    const complementos=[];
    for(const antiga of resultado.calendario.fichas||[]){
     const ficha=atual.fichas.find(f=>f.numero===antiga.numero&&f.titulo===antiga.titulo);
     if(!ficha)continue;
     const provas=(ficha.provas||[]).filter(p=>['cronograma','origem do tema'].includes(p.campo)&&!antiga.provas?.some(a=>a.campo===p.campo&&a.fonte===p.fonte&&a.trecho===p.trecho));
     const material=ficha.detalhes.find(c=>c.rotulo==='Material a confirmar');
     if(provas.length||ficha.pendenciasDocumentais?.length&&!antiga.pendenciasDocumentais?.length||material&&!antiga.detalhes?.some(c=>c.rotulo===material.rotulo))
      complementos.push({numero:ficha.numero,titulo:ficha.titulo,pendenciasDocumentais:ficha.pendenciasDocumentais,material,provas});
    }
    if(complementos.length)resultado.complementosDoCalendario=complementos;
   }
  }
 }catch(erro){console.warn('Calendário histórico indisponível para o pedido',meta.id,erro.code||erro.name)}
 finally{db?.close()}
}
export function comparacaoDeCopy(antes,pasta=pastaPedidos){
 const origem=valido(antes)&&ler(path.join(pasta,antes),'pedido.json');
 if(origem?.ator!=='Operador · perfil de ensaio'||origem.tipo!=='copy')return null;
 const novas=fs.readdirSync(pasta).filter(valido).map(id=>ler(path.join(pasta,id),'pedido.json'))
  .filter(p=>p?.ator===origem.ator&&p.cliente===origem.cliente&&p.tipo===origem.tipo&&p.pedido===origem.pedido&&p.em>origem.em&&!p.revisa&&!p.respondeA&&p.reserva===origem.reserva)
  .sort((a,b)=>b.em.localeCompare(a.em));
 const resumir=p=>{
  const r=ler(path.join(pasta,p.id),'resultado.json');
  const temTexto=r?.versao&&!r.tipoPendencia&&r.estado!=='Aguardando informação';
  let parecerFinal=null,perguntas=null;
  const arquivo=path.join(pasta,p.id,'etapas.jsonl');
  if(temTexto&&typeof r.texto==='string'&&fs.existsSync(arquivo)){
   const hash=createHash('sha256').update(r.texto).digest('hex');
   const prefixo='Versão '+r.versao+' · ';
   const etapas=[];
   for(const linha of fs.readFileSync(arquivo,'utf8').trimEnd().split('\n')){
    let etapa;
    try{etapa=JSON.parse(linha)}catch{continue}
    if(etapa)etapas.push(etapa);
   }
   const proposta=etapas.findIndex(e=>e.campos?.abertura&&e.campos?.corpo);
   if(proposta>=0){
    const evento=etapas.slice(0,proposta).find(e=>e.acao==='Consultou as duas perguntas do formulário antes da primeira proposta');
    const itens=[evento?.campos?.considerados,evento?.campos?.destinatarios];
    const tarefas=p.pedido.match(/\b\d{6,9}\b/gu)||[];
    if(itens.every(i=>i?.texto&&i.formulario&&i.campo&&tarefas.includes(String(i.tarefa)))&&itens[0].tarefa===itens[1].tarefa&&itens[0].formulario===itens[1].formulario&&itens[0].campo!==itens[1].campo)perguntas=itens;
   }
   for(const etapa of etapas.reverse()){
    if(etapa.responsavel!=='Gerência de Marketing'||!etapa.acao?.startsWith(prefixo))continue;
    const revisao=etapa.revisaoLegenda;
    if(revisao?.versao===r.versao&&revisao.textoSha256===hash&&(!r.execucao?.versaoFluxo||revisao.deploy===r.execucao.versaoFluxo))parecerFinal=etapa.acao.slice(prefixo.length);
    break;
   }
  }
  return {id:p.id,em:p.em,estado:r?.estado||'Em andamento',texto:temTexto?r.texto:null,versao:r?.versao||null,parecerFinal,perguntas};
 };
 if(!novas.length)return null;
 const ultima=resumir(novas[0]);
 if(ultima.texto)return {antes:resumir(origem),depois:ultima};
 const entregue=novas.slice(1).map(resumir).find(r=>r.texto);
 return {antes:resumir(origem),depois:entregue||ultima,recente:entregue?ultima:undefined};
}
export function htmlComparacaoDeCopy(comparacao){
 if(!comparacao)return '';
 const escapar=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const ocorrencias=/\brecebeu\s+(?:(?:realmente|efetivamente)\s+)?(?:o\s+projeto|os\s+projetos)\b/giu;
 const legendaComDestaque=s=>escapar(s).replace(ocorrencias,trecho=>'<mark>'+trecho+'</mark>');
 const conferencia=v=>{
  const grupos=parecer.expressoesRepetidas({corpo:v.texto});
  const frases=afirmacoes.units(v.texto);
  const objetos=new Set(frases.filter(f=>f.endsWith('?')).flatMap(f=>parecer.objetosRepetidosNaAbertura(f,v.texto)));
  let referencia='';
  if(v.perguntas){
   const orientacao=v.perguntas.map(p=>p.texto).join(' ');
   const divergencias=afirmacoes.units(v.texto).filter(f=>parecer.misturaGruposDaEscolha(f,orientacao));
   referencia='<h4>Indicação e escolha final</h4><p>Perguntas consultadas antes da redação</p><ul>'+
    v.perguntas.map(p=>'<li>'+escapar(p.texto)+' · tarefa '+escapar(p.tarefa)+' · formulário '+escapar(p.formulario)+' · campo '+escapar(p.campo)+'</li>').join('')+'</ul>'+
    frases.filter(parecer.indicacaoAmbigua).map(f=>'<p>A comparação deixa em aberto se este nome foi inicialmente considerado.</p><blockquote>'+escapar(f)+'</blockquote>').join('')+
    divergencias.map(f=>'<p>O trecho chama a lista inicial de selecionados ou escolhidos.</p><blockquote>'+escapar(f)+'</blockquote>').join('');
  }
  return '<details><summary>Conferência da legenda</summary><p>Contagem de expressões antes das exceções do briefing.</p>'+
   (grupos.length?'<ul>'+grupos.map(g=>'<li>'+escapar(g.trecho)+' · '+g.vezes+' ocorrências</li>').join('')+'</ul>':'<p>Nenhuma sequência literal monitorada atingiu três ocorrências.</p>')+
   [...objetos].map(o=>'<p>A pergunta, a comparação e a consulta ao registro retomam o mesmo objeto: '+escapar(o)+'.</p>').join('')+
   referencia+(v.parecerFinal?'<strong>Parecer da Gerência sobre esta versão</strong><p>'+escapar(v.parecerFinal)+'</p>':'<p>Sem parecer vinculado ao texto integral por verificação de versão e conteúdo.</p>')+'</details>';
 };
 const painel=(titulo,v)=>'<article><h3>'+titulo+'</h3><p>'+escapar(v.estado)+'</p>'+
   (v.texto?'<p>Usos de “recebeu o projeto”, contando o plural e as formas com “realmente” ou “efetivamente”: <strong>'+(v.texto.match(ocorrencias)||[]).length+'</strong></p><div style="white-space:pre-wrap">'+legendaComDestaque(v.texto)+'</div>':'<p>A legenda ainda não está disponível.</p>')+
   (v.texto?conferencia(v):'')+'<p><a href="/trabalho?demanda='+encodeURIComponent(v.id)+'">Ver etapas e parecer</a></p></article>';
 return '<section><h2>Legenda da MPSync com o mesmo briefing</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:2rem">'+
   painel('Versão com a repetição',comparacao.antes)+painel(comparacao.depois.texto?'Última legenda entregue':'Novo pedido',comparacao.depois)+'</div>'+
   (comparacao.recente?'<p><a href="/trabalho?demanda='+encodeURIComponent(comparacao.recente.id)+'">Acompanhar o pedido mais recente</a> · '+escapar(comparacao.recente.estado)+'</p>':'')+'</section>';
}
const filhosAtivos=new Map();
function iniciar(dir){
 if(ler(dir,"resultado.json"))return;
 if(filhosAtivos.has(dir))return;
 const pid=ler(dir,"pid.json");
 try{const args=fs.readFileSync("/proc/"+Number(pid)+"/cmdline","utf8").split("\0");if(args.includes(worker)&&args.includes(dir))return}catch{}
 const fd=fs.openSync(path.join(dir,"execucao.log"),"a");
 try{const child=spawn(process.execPath,[worker,dir],{detached:true,windowsHide:true,stdio:["ignore",fd,fd]});filhosAtivos.set(dir,child);child.once('close',()=>filhosAtivos.delete(dir));fs.writeFileSync(path.join(dir,"pid.json"),JSON.stringify(child.pid));child.unref()}finally{fs.closeSync(fd)}
}
export function retomarInterrupcao(dir,em){
 const quando=typeof em==='string'?new Date(em):null;
 if(!quando||!Number.isFinite(quando.getTime())||quando.toISOString()!==em)return false;
 const anterior=path.join(dir,'interrupcao-'+quando.getTime()+'.json');
 const atual=ler(dir,'resultado.json');
 if(!atual)return !!ler(dir,path.basename(anterior));
 if(atual.estado!=='Interrompido'||atual.fim!==em)return false;
 fs.renameSync(path.join(dir,'resultado.json'),anterior);
 const etapa={em:new Date().toISOString(),responsavel:'Executor',acao:'Retomando o pedido com os registros das etapas já concluídas.'};
 fs.appendFileSync(path.join(dir,'etapas.jsonl'),JSON.stringify(etapa)+'\n');
 return true;
}
export function resumirPedidosDeVideo(demandas){
 const lista=[];
 for(const d of demandas){
  const pedidos=d.historico.filter(e=>e.acao==='Criou a demanda'||e.acao==='Solicitou ajuste');
  for(const [i,p] of pedidos.entries()){
   if(!['Aline','Bia'].includes(p.autor))continue;
   const video=d.videos?.findLast(v=>v.rodada===i+1);
   const estado=i===pedidos.length-1?d.estado:'Versão anterior';
   lista.push({id:d.id,nome:clientesDaEquipe.find(c=>c.id===d.cliente)?.nome||d.cliente,tipo:'vídeo',em:p.em,ator:p.autor,pedido:i===0?d.pedido:p.motivo,estado,
    entrega:video?'MP4 · V'+video.versao+' · '+video.segundos+' s':null,rodada:i+1});
  }
 }
 return lista;
}
export async function pedidosTrabalho(req,res,ator,pasta=pastaPedidos,videosDaEquipe=()=>[]){
 const send=(st,x)=>{res.writeHead(st,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(x))};
 fs.mkdirSync(pasta,{recursive:true});
 const extrair=(id,supervisionar=false,detalhes=false)=>{
  const dir=path.join(pasta,id),meta=ler(dir,"pedido.json");
  if(!meta)return null;
  const podeSupervisionar=supervisionar&&(ator==='Fernando'||
   (ator==='Bia'&&meta.ator==='Operador · perfil de ensaio'&&(exemplosBia.has(id)||exemploComUso(path.dirname(pasta),id))));
  if(meta.ator!==ator&&!podeSupervisionar)return null;
  const gravado=ler(dir,'resultado.json'),resultado=meta.tipo==='arte'?versaoDeArte(dir,gravado):gravado;
  if(detalhes||(supervisionar&&meta.tipo==='mensal'&&fs.existsSync(path.join(dir,'conferencias-humanas.sqlite'))))recuperarCalendario(dir,meta,resultado);
  if(detalhes&&meta.tipo==='historico'&&resultado?.versao&&fs.existsSync(path.join(pasta,'prazos-confirmados.sqlite'))){
   const db=new DatabaseSync(path.join(pasta,'prazos-confirmados.sqlite'),{readOnly:true});
   try{
    const registro=db.prepare("SELECT body FROM prazo_preview WHERE who=? AND client=? AND version=? AND state='final' ORDER BY at DESC,rowid DESC LIMIT 1").get(meta.ator,meta.cliente,id+'/'+resultado.versao);
    if(registro)resultado.reciboPrazos=JSON.parse(registro.body);
   }finally{db.close()}
  }
  const pedido={...meta,resultado};
  if(detalhes&&!resultado&&meta.tipo==='mensal'){
   const mapa=ler(dir,path.join('andamento-mensal',id,'calendario.json'));
   if(mapa?.job===id&&mapa.etapa==='calendario'&&mapa.mes===meta.mes&&Array.isArray(mapa.pautas)&&mapa.pautas.length&&
    mapa.pautas.every(p=>typeof p?.data==='string'&&p.data.startsWith(meta.mes+'-')&&typeof p.titulo==='string'&&p.titulo.trim())){
    pedido.calendarioEmPreparacao=mapa.pautas.map(({data,titulo})=>({data,titulo}));
   }
  }
  if(detalhes&&meta.tipo==='copy')pedido.dadosConferidos=dadosConferidosDaLegenda(dir,resultado);
  if(detalhes||(supervisionar&&['Aline','Bia'].includes(meta.ator))){
   const atual=versaoParaConferir(pedido);
   pedido.conferenciasHumanas=conferencias(dir,detalhes).map(({texto,...reg})=>({...reg,atual:reg.hash===atual,...(texto&&reg.hash!==atual?{textoAnterior:texto}:{})}));
   if(detalhes&&meta.ator===ator)pedido.hashParaConferir=atual;
  }
  return pedido;
 };
 try{
  const consulta=new URL(req.url,'http://localhost').searchParams;
  const origemHistorica=(cliente,id)=>{
   if(typeof id!=='string')return null;
   if(id.startsWith('consulta-'))return catalogoPlanos.localizar(pasta,cliente,id);
   if(!id.startsWith('edicao-'))return edicao.fonte(cliente,id);
   const pedido=id.slice(7),ant=valido(pedido)&&extrair(pedido);
   return ant?.cliente===cliente&&ant.tipo==='historico'?ant.resultado?.planoAtual:null;
  };
  if(req.method==='GET'&&consulta.has('planos')){
   const cliente=consulta.get('planos');if(!clientesDaEquipe.some(c=>c.id===cliente))return send(404,{});
   if(consulta.has('atuais')){
    if(!fs.existsSync('/data/conectores/auth.json'))return send(200,{planos:[],estados:{dropbox:'Consulta ao vivo indisponível',ekyte:'Consulta ao vivo indisponível'}});
    const registro=await catalogoPlanos.consultar(pasta,cliente,consulta.get('atuais'));
    const planos=registro.planos.flatMap(id=>{const plano=catalogoPlanos.localizar(pasta,cliente,id);return plano?[{...edicao.resumo(plano),origem:plano.origin+' · consulta recente',chaveOrigem:plano.id,id}]:[]});
    return send(200,{planos,estados:registro.estados,em:registro.em});
   }
   if(consulta.has('fonte')){
    const plano=origemHistorica(cliente,consulta.get('fonte'));
    return plano?send(200,{plano,versao:edicao.hash(plano)}):send(404,{});
   }
   const lista=historico.catalog(cliente).map(p=>({...edicao.resumo(p),origem:p.origin+' · acervo'}));
   for(const id of fs.readdirSync(pasta).filter(valido)){
    const meta=ler(path.join(pasta,id),'pedido.json');
    if(meta?.ator!==ator||meta.cliente!==cliente||!['historico','mensal'].includes(meta.tipo))continue;
    const r=ler(path.join(pasta,id),'resultado.json');if(!r?.versao)continue;
    if(meta.tipo==='mensal')lista.push({id,titulo:r.titulo||meta.nome,origem:'Pedido no piloto',pedido:id,meses:meta.mes?[meta.mes.slice(5,7)]:[]});
    if(r.planoAtual)lista.push({...edicao.resumo(r.planoAtual),id:'edicao-'+id,titulo:r.titulo+' · '+meta.pedido,origem:'Versão editada no piloto'});
   }
   return send(200,lista);
  }
  if(consulta.has('arquivo')){
   const id=consulta.get('id'),pedido=valido(id)&&extrair(id,req.method==='GET');
   if(pedido?.tipo!=='arte')return send(404,{});
   return await arquivoArte(req,res,path.join(pasta,id),consulta.get('arquivo'),pedido.ator===ator?ator:null,send);
  }
  if(req.method==="GET"){
   const id=new URL(req.url,"http://localhost").searchParams.get("id");
   if(id){if(!valido(id))return send(400,{});const x=extrair(id,true,true);if(!x)return send(404,{});if(!x.resultado&&x.ator===ator)iniciar(path.join(pasta,id));const arquivo=path.join(pasta,id,"etapas.jsonl");const linhas=fs.existsSync(arquivo)?fs.readFileSync(arquivo,"utf8").split("\n").slice(0,-1):[];const podeRetomar=x.ator===ator&&x.tipo==="roteiro"&&x.resultado?.estado==="Revisão necessária"&&/^Cena 1\r?\nAção:/m.test(x.resultado.texto||"")&&!fs.existsSync(path.join(pasta,id,"parecer-gerencial-rodada-1.json"))&&!!ler(path.join(pasta,id),"parecer-gerencial.json")?.[0]?.ajuste;const atividade=x.resultado?undefined:ler(path.join(pasta,id),'atividade-modelo.json');return send(200,{...x,podeRetomar,atividade,etapas:linhas.map(l=>JSON.parse(l))})}
   const supervisao=new URL(req.url,"http://localhost").searchParams.get('equipe')==='1';
   if(supervisao&&ator!=='Fernando')return send(403,{});
   const xs=fs.readdirSync(pasta).filter(valido).map(id=>extrair(id,supervisao)).filter(x=>x&&(!supervisao||['Aline','Bia'].includes(x.ator)));
   const pedidos=xs.map(({id,cliente,nome,tipo,em,ator,pedido,respondeA,resultado,conferenciasHumanas})=>({id,cliente,nome,tipo,em,ator,pedido,respondeA,estado:resultado?.estado||"Em preparação",...(supervisao&&resultado?.texto?{entrega:resultado.texto.slice(0,320),conferidaPor:conferenciasHumanas?.find(r=>r.atual)?.autor}:{})}));
   if(supervisao)pedidos.push(...resumirPedidosDeVideo(videosDaEquipe()));
   return send(200,pedidos.sort((a,b)=>b.em.localeCompare(a.em)));
  }
  if(req.method!=="POST"||!req.headers.origin||new URL(req.headers.origin).host!==req.headers.host||!req.headers["content-type"]?.startsWith("application/json"))return send(403,{});
  let body="";for await(const chunk of req){body+=chunk;if(body.length>24000)return send(413,{})}
  const v=JSON.parse(body),perfil=clientesDaEquipe.find(c=>c.id===v.cliente);
  if(v.conferirEntrega){
   const pedido=valido(v.id)&&extrair(v.id,false,true);
   if(!pedido)return send(404,{});
   try{return send(200,registrarConferencia(path.join(pasta,v.id),pedido,ator,v.conferirEntrega))}
   catch(e){return send(409,{erro:e.message})}
  }
  if(v.conferirPrazosHistoricos||v.confirmarPrazosHistoricos){
   const p=valido(v.id)&&extrair(v.id,true);
   if(p?.tipo!=='historico')return send(404,{});
   if(!p.resultado?.planoAtual||v.versao!==p.resultado.versao)return send(409,{erro:'Reabra a versão que deseja conferir.'});
   const escopo=prazos.escopoDaTroca(carteira.profile(p.cliente).workspace,{...p.resultado.planoAtual,previous:p.resultado.planoAnterior});
   const podeConfirmar=p.ator===ator&&['Aline','Bia','Fernando'].includes(ator)&&process.env.PRAZOS_EQUIPE_HABILITADOS==='1';
   if(!podeConfirmar){
    if(v.confirmarPrazosHistoricos)return send(403,{erro:'A atualização de prazos está desativada neste perfil.'});
    try{return send(200,{em:new Date().toISOString(),linhas:await prazos.conferirTroca(escopo)})}
    catch(e){return send(409,{erro:e.message.startsWith('Tarefa #')?e.message:'A consulta ao eKyte está indisponível. A versão do piloto foi preservada.'})}
   }
   const db=new DatabaseSync(path.join(pasta,'prazos-confirmados.sqlite'));
   try{
    const args={client:p.cliente,version:p.id+'/'+v.versao,token:v.token};
    const resposta=await prazos.processar(db,escopo,v.confirmarPrazosHistoricos?'confirmar-prazos':'conferir-prazos',args,ator);
    return send(200,v.confirmarPrazosHistoricos?resposta:{em:new Date().toISOString(),linhas:resposta.rows,token:resposta.token});
   }catch(e){return send(409,{erro:e.message})}finally{db.close()}
  }
  if(v.tipo==='historico'){
   if(!perfil||!valido(v.id)||typeof v.pedido!=='string'||v.pedido.trim().length<6||v.pedido.length>8000)return send(400,{erro:'Descreva a alteração e escolha o cliente.'});
   const dir=path.join(pasta,v.id);
   if(fs.existsSync(dir)){
    const prev=extrair(v.id);if(!prev||prev.tipo!==v.tipo||prev.pedido!==v.pedido.trim()||prev.cliente!==v.cliente||prev.origemPlano!==v.origemPlano||prev.versaoBase!==v.versaoBase)return send(409,{erro:'Este identificador já pertence a outro pedido.'});
   }else{
    const plano=origemHistorica(v.cliente,v.origemPlano);if(!plano)return send(404,{erro:'Planejamento indisponível para este cliente.'});
    if(edicao.hash(plano)!==v.versaoBase)return send(409,{erro:'A fonte mudou. Abra o planejamento novamente para conferir.'});
    const temp=fs.mkdtempSync(path.join(pasta,'.historico-'));
    try{
     edicao.gravar(temp,'base-historica.json',{cliente:v.cliente,ator,origem:v.origemPlano,plano});
     edicao.gravar(temp,'pedido.json',{id:v.id,cliente:v.cliente,nome:perfil.nome,tipo:v.tipo,ator,pedido:v.pedido.trim(),origemPlano:v.origemPlano,versaoBase:v.versaoBase,versaoCadastro:process.env.RAILWAY_DEPLOYMENT_ID||null,em:new Date().toISOString()});
     fs.renameSync(temp,dir);
    }finally{fs.rmSync(temp,{recursive:true,force:true})}
   }
   iniciar(dir);return send(200,extrair(v.id));
  }
  if(v.retomarInterrupcao){
   const atual=valido(v.id)&&extrair(v.id);if(!atual||atual.tipo==='arte')return send(404,{});
   const dir=path.join(pasta,v.id);
   if(!retomarInterrupcao(dir,v.retomarInterrupcao))return send(409,{erro:'O estado do pedido mudou. Confira a versão atual.'});
   iniciar(dir);return send(200,extrair(v.id));
  }
  if(v.confirmarArte){
   const atual=valido(v.id)&&extrair(v.id);
   if(atual?.tipo!=='arte')return send(404,{});
   if(!v.versao||v.versao!==atual.resultado?.versao||typeof v.comentario!=='string'||v.comentario.length>2000)return send(409,{erro:'Confira a prévia e a versão selecionada.'});
   if(!confirmarArte(path.join(pasta,v.id),v,ator,v.comentario.trim()))return send(409,{erro:'A prévia ou seu parecer mudou. Reabra a conferência.'});
   return send(200,extrair(v.id));
  }
  if(v.retomarGerencia&&valido(v.id)){
   const atual=extrair(v.id),dir=path.join(pasta,v.id);if(!atual||atual.tipo!=="roteiro")return send(404,{});
   if(!fs.existsSync(path.join(dir,"resultado-anterior.json"))){
    if(atual.resultado?.estado!=="Revisão necessária"||!atual.resultado.texto?.match(/^Cena 1\r?\nAção:/m)||!ler(dir,"parecer-gerencial.json")?.[0]?.ajuste||ler(dir,"parecer-gerencial-rodada-1.json"))return send(409,{});
    fs.copyFileSync(path.join(dir,"parecer-gerencial.json"),path.join(dir,"parecer-gerencial-inicial.json"));
    fs.renameSync(path.join(dir,"resultado.json"),path.join(dir,"resultado-anterior.json"));
   }
   iniciar(dir);return send(200,extrair(v.id))
  }
  if(!perfil||!valido(v.id)||!["mensal","copy","roteiro","arte"].includes(v.tipo)||typeof v.pedido!=="string"||v.pedido.trim().length<6||v.pedido.length>8000||(v.tipo==="mensal"&&!/^20\d\d-(?:0[1-9]|1[0-2])$/.test(v.mes)))return send(400,{erro:"Escolha o cliente, o tipo e descreva o pedido."});
  const dir=path.join(pasta,v.id);
  let reserva=req.headers['x-reserva-editorial'];
  if(reserva){
   if(v.revisa||v.respondeA)return send(400,{erro:'A continuação usa a reserva do pedido de origem.'});
   try{
    const caso=reservas.obter(reserva,v.cliente,ator);
    if((caso.tipo||'copy')!==v.tipo)return send(400,{erro:'Escolha o formato registrado para este ensaio.'});
   }catch{return send(403,{erro:'Reserva indisponível para este perfil.'})}
  }
  let anterior=null,revisada=null;
  if(v.revisa){
   revisada=valido(v.revisa)&&extrair(v.revisa);
   if(v.respondeA||!revisada?.resultado?.versao||revisada.cliente!==v.cliente||revisada.tipo!==v.tipo||(v.tipo==='mensal'&&revisada.mes!==v.mes))return send(409,{erro:'Escolha uma entrega da sua conta e preserve o cliente e o formato.'});
  }
  if(v.respondeA){
   anterior=valido(v.respondeA)&&extrair(v.respondeA);
   if(!anterior||anterior.resultado?.estado!=='Aguardando informação'||anterior.cliente!==v.cliente||anterior.tipo!==v.tipo||(v.tipo==='mensal'&&anterior.mes!==v.mes))return send(409,{erro:'A resposta precisa estar vinculada ao pedido original da sua conta.'});
   if(v.tipo!=='arte'){
    let origem=anterior;
    const vistos=new Set([origem.id]);
    const mesmoContexto=p=>p&&p.cliente===anterior.cliente&&p.tipo===anterior.tipo&&(p.tipo!=='mensal'||p.mes===anterior.mes)&&p.reserva===anterior.reserva;
    while(origem.respondeA&&!origem.revisa){
     const id=origem.respondeA;
     origem=valido(id)&&!vistos.has(id)&&extrair(id);
     if(!mesmoContexto(origem))return send(409,{erro:'Não foi possível confirmar a origem desta continuação.'});
     vistos.add(id);
    }
    if(origem.revisa){
     revisada=valido(origem.revisa)&&extrair(origem.revisa);
     if(!mesmoContexto(revisada)||!origem.versaoBase||origem.versaoBase!==revisada.resultado?.versao)return send(409,{erro:'Abra novamente a entrega para conferir a versão da refação.'});
    }
   }
  }
  reserva??=anterior?.reserva||revisada?.reserva;
  if(anterior&&!fs.existsSync(dir)){
   const candidatas=fs.readdirSync(pasta).filter(valido).map(id=>ler(path.join(pasta,id),'pedido.json')).filter(m=>m&&m.respondeA===anterior.id&&m.ator===ator&&m.cliente===v.cliente&&m.tipo===v.tipo&&m.pedido===v.pedido.trim());
   if(candidatas.length){
    candidatas.sort((a,b)=>String(a.em).localeCompare(String(b.em))||a.id.localeCompare(b.id));
    return send(200,extrair(candidatas[0].id));
   }
  }
  if(fs.existsSync(dir)){const prev=extrair(v.id);if(!prev||prev.reserva!==reserva||prev.pedido!==v.pedido.trim()||prev.tipo!==v.tipo||prev.cliente!==v.cliente||prev.respondeA!==anterior?.id||prev.revisa!==revisada?.id||(v.tipo==="mensal"&&prev.mes!==v.mes))return send(409,{erro:"Pedido já registrado com outros dados."})}
  else{fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,"pedido.json"),JSON.stringify({id:v.id,cliente:v.cliente,nome:perfil.nome,tipo:v.tipo,versaoCadastro:process.env.RAILWAY_DEPLOYMENT_ID||null,reserva,pedido:v.pedido.trim(),respondeA:anterior?.id,revisa:revisada?.id,versaoBase:revisada?.resultado.versao,mes:v.tipo==="mensal"?v.mes:null,em:new Date().toISOString(),ator}))}
  if(v.tipo==='arte'&&revisada)await retomarArte(dir,path.join(pasta,revisada.id),revisada.resultado.versao,ator);
  if(v.tipo!=='arte')iniciar(dir);return send(200,extrair(v.id));
 }catch{return send(400,{erro:"Pedido indisponível."})}
}
