const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const decisoes=['pedir ajuste','seguir para revisão humana'];
function conferir(dir,contexto,prompt,schema,infer){
 const entrada=hash([contexto,process.env.DELEGACAO_EDITORIAL||'',process.env.RAILWAY_DEPLOYMENT_ID||'local',prompt,schema]);
 const pasta=path.join(dir,'pareceres-por-ficha'),arquivo=path.join(pasta,entrada+'.json');
 if(fs.existsSync(arquivo)){
  let r;try{r=JSON.parse(fs.readFileSync(arquivo,'utf8'))}catch(e){if(!(e instanceof SyntaxError))throw e}
  if(r?.entrada===entrada&&r.contexto&&hash(r.contexto)===hash(contexto)&&r.parecer&&r.hash===hash(r.parecer)&&decisoes.includes(r.parecer.decisao)&&typeof r.parecer.parecer==='string'&&r.parecer.parecer.trim())return {parecer:r.parecer,retomado:true};
 }
 const parecer=infer(prompt,schema);
 if(!decisoes.includes(parecer?.decisao)||typeof parecer.parecer!=='string')throw Error('A gerência devolveu um parecer incompleto.');
 fs.mkdirSync(pasta,{recursive:true});
 const tmp=arquivo+'.'+randomUUID();fs.writeFileSync(tmp,JSON.stringify({entrada,contexto,parecer,hash:hash(parecer)}));fs.renameSync(tmp,arquivo);
 return {parecer,retomado:false};
}
function estadoDaEntrega(estado,pareceres){
 if(!pareceres.length||pareceres.some(p=>p.ajuste!==false))return 'Revisão necessária';
 if(!estado||['Rascunho','conferência interna','Para revisão'].includes(estado))return 'Para revisão humana';
 return estado;
}
function falhaDeIdentificacao(parecer,ficha,calendario){
 const normal=s=>String(s||'').normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('pt-BR');
 const trecho=normal(parecer.trechoDaFicha);
 const contem=p=>['titulo','formato','objetivo'].some(k=>normal(p[k]).includes(trecho)) || normal([p.acao,p.copy,p.roteiro,p.imagem,p.validar].filter(Boolean).join(' ')).includes(trecho);
 if(trecho.length<8)return 'O trecho é curto demais para identificar a ficha.';
 if(!contem(ficha))return 'O trecho citado não aparece integralmente na ficha avaliada.';
 const outras=calendario.filter(p=>String(p.numero)!==String(ficha.numero)&&contem(p));
 if(outras.length)return 'O trecho também aparece nas pautas '+outras.map(p=>p.numero).join(', ')+'. Escolha uma passagem específica da ficha avaliada.';
 const inicio=normal(parecer.parecer);
 const numero=/^(?:(?:a|esta)\s+)?pauta\s+(\d+)\b/u.exec(inicio);
 if(numero&&Number(numero[1])!==Number(ficha.numero))return 'O parecer identifica outra pauta.';
 const data=/^(?:(?:a|o|esta|este)\s+)?(?:peça|pauta|postagem|post|episódio)\b[^,.;:!?]{0,70}?(?:\b(?:do dia|de|em|para(?: o dia)?)\s+|\(\s*)(\d{2})\/(\d{2})(?:\/(\d{4}))?/u.exec(inicio);
 if(!data)return null;
 const [ano,mes,dia]=String(ficha.data).split('-');
 if(data[1]===dia&&data[2]===mes&&(!data[3]||data[3]===ano))return null;
 const identificaDataPropria=/^(?:(?:a|o|esta|este)\s+)?(?:peça|pauta|postagem|post|episódio)(?:\s+\d+)?\s+(?:(?:previst[oa]|agendad[oa]|programad[oa])\s+)?(?:do dia|de|em|para(?: o dia)?)\s+\d{2}\/\d{2}/u;
 if(identificaDataPropria.test(inicio))return 'A data atribuída à pauta diverge do calendário.';
 return calendario.some(p=>p.data===(data[3]||ano)+'-'+data[2]+'-'+data[1])?'O parecer usa a data de outra pauta.':null;
}
function trechosDaPropriaFicha(ficha,calendario){
 const trechos=[];
 for(const campo of ['objetivo','acao','copy','roteiro','imagem','validar','formato']){
  const frases=String(ficha[campo]||'').split(/(?<=[.!?])\s+|[\r\n]+/u);
  const unicas=frases.map(t=>t.trim()).filter(t=>t.length<=450&&!falhaDeIdentificacao({trechoDaFicha:t},ficha,calendario));
  for(const texto of [...new Set(unicas)].slice(0,3)){
   if(!trechos.some(t=>t.texto===texto))trechos.push({chave:'F'+(trechos.length+1),campo,texto});
  }
 }
 return trechos;
}

function correspondeAFicha(parecer,ficha,calendario){return !falhaDeIdentificacao(parecer,ficha,calendario);}
function evidenciasDaFicha(ficha,referencias){
 const evidencias=[];
 for(const c of ficha.conferencia||[]){
  const trecho=c.quote;
  if(c.status!=='sustentada'||!c.id||typeof trecho!=='string'||!trecho.trim())continue;
  const candidatas=referencias.filter(f=>f.id===c.id&&f.text?.includes(trecho));
  if(candidatas.length!==1)continue;
  const f=candidatas[0];
  evidencias.push({campo:c.field,afirmacao:c.claim,fonte:f.id,titulo:f.title,trecho});
 }
 return evidencias;
}
function contextoDoPlanejamento(versao,criterio,ficha){
 if(!/^\s*(?:o planejamento|o calendário editorial)\b/iu.test(criterio||'')||!versao.plan?.estrategia)return;
 const estrategia=versao.plan.estrategia,packet=versao.packet||{},r=packet.reportei;
 const percentuais=s=>new Set(String(s||'').match(/\b\d+(?:[,.]\d+)?\s*%/gu)?.map(n=>n.replace(/\s/gu,'').replace(',','.'))||[]);
 const valores=percentuais(estrategia);
 const termos=s=>new Set(String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z]{5,}/gu)||[]);
 const assunto=termos(estrategia);
 const reunioes=(packet.read_ai?.excerpts||[]).flatMap(e=>{
  if(!e.meeting||!e.key||!e.text||!valores.size)return [];
  const indicadores=percentuais(e.text),mencoes=[...valores].filter(n=>indicadores.has(n)).length;
  const comuns=[...termos(e.text)].filter(t=>assunto.has(t)).length;
  return mencoes&&comuns>=2?[{e,mencoes,comuns}]:[];
 }).sort((a,b)=>b.mencoes-a.mencoes||b.comuns-a.comuns).slice(0,3).map(r=>r.e).map(e=>({fonte:e.key,reuniao:e.meeting,dataDaReuniao:e.date,segundos:e.offsetSeconds,trecho:e.text}));
 const briefing=String(packet.brief||'').toLocaleLowerCase('pt-BR');
 const documentosPedidos=(packet.dropbox?.sources||[]).filter(d=>d.title&&d.excerpt&&briefing.includes(d.title.toLocaleLowerCase('pt-BR'))).slice(0,3).map(d=>({
  titulo:d.title,revisao:d.rev,arquivo:d.path,trecho:d.excerpt.slice(0,3200),recorte:d.excerpt.length>3200,
  ...require('./work/multicliente/texto-formulario.cjs').leituraDeQuestionario(d.excerpt.slice(0,3200))
 }));
 const indicadores=(r?.sources||[]).flatMap(s=>{
  const valores=(s.metrics||[]).filter(m=>Array.isArray(m)&&typeof m[0]==='string'&&typeof m[1]==='number'&&Number.isFinite(m[1]));
  return valores.length?[{plataforma:s.platform,conta:s.account,metricas:valores.slice(0,8),recorte:valores.length>8}]:[];
 });
 const origem=ficha?.origemDoTema;
 let publicacaoDaFicha;
 if(origem?.publicacao?.id&&r?.id){
  const mesmoRelatorio=String(origem.relatorio).replace(/^R/,'')===String(r.id).replace(/^R/,'');
  const post=mesmoRelatorio&&require('./work/multicliente/leitura-relatorio.cjs').publicacoes(r).find(p=>p.id===origem.publicacao.id&&p.url&&p.url===origem.publicacao.url);
  publicacaoDaFicha=post?{relatorio:r.id,...post,limite:'Referência escolhida pela Redação. Compare o assunto da publicação com o da ficha antes de atribuir a ela uma justificativa.'}:{estado:'Referência indicada pela ficha não localizada neste relatório.'};
 }
 const conferencia=ficha?.conferenciaDaReferencia;
 let referenciaParaRedacao;
 if(conferencia){
  const post=require('./work/multicliente/leitura-relatorio.cjs').referenciaConferida(r,ficha);
  referenciaParaRedacao={estado:post?conferencia.estado:'sem referência confirmada',...(post&&{publicacao:post,trecho:conferencia.trecho,justificativaDaIA:conferencia.motivo})};
 }
 return {mesPlanejado:versao.month,estrategiaProposta:estrategia,documentosPedidos,indicadoresDoRelatorio:indicadores,publicacaoDaFicha,referenciaParaRedacao,
  relatorioConsultado:r?.id?{id:r.id,inicio:r.start,fim:r.end}:null,reunioesParaConferencia:reunioes,
  orientacao:'Confira o critério na estratégia do mês e depois examine a contribuição desta ficha. A estratégia e o objetivo da ficha são propostas da Redação. Para atribuir prioridade ao cliente, localize o pedido no briefing ou em documento identificado. Ao avaliar o insight, distinga observação medida, hipótese editorial e orientação histórica. Um total de plataforma não mede a resposta a um tema específico. Se citar comportamento relativo a uma publicação, identifique a publicação e sua métrica; se faltar, indique a limitação. Identifique a origem dos números e de seu período de medição. A data da reunião identifica quando o resultado foi discutido. Se faltar evidência do período, aponte essa lacuna separadamente.'};
}
function conclusaoSemMedicao(parecer,contexto){
 if(!contexto||parecer.decisao!=='seguir para revisão humana')return;
 const texto=String(parecer.parecer||'');
 const afirma=/\b(?:confirma|demonstra|comprova|sustenta)\b[^.!?]{0,120}\b(?:basead[oa] em dados reais|comportamento medido|preferência medida)\b/iu;
 const positiva=texto.split(/(?<=[.!?])\s+/u).some(frase=>{
  const m=afirma.exec(frase);
  return m&&!/\b(?:não|nunca|tampouco)(?:\s+(?:se|necessariamente))?\s*$/iu.test(frase.slice(0,m.index));
 });
 if(!positiva)return;
 const publicacao=contexto.referenciaParaRedacao?contexto.referenciaParaRedacao.publicacao:contexto.publicacaoDaFicha;
 const frases=texto.split(/(?<=[.!?])\s+|[;\n]+/u);
 const escapar=s=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
 function citaMedida(frase,nome,valor){
  if(!Number.isFinite(valor))return false;
  const n=String(valor).replace('.','[.,]');
  return new RegExp('(?:(?<![\\d.,])'+n+'\\s+(?:de )?'+nome+'(?![\\p{L}])|(?<![\\p{L}])'+nome+'(?: de|:)?\\s+'+n+'(?!\\d|[.,]\\d))','iu').test(frase);
 }
 const referenciaExplicita=/\bP\d+\.\d+\b|https?:\/\/|\b(?:publicação|post|reel)\b/iu;
 if(publicacao?.id&&frases.some(frase=>{
  const ids=frase.match(/\bP\d+\.\d+\b/gu)||[];
  const urls=(frase.match(/https?:\/\/[^\s)\]]+/gu)||[]).map(url=>url.replace(/[.,!?]+$/u,''));
  if(!ids.length&&!urls.length||ids.some(id=>id!==publicacao.id)||urls.some(url=>url!==publicacao.url))return false;
  return citaMedida(frase,'alcance',publicacao.alcance)||citaMedida(frase,'interaç(?:ão|ões)',publicacao.interacoes);
 }))return;
 if(!referenciaExplicita.test(texto)&&(contexto.indicadoresDoRelatorio||[]).some(s=>s.metricas.some(([nome,n])=>frases.some(frase=>citaMedida(frase,escapar(nome),n)))))return;
 return 'O parecer atribui a conclusão a dados medidos. Identificar o indicador, o período e a relação com a pauta, ou registrar a justificativa como hipótese editorial.';
}

