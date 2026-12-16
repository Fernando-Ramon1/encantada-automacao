const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
const dest=path.join(process.env.PILOT_STORE,'carteira.sqlite');
if(!fs.existsSync(dest)){fs.copyFileSync('seed.sqlite',dest+'.import');fs.renameSync(dest+'.import',dest)}
const st=require('./work/multicliente/store.cjs'),route=require('./work/multicliente/rotas.cjs').route;
let running=false;
function settleInterrupted(db,id,reason,retry){
 const row=db.prepare("SELECT body FROM jobs WHERE id=? AND state IN ('aguardando','em execução')").get(id);
 if(!row)return;
 const job=JSON.parse(row.body);
 const recover=retry&&!job.recuperacao;
 if(recover)job.recuperacao=reason;
 else job.error=reason+' Nenhuma entrega foi gravada.';
 db.prepare("UPDATE jobs SET state=?,body=? WHERE id=? AND state IN ('em execução','aguardando')").run(recover?'aguardando':'pendente',JSON.stringify(job),id);
}
function kick(){
 if(running)return;
 const db=st.open();let row;
 try{row=db.prepare("SELECT id FROM jobs WHERE state='aguardando' ORDER BY rowid LIMIT 1").get()}finally{db.close()}
 if(!row)return;
 running=true;
 console.log('Railway executor',row.id);
 const child=spawn(process.execPath,[path.join(__dirname,'work/multicliente/worker.cjs'),row.id],{stdio:'inherit'});
 let reason='';
 child.once('error',()=>{reason='Não foi possível iniciar o executor.'});
 child.once('close',(code,signal)=>{
  const db=st.open();
  try{settleInterrupted(db,row.id,reason||'Executor encerrado sem finalizar o pedido ('+(signal||code)+').',true)}
  finally{db.close();running=false;kick()}
 });
}
const initial=st.open();
try{
 for(const row of initial.prepare("SELECT id FROM jobs WHERE state='em execução'").all())
  settleInterrupted(initial,row.id,'O executor foi interrompido antes da conclusão.',false);
}finally{initial.close()}
kick();
async function handle(j){
 const u=new URL(j.url,'http://localhost'),name=u.pathname.replace('/api/carteira/','');
 if(!['fernando','homologacao','aline','bia'].includes(j.who)||u.pathname!=='/api/carteira/'+name)throw Error('Acesso inválido');
 if(j.method==='GET'&&['clientes','cliente','versao','avulsa'].includes(name))return route({method:'GET'},u,{},j.who);
 if(j.method==='POST'&&['conferir-prazos','confirmar-prazos'].includes(name)){
  try{return await require('./work/multicliente/prazos.cjs').run(name,j.body,j.who)}
  catch(e){return {failure:e.message}}
 }
 if(j.method!=='POST'||!['pedidos','avulsa'].includes(name))throw Error('Operação indisponível na homologação');
 const x=j.body,db=st.open();let job;
 try{db.exec('BEGIN IMMEDIATE');db.exec('CREATE TABLE IF NOT EXISTS submissions(fingerprint TEXT PRIMARY KEY,id TEXT,at INTEGER)');
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify([process.env.RAILWAY_DEPLOYMENT_ID||"homologacao",j.who,name,x.client,x.kind,x.month,x.project,x.parent,x.request])).digest('hex');
 const old=db.prepare('SELECT id FROM submissions WHERE fingerprint=? AND at>?').get(fingerprint,Date.now()-600000);
 if(old){job=old}else{if(name==='pedidos'&&x.historical){
  if(typeof x.request!=='string'||!x.request.trim()||x.request.length>16000)throw Error('Pedido inválido.');
  const base=require('./work/multicliente/historico.cjs').get(db,x.client,x.parent);
  if(!base)throw Error('Fonte indisponível neste cliente.');
  const {previous,...historicalBase}=base;
  job=st.create(db,'jobs',x.client,{kind:'historico',parent:base.id,request:x.request,who:j.who,historicalBase});
 }else job=name==='avulsa'?require('./work/multicliente/avulsa.cjs').queue(db,{...x,ensaio:true},j.who):st.queue(db,x,j.who,{test:true,replay:false});db.prepare('INSERT OR REPLACE INTO submissions VALUES(?,?,?)').run(fingerprint,job.id,Date.now())}
 db.exec('COMMIT');
 kick();
 return {id:job.id}
 }finally{db.close()}
}

module.exports={handle};
