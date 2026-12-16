const fs=require('node:fs'),path=require('node:path');
const casos=require('./casos.json');
const dir='/data/ciclo-privado-v2';
fs.mkdirSync(dir,{recursive:true});
process.env.PILOT_STORE=path.join(dir,'banco-ensaio');
fs.mkdirSync(process.env.PILOT_STORE,{recursive:true});
const modulo=n=>require('./work/multicliente/'+n+'.cjs');
const st=modulo('store'),av=modulo('avulsa'),worker=modulo('worker'),fontes=modulo('fontes');
const escrever=(nome,obj)=>{const arq=path.join(dir,nome+'.json');fs.writeFileSync(arq+'.tmp',JSON.stringify(obj));fs.renameSync(arq+'.tmp',arq)};
const fonte=(p,m,b)=>fontes.collect(p,m,b,true);
function versaoEditorial(){
 const hash=require('node:crypto').createHash('sha256');
 function incluir(pasta){
  for(const item of fs.readdirSync(pasta,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const f=path.join(pasta,item.name);
   if(item.isDirectory())incluir(f);
   else if(/\.(cjs|mjs|json)$/.test(item.name))hash.update(path.relative(__dirname,f)).update('\0').update(fs.readFileSync(f)).update('\0');
  }
 }
 incluir(path.join(__dirname,'work'));hash.update(fs.readFileSync(path.join(__dirname,'infer.mjs')));
 return hash.digest('hex');
}
async function executar(c,tipo){
 const db=st.open(),p=st.profile(c.id),at=new Date().toISOString();
 const request=c[tipo];let j;process.env.CICLO_CLIENTE=c.id;process.env.CICLO_TIPO=tipo;
 function identificar(id){
  process.env.CICLO_PEDIDO_ID=id;
  const f=path.join(dir,'atual.json');if(!fs.existsSync(f))return;
  const atual=JSON.parse(fs.readFileSync(f));
  if(atual.cliente===c.cliente&&atual.tipo===tipo&&atual.job!==id)escrever('atual',{...atual,job:id});
 }
 try{
  const existente=st.list(db,'jobs',c.id).find(r=>r.test && r.request===request && !r.parent);
  if(existente){j=existente;identificar(j.id);if(!j.version&&!j.piece){
   if(tipo==='mensal'){
    db.prepare("UPDATE jobs SET state='aguardando' WHERE id=? AND state IN ('em execução','pendente')").run(j.id);
    process.env.CICLO_PEDIDO_ID=j.id;await worker.run(j.id,fonte);
   }else{await av.execute(db,{...j,recuperacao:true},p,fonte)}
  }}else if(tipo==='mensal'){
   j=st.queue(db,{client:c.id,month:c.mes,request},'Operador de ensaio',{test:true,replay:false});
   identificar(j.id);
   await worker.run(j.id,fonte);
  }else{
   j=av.queue(db,{client:c.id,kind:'copy',request,ensaio:true},'Operador de ensaio');
   identificar(j.id);await av.execute(db,{...j,recuperacao:true},p,fonte);
  }
  const fim=st.read(db,'jobs',c.id,j.id);
  const v=st.read(db,tipo==='mensal'?'versions':'pieces',c.id,fim.version||fim.piece);
  if(!v)throw Error('O executor encerrou sem entregar versão');
  return {cliente:c.cliente,client:c.id,projeto:v.project||null,caso:tipo,pedido:request,autor:j.who,inicio:at,fim:new Date(),estado:'entregue para avaliação',id:j.id,versao:v,origem:'Banco de ensaio, fontes do acervo fixadas para comparação'};
 }catch(err){return {cliente:c.cliente,client:c.id,caso:tipo,pedido:request,autor:'Operador de ensaio',inicio:at,fim:new Date(),estado:'falhou',motivo:err.message,detalhe:err.stack?.split('\n').slice(1,3),id:j?.id}}finally{db.close()}
}
(async()=>{
 if(process.argv[2]==='--caso'){const c=casos.find(c=>c.id===process.argv[3]),tipo=process.argv[4];if(!c||!['copy','mensal'].includes(tipo))throw Error('Caso desconhecido');
 const nome=c.id+'-'+tipo,recibo=path.join(dir,nome+'.json');
 const {DatabaseSync}=require('node:sqlite'),reserva=new DatabaseSync(path.join(dir,'reserva-'+nome+'.sqlite'));
 try{
  for(;;){try{reserva.exec('BEGIN IMMEDIATE');break}catch(e){if(e.errcode!==5&&e.errcode!==6)throw e;await new Promise(r=>setTimeout(r,1000))}}
  if(fs.existsSync(recibo)){
   const anterior=JSON.parse(fs.readFileSync(recibo));
   if(process.env.CICLO_RETESTAR!=='1'||anterior.estado!=='falhou')return;
  }
 const inicio=versaoEditorial(),r=await executar(c,tipo),fim=versaoEditorial();
 r.versaoDoFluxo=inicio;r.execucaoComparavel=inicio===fim;r.revisaoFinal=fim;r.deploy=process.env.RAILWAY_DEPLOYMENT_ID;escrever(nome,r);
 }finally{reserva.close()}return}
 for(const c of casos){for(const tipo of ['copy','mensal']){const nome=c.id+'-'+tipo;const file=path.join(dir,nome+'.json');if(fs.existsSync(file)){const anterior=JSON.parse(fs.readFileSync(file));if(process.env.CICLO_RETESTAR!=='1'||anterior.estado!=='falhou')continue;const salvos=path.join(dir,'primeiras-tentativas');fs.mkdirSync(salvos,{recursive:true});const original=path.join(salvos,nome+'.json');if(fs.existsSync(original)){if(!fs.readFileSync(original).equals(fs.readFileSync(file)))continue}else{fs.copyFileSync(file,original)}}escrever('atual',{cliente:c.cliente,tipo,inicio:new Date(),pid:process.pid});const concluido=require('child_process').spawnSync(process.execPath,[__filename,'--caso',c.id,tipo],{stdio:'inherit'});if(concluido.status!==0)throw Error('Interrupção do executor do caso '+nome)}}escrever('atual',{estado:'terminado',em:new Date()})})().catch(e=>{escrever('atual',{estado:'interrompido',motivo:e.message});process.exitCode=1});