function conferirPeriodoDaEstrategia(versao){
 const c=contextoDoPlanejamento(versao,'O planejamento');
 if(!c?.relatorioConsultado||!/^\d{4}-(?:0[1-9]|1[012])$/u.test(c.mesPlanejado||''))return;
 const {inicio,fim}=c.relatorioConsultado;
 if(!inicio||!fim||!c.reunioesParaConferencia.length)return;
 const anterior=new Date(c.mesPlanejado+'-01T00:00:00Z');
 anterior.setUTCMonth(anterior.getUTCMonth()-1);
 const mes=anterior.toISOString().slice(0,7);
 if(inicio.slice(0,7)<=mes&&fim.slice(0,7)>=mes)return;
 const mesEscrito=anterior.toLocaleString('pt-BR',{month:'long',timeZone:'UTC'});
 const periodo=new RegExp('(?:\\b'+mesEscrito+'(?: de)? '+mes.slice(0,4)+'\\b|\\b'+mes+'(?:-\\d{2})?\\b|\\b'+mes.slice(5)+'/'+mes.slice(0,4)+'\\b)','iu');
 const passagens=require('./work/multicliente/afirmacoes.cjs').units;
 const normal=s=>s.replace(/(\d),(\d)/gu,'$1.$2').replace(/\s*%/gu,'%');
 const fontes=[...c.reunioesParaConferencia.map(e=>e.trecho),...(versao.packet?.dropbox?.sources||[]).map(s=>s.excerpt||'')];
 for(const frase of passagens(c.estrategiaProposta)){
  if(!/\b(?:mês (?:imediatamente )?(?:anterior|passado)|último mês)\b/iu.test(frase))continue;
  const taxas=normal(frase).match(/\b\d+(?:\.\d+)?%/gu);
  if(!taxas?.length)continue;
  const contemTaxas=s=>taxas.every(t=>(normal(s).match(/\b\d+(?:\.\d+)?%/gu)||[]).includes(t));
  const candidatas=c.reunioesParaConferencia.filter(e=>contemTaxas(e.trecho));
  if(!candidatas.length)continue;
  const nomes=[...new Set(frase.match(/(?<![\p{L}])\p{Lu}\p{Ll}{3,}/gu)||[])].filter(n=>candidatas.some(e=>e.trecho.includes(n)));
  const apoioTemporal=fontes.some(s=>passagens(s).some(p=>periodo.test(p)&&contemTaxas(p)&&nomes.some(n=>p.includes(n))));
  if(apoioTemporal)continue;
  return {passagem:frase,mesAConferir:mes,relatorio:c.relatorioConsultado,reunioes:candidatas.map(e=>({fonte:e.fonte,data:e.dataDaReuniao,segundos:e.segundos})),
   motivo:'Confirmar o período da medição de '+taxas.join(', ')+'. A estratégia atribui o resultado a '+mesEscrito+' de '+mes.slice(0,4)+'. O relatório consultado cobre '+inicio+' a '+fim+'. O percentual aparece na reunião '+candidatas[0].fonte+' de '+candidatas[0].dataDaReuniao+'. Falta vincular o indicador ao mês informado.'};
 }
}
module.exports={conclusaoSemMedicao,trechosDaPropriaFicha,conferir,estadoDaEntrega,falhaDeIdentificacao,correspondeAFicha,evidenciasDaFicha,contextoDoPlanejamento,conferirPeriodoDaEstrategia};

