const {ask,object}=require('../consulta-editorial.cjs');
function publicacoes(relatorio){
 return (relatorio.sources||[]).flatMap((s,i)=>(s.posts||[]).flatMap((p,j)=>{
  const trecho=[p.media,p.page_posts,p.caption,p.text,p.description].find(v=>typeof v==='string'&&v.trim()&&!/^https?:\/\/\S+$/iu.test(v.trim()));
  return trecho?[{id:'P'+(i+1)+'.'+(j+1),canal:s.platform,trecho,alcance:p.reach??p.total_reach,interacoes:p.total_interactions,url:p.url}]:[];
 }));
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
  if(post&&fichas.some(p=>p.numero===par.pauta)&&!referencias.some(x=>x.post===par.post))referencias.push({...post,...par});
  if(referencias.length===2)break;
 }
 for(const x of referencias)nota.push('Referência sugerida para a pauta '+x.pauta+' · '+x.canal+' · “'+x.trecho+'”'+(Number.isFinite(x.alcance)?' · alcance '+x.alcance:'')+(Number.isFinite(x.interacoes)?' · interações '+x.interacoes:''));
 if(!nota.length)nota.push('Relatório consultado. Nenhum indicador ou publicação ficou vinculado às pautas deste calendário.');
 const texto=[['Reportei',periodo].filter(Boolean).join(' · '),...nota].join('\n');
 return {texto,indicadores,referencias,relatorio:r.id,inicio:r.start,fim:r.end,origem:r.state};
}
module.exports={leituraMensal,publicacoes};
