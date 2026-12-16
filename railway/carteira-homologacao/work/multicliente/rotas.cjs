const path=require('path'),{spawn}=require('child_process'),fs=require('fs'),s=require('./store.cjs');
const directory=path.join(__dirname,'rodada-dezembro');
const active=new Set();
function comparison(id){try{return JSON.parse(fs.readFileSync(path.join(directory,id+'-enfoques.json'),'utf8'))}catch{return null}}
function sourcesFor(id){return Object.fromEntries(['dropbox','ekyte','reportei'].map(n=>{let v;try{v=JSON.parse(fs.readFileSync(path.join(directory,id+'-'+n+'.json')));if(n==='dropbox')v=require('./escopo.cjs').scoped(s.profile(id),v)}catch{}return [n,v||null]}))}
function start(id){
 if(active.has(id))return;active.add(id);
 const child=spawn(process.execPath,[path.join(__dirname,'worker.cjs'),id],{windowsHide:true,stdio:'ignore'});
 child.on('error',()=>active.delete(id));child.on('exit',()=>active.delete(id));
}
async function route(req,url,x,who){
 const db=s.open();try{
 if(url.pathname==='/api/carteira/clientes'&&req.method==='GET')return s.clients.map(p=>{const d=sourcesFor(p.id);return {...p,documentos:d.dropbox?.sources?.length??null}});
 const id=req.method==='GET'?url.searchParams.get('cliente'):x.client;
 s.profile(id);
 if(url.pathname==='/api/carteira/avulsa'&&req.method==='POST'){const j=require('./avulsa.cjs').queue(db,x,who);start(j.id);return {id:j.id}}
 if(url.pathname==='/api/carteira/avulsa'&&req.method==='GET'){
 const piece=s.read(db,'pieces',id,url.searchParams.get('id')||'');if(!piece)throw Error('Peça indisponível neste cliente.');return piece;
 }
 if(req.method==='GET'&&url.pathname==='/api/carteira/cliente'){
  const pair=comparison(id);
  const versions=s.list(db,'versions',id).map(v=>{
   let historica=false;try{require('./editor.cjs').verify(v.plan,v.packet)}catch{historica=true}
   return {id:v.id,parent:v.parent,month:v.month,project:v.project,at:v.at,test:v.test,request:v.request,historica,alternativa:pair?.alternativa===v.id};
  });
  const jobs=db.prepare('SELECT state,body FROM jobs WHERE client=? ORDER BY rowid DESC LIMIT 16').all(id).map(r=>{const {historicalBase,...job}=JSON.parse(r.body);return {state:r.state,...job}});
  return {historicos:require('./historico.cjs').list(db,id),versions,jobs:jobs.filter(j=>j.kind!=='avulsa'),avulsas:s.list(db,'pieces',id).map(({id,titulo,kind,parent,test})=>({id,titulo,kind,parent,test})),avulsaJobs:jobs.filter(j=>j.kind==='avulsa'),feedback:s.list(db,'feedback',id),sources:sourcesFor(id)};
 }
 if(req.method==='GET'&&url.pathname==='/api/carteira/versao'){
  const v=s.read(db,'versions',id,url.searchParams.get('id')||'');if(!v){const item=require('./historico.cjs').get(db,id,url.searchParams.get('id'));if(item)return {...item,historical:true};throw Error('Versão indisponível neste cliente')}if(!Array.isArray(v.audit?.ritmoMensal))v.audit={...v.audit,ritmoMensal:require('./ritmo-mensal.cjs').monthlyPatterns(v.plan.pecas)};v.conferenciaTarefas=require('./editor.cjs').reconcile(v.plan,v.packet);const pair=comparison(id);if(pair?.alternativa===v.id){v.comparacaoDeEnfoque=pair.resultados||[];v.ordemComparacao=require('./comparar-enfoques.cjs').order(pair.base)};try{require('./editor.cjs').verify(v.plan,v.packet)}catch(e){v.alertaRevisao='Versão histórica preservada. A conferência atual encontrou a seguinte pendência. '+e.message}return v;
 }
 if(req.method==='POST'&&url.pathname==='/api/carteira/pedidos'){const j=s.queue(db,x,who,{test:x.ensaio===true,replay:false});start(j.id);return {id:j.id}}
 if(req.method==='POST'&&url.pathname==='/api/carteira/revisao-manual'){
  const previous=s.read(db,'versions',id,x.version),piece=previous?.plan.pecas.find(z=>z.numero===x.numero);
  if(!piece||!['copy','roteiro','imagem'].includes(x.campo))throw Error('Selecione a versão, pauta e campo.');
  if(typeof x.texto!=='string'||!x.texto.trim()||x.texto.length>20000||x.texto===piece[x.campo]||typeof x.motivo!=='string'||!x.motivo.trim()||x.motivo.length>3000)throw Error('Altere o texto e registre o motivo da revisão.');
  const plan={...previous.plan,pecas:previous.plan.pecas.map(z=>z.numero===x.numero?{...z,[x.campo]:x.texto}:z)};
  require('./editor.cjs').verify(plan,previous.packet);
  const version=s.create(db,'versions',id,{plan,packet:previous.packet,month:previous.month,project:previous.project,test:previous.test,
   author:who,manual:true,parent:previous.id,request:'Revisão humana da pauta '+x.numero+' · '+x.campo,response:x.motivo.trim(),changed:[x.numero],
   audit:{comparacoes:[],limites:'Texto alterado pela equipe. A comparação de repetição desta versão está pendente.'}});
  return {id:version.id};
 }
 if(req.method==='POST'&&url.pathname==='/api/carteira/parecer')return s.review(db,x,who);
 if(req.method==='POST'&&url.pathname==='/api/carteira/derivar'){
  const v=s.read(db,'versions',id,x.version),f=s.read(db,'feedback',id,x.from);
  if(!v||!f||f.version!==v.id||f.kind!=='parecer')throw Error('Selecione o parecer humano desta versão.');
  const candidate=await new Promise((resolve,reject)=>{
   const child=require('child_process').execFile(process.execPath,[path.join(__dirname,'derivar.cjs')],{windowsHide:true,timeout:310000},(err,out)=>{if(err)return reject(Error('Derivação indisponível. O parecer original está salvo.'));try{resolve(JSON.parse(out))}catch{reject(Error('Resposta de derivação inválida'))}});
   child.stdin.end(JSON.stringify({parecer:f.text,cliente:s.profile(id).name,projeto:v.project,pedido:v.request,pecas:v.plan.pecas.map(p=>({numero:p.numero,titulo:p.titulo,fontes:p.fontes})),fontes:v.packet.dropbox.sources.map(d=>({arquivo:d.title,revisao:d.rev,cobertura:d.cobertura}))}));
  });
  if(!candidate.regra)return {semRegra:true,text:candidate.limites};
  return s.create(db,'feedback',id,{kind:'proposta',author:'IA',solicitadoPor:who,test:v.test,scope:f.scope,project:v.project,version:v.id,from:f.id,text:candidate.regra,citacao:candidate.citacao,limites:candidate.limites,contexto:candidate.contexto});
 }
 if(req.method==='POST'&&['/api/carteira/preparar-envio','/api/carteira/enviar'].includes(url.pathname)){
  const v=s.read(db,'versions',id,x.version);if(!v||x.destino!==150346)throw Error('Envio permitido apenas para a versão escolhida no APM — Teste Técnico.');
  const helper=require('./envio.cjs');
  if(url.pathname.endsWith('/preparar-envio'))return helper.prepare(v);
  return await helper.send(v,process.env.PILOT_STORE||'/data',x.tipos||{});
 }
 throw Error('Operação desconhecida.');
 }finally{db.close()}
}
module.exports={route};