function envioAtribuidoAoEnsaio(parecer,ator){
 if(!['Operador · perfil de ensaio','Fernando · ensaio da equipe'].includes(ator))return;
 for(const frase of String(parecer||'').split(/(?<=[.!?])\s+/u)){
  const trecho=frase.match(/\b(?:(?:erros?|problemas?|falhas?) (?:de [\p{L} -]{1,40} )?que (?:já )?chegaram? ao cliente|(?:esta|essa) (?:peça|montagem|versão|legenda|entrega) (?:já )?foi (?:enviada|entregue|apresentada) (?:ao cliente|à cliente)|(?:esta|essa) (?:peça|montagem|versão|legenda|entrega) (?:já )?foi aprovada (?:pelo cliente|pela cliente))\b/iu);
  if(!trecho||/\?\s*$/u.test(frase))continue;
  const antes=frase.slice(0,trecho.index);
  if(/\b(?:histórico|original|anterior|hipótese|exemplo)\b/iu.test(antes)||/\b(?:se|quando|caso|sem afirmar que|não há registro de que)\s*$/iu.test(antes))continue;
  return trecho[0];
 }
}
module.exports.envioAtribuidoAoEnsaio=envioAtribuidoAoEnsaio;
function trechosDosFormulariosParaConferir(texto,referencias){
 const {units}=require('./work/multicliente/afirmacoes.cjs');
 const palavras=s=>s.toLocaleLowerCase('pt-BR').normalize('NFC').match(/[\p{L}\p{N}]+/gu)||[];
 const grupos=s=>{
  const lista=palavras(s);
  return lista.slice(4).map((_,i)=>lista.slice(i,i+5).join(' '));
 };
 const frases=units(texto).filter(f=>texto.includes(f));
 const indice=new Map();
 for(const frase of frases)for(const grupo of grupos(frase))indice.set(grupo,frase);
 const candidatas=[];
 for(const fonte of referencias){
  if(!fonte.task||!fonte.text||!fonte.id)continue;
  for(const linha of fonte.text.split('\n')){
   const campo=/^Formulário (\d+), campo ([\w.]+) · (.+)$/u.exec(linha);
   if(!campo)continue;
   const partes=units(campo[3]);
   for(const [i,trecho] of partes.entries()){
    if(!campo[3].includes(trecho))continue;
    const iguais=grupos(trecho).filter(g=>indice.has(g));
    if(!iguais.length)continue;
    const vizinha=partes[i-1],contexto=vizinha&&campo[3].includes(vizinha+' '+trecho)&&vizinha.length<=300?vizinha:undefined;
    candidatas.push({peso:iguais.length,passagem:indice.get(iguais[0]),trecho,fraseAnteriorDoMesmoCampo:contexto,fonte:fonte.id,tarefa:fonte.task,formulario:campo[1],campo:campo[2]});
   }
  }
 }
 const unicas=new Set();
 return candidatas.sort((a,b)=>b.peso-a.peso).filter(c=>{
  if(unicas.has(c.passagem))return false;
  unicas.add(c.passagem);return true;
 }).slice(0,4).map(({peso,...c})=>c);
}
module.exports.trechosDosFormulariosParaConferir=trechosDosFormulariosParaConferir;
function chamadaOmitidaNoParecer(parecer,texto){
 const ausencia=/\b(?:ausência (?:de|do) |falta (?:de|do) |não (?:há|existe) (?:um[a]? )?)(?:CTA|chamad[ao] (?:para|à) ação)\b/iu;
 const absoluta=String(parecer).split(/[.!?\n]/u).some(f=>{
  const m=ausencia.exec(f);
  return m&&!/\b(?:sem|não (?:há|existe))\s+$/iu.test(f.slice(0,m.index))&&!/^\s+(?:clar[oa]|específic[oa]|adequad[oa]|explícit[oa]|relevante|solicitad[oa]|para (?:o |a )?\w+)\b/iu.test(f.slice(m.index+m[0].length));
 });
 if(!absoluta)return;
 const chamada=String(texto).match(/(?:^|[.!?\n]\s*|👉\s*)((?:responda[m]?|conte[m]?|escolha[m]?|vote[m]?)\s*:\s*[^\n!?]+[!?])/imu)?.[1];
 if(chamada)return 'A peça contém uma chamada para participar: “'+chamada.trim()+'”. Confira se essa ação atende ao pedido. Indique separadamente eventual problema de pertinência, clareza ou destino.';
}
module.exports.chamadaOmitidaNoParecer=chamadaOmitidaNoParecer;
