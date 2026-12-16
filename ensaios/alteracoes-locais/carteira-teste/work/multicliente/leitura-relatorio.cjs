const {ask,object}=require('../consulta-editorial.cjs');
function publicacoes(relatorio){
 return (relatorio.sources||[]).flatMap((s,i)=>(s.posts||[]).flatMap((p,j)=>{
  const textos=[p.media,p.page_posts,p.caption,p.text,p.description].filter(v=>typeof v==='string'&&v.trim()&&!/^https?:\/\/\S+$/iu.test(v.trim()));
  let trecho=textos[0];
  if(!trecho)return [];
  const corte=/(?:…|\.{3})\s*$/u;
  if(corte.test(trecho)){
   const inicio=trecho.replace(corte,'').trimEnd();
   if(inicio)trecho=textos.find(v=>v.startsWith(inicio)&&v.length>inicio.length&&!corte.test(v))||trecho;
  }
  return [{id:'P'+(i+1)+'.'+(j+1),canal:s.platform,trecho,...(corte.test(trecho)&&{textoParcial:true}),alcance:p.reach??p.total_reach,interacoes:p.total_interactions,url:p.url}];
 }));
}
function referenciaConferida(relatorio,pauta){
 const c=pauta?.conferenciaDaReferencia,origem=pauta?.origemDoTema;
 if(!relatorio?.id||!c||String(origem?.relatorio).replace(/^R/,'')!==String(relatorio.id).replace(/^R/,''))return;
 const escolhida=c.publicacao;
 if(!escolhida?.id||!c.trecho||!c.motivo?.trim()||c.inicial!==origem.publicacao?.id)return;
 const estado=escolhida.id===c.inicial?'confirmada':'outra referência sugerida';
 if(c.estado!==estado)return;
 return publicacoes(relatorio).find(p=>p.id===escolhida.id&&p.canal===escolhida.canal&&p.trecho===escolhida.trecho&&p.url===escolhida.url&&p.trecho.includes(c.trecho));
}
function leituraDoCalendario(relatorio,pautas){
 if(!relatorio?.id)return typeof relatorio==='string'?relatorio:'Relatório indisponível.';
 const fonte={id:relatorio.id,sources:relatorio.canais||[]};
 const linhas=[['Reportei '+relatorio.id,...(relatorio.periodo||[]).filter(Boolean)].join(' · ')];
 for(const [i,pauta] of pautas.entries()){
  const publicacao=referenciaConferida(fonte,pauta);
  const inicial=pauta.origemDoTema?.publicacao?.id;
  if(publicacao){
   const estado=publicacao.id===inicial?'referência conferida':'alternativa sugerida à referência '+inicial;
   linhas.push('Pauta '+(i+1)+' · '+estado+' · '+publicacao.canal+' · '+publicacao.id+' · “'+pauta.conferenciaDaReferencia.trecho+'”'+(publicacao.textoParcial?' · O relatório contém apenas um trecho da publicação.':''));
  }else if(inicial)linhas.push('Pauta '+(i+1)+' · referência proposta '+inicial+' sem confirmação.');
 }
 if(linhas.length===1)linhas.push('Nenhuma publicação do relatório vinculada às pautas nesta etapa.');
 return linhas.join('\n');
}
function canalCompativel(plataforma,pauta){
 const normalizar=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const origem=normalizar(plataforma),canal=normalizar(pauta.canal);
 if(origem==='google analytics 4')return /\b(?:site|landing page|trafego (?:web|para)|visitas? (?:ao|a pagina)|sessoes no site|pagina de (?:destino|inscricao))\b/u.test(canal+' '+normalizar(pauta.objetivo));
 const redes=/\b(instagram|facebook|linkedin|youtube|tiktok)\b/g;
 const redeOrigem=origem.match(redes)||[],redesPauta=canal.match(redes)||[];
 if(redeOrigem.length&&redesPauta.length&&!redeOrigem.some(r=>redesPauta.includes(r)))return false;
 if(/\b(?:meta|google) ads\b/.test(origem)){
  if(canal.includes(origem))return true;
  if(!/\b(?:ads|patrocinad\w*|anuncios?|paga|pago|impulsionad\w*)\b/.test(canal+' '+normalizar(pauta.formato)))return false;
  return origem==='meta ads'?redesPauta.some(r=>r==='instagram'||r==='facebook'):/\b(?:google|youtube)\b/.test(canal);
 }
 return true;
}
function conferirReferenciasDeTema(pautas,posts,etapa){
 const propostas=pautas.map((p,i)=>({p,i})).filter(({p})=>p.origemDoTema?.publicacao);
 if(!posts.length||!propostas.length)return;
 const opcoes=['nenhuma',...posts.map(p=>p.id)];
 for(let inicio=0;inicio<propostas.length;inicio+=4){
  const grupo=propostas.slice(inicio,inicio+4);
  const campos=Object.fromEntries(grupo.map(({i})=>['pauta'+(i+1),object({post:{type:'string',enum:opcoes},trecho:{type:'string'},motivo:{type:'string'}})]));
  const entrada={pautas:grupo.map(({p,i})=>({numero:i+1,titulo:p.titulo,acao:p.acao,formato:p.formato})),publicacoes:posts.map(({id,canal,trecho,textoParcial})=>({id,canal,trecho,textoParcial}))};
  const resposta=etapa('conferir-referencias-de-tema-'+inicio,'Compare o enfoque e a ação de cada pauta com o conteúdo das publicações. Selecione a publicação que oferece uma referência direta para desenvolver essa pauta, ou nenhuma. Assunto amplo em comum não basta. Cite em trecho uma passagem literal da publicação e explique a relação específica. Se faltar evidência, não presuma preferência do público nem resultado esperado. '+JSON.stringify(entrada),object(campos));
  for(const {p,i} of grupo){
   const escolha=resposta['pauta'+(i+1)],trecho=escolha?.trecho?.trim();
   const post=posts.find(x=>x.id===escolha?.post);
   const valida=post&&trecho&&trecho.length>=8&&post.trecho.includes(trecho)&&escolha.motivo?.trim();
   p.conferenciaDaReferencia={inicial:p.origemDoTema.publicacao.id,estado:valida?(post.id===p.origemDoTema.publicacao.id?'confirmada':'outra referência sugerida'):'sem referência confirmada',motivo:escolha?.motivo||'',...(valida?{publicacao:post,trecho}:{} )};
  }
 }
}
function leituraMensal(packet,plano,infer=ask){
 const r=packet.reportei||{};
 const linhas=(r.sources||[]).flatMap(s=>(s.metrics||[]).filter(([,v])=>typeof v==='number'&&Number.isFinite(v)).map(([indicador,valor])=>({canal:s.platform,indicador,valor})));
 const posts=publicacoes(r);
 const periodo=[r.start,r.end].filter(Boolean).join(' a ');
 if(!r.id||(!linhas.length&&!posts.length))return {
  texto:['Reportei',periodo,r.state,'Sem indicadores ou publicações disponíveis para relacionar às pautas.'].filter(Boolean).join(' · '),
  indicadores:[],referencias:[],relatorio:r.id||null,inicio:r.start,fim:r.end,origem:r.state||null
 };
 const fichas=plano.pecas.map(p=>({numero:String(p.numero),titulo:p.titulo,canal:p.canal,objetivo:p.objetivo,formato:p.formato}));
 if(!fichas.length)throw Error('Calendário sem pautas para a leitura do relatório.');
 const opcoes=linhas.map((_,i)=>String(i+1));
 const pautaEnum={type:'string',enum:fichas.map(p=>p.numero)};
 const schema={};
 if(linhas.length)schema.pares={type:'array',items:object({pauta:pautaEnum,indicador:{type:'string',enum:opcoes}})};
 if(posts.length)schema.referencias={type:'array',items:object({pauta:pautaEnum,post:{type:'string',enum:posts.map((_,i)=>String(i+1))}})};
 const resposta=infer('Selecione até três indicadores reais do relatório que a equipe poderá acompanhar para avaliar pautas deste calendário. Para cada par, selecione o número da pauta e o índice do indicador pertinente ao canal e ao objetivo. Quando houver publicações na amostra, selecione até duas como referência editorial apenas se o trecho tratar de um tema da pauta. Quando nenhum item for pertinente, deixe a lista correspondente vazia. Não deduza preferência nem causalidade de totais agregados. '+JSON.stringify({briefing:packet.brief,pautas:fichas,indicadores:linhas.map((l,i)=>[i+1,l.canal,l.indicador,l.valor]),publicacoes:posts.map((p,i)=>[i+1,p.canal,p.trecho.slice(0,200)])}),object(schema));
 const usados=new Set(),indicadores=[];
 for(const par of resposta.pares||[]){
  const linha=linhas[Number(par.indicador)-1],pauta=fichas.find(p=>p.numero===par.pauta);
  if(!linha||!pauta||usados.has(par.indicador)||!canalCompativel(linha.canal,pauta))continue;
  if(/primeiro canal de aquisição · paid /iu.test(linha.indicador)&&!/\b(?:ads|patrocinad\w*|paga|pago|anúncios?|impulsionad\w*)\b/iu.test([pauta.canal,pauta.formato,pauta.objetivo].join(' ')))continue;
  usados.add(par.indicador);indicadores.push({...linha,pauta:pauta.numero});
  if(indicadores.length===3)break;
 }
 const nota=indicadores.map(x=>'Pauta '+x.pauta+' · acompanhar '+x.indicador+' ('+x.canal+'). Valor no relatório: '+x.valor.toLocaleString('pt-BR',{maximumFractionDigits:10})+'.');
 const referencias=[];
 for(const par of resposta.referencias||[]){
  const post=posts[Number(par.post)-1];
  const pauta=plano.pecas.find(p=>String(p.numero)===par.pauta);
  if(!post||!pauta||referencias.some(x=>x.id===post.id))continue;
  if(pauta.conferenciaDaReferencia&&referenciaConferida(r,pauta)?.id!==post.id)continue;
  referencias.push({...post,pauta:par.pauta,post:par.post});
  if(referencias.length===2)break;
 }
 for(const x of referencias)nota.push('Referência sugerida para a pauta '+x.pauta+' · '+x.canal+' · “'+x.trecho+'”'+(Number.isFinite(x.alcance)?' · alcance '+x.alcance:'')+(Number.isFinite(x.interacoes)?' · interações '+x.interacoes:''));
 if(!nota.length)nota.push('Relatório consultado. Nenhum indicador ou publicação ficou vinculado às pautas deste calendário.');
 const texto=[['Reportei',periodo].filter(Boolean).join(' · '),...nota].join('\n');
 return {texto,indicadores,referencias,relatorio:r.id,inicio:r.start,fim:r.end,origem:r.state};
}
module.exports={leituraMensal,publicacoes,conferirReferenciasDeTema,referenciaConferida,leituraDoCalendario};
