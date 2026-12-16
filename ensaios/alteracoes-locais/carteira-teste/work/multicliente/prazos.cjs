const {randomUUID}=require('node:crypto');
const store=require('./store.cjs');
const {readConnector}=require('../conector-leitura.cjs');
const conectarPrazos=(app,fn)=>readConnector(app,fn,240000,true);
const busy=new Set();
function scope(db,client,id){
 const p=store.profile(client),v=store.read(db,'historical_edits',client,id);
 return escopoDaTroca(p.workspace,v);
}
function escopoDaTroca(workspace,v){
 if(v?.origin!=='eKyte'||!v.previous)throw Error('Selecione uma alteração de prazos de um projeto do eKyte.');
 const project=Number(/^Projeto (\d+)$/.exec(v.source)?.[1]);
 if(!project)throw Error('Projeto sem identificação.');
 const changes=v.rows.flatMap(r=>{
  const old=v.previous.rows.find(t=>t.id===r.id);
  return old&&old.date!==r.date?[{id:Number(r.id),base:old.date,day:r.date}]:[];
 });
 if(changes.length!==2||changes[0].id===changes[1].id||changes[0].day!==changes[1].base||changes[1].day!==changes[0].base||changes.some(t=>!Number.isSafeInteger(t.id)||!/^\d{4}-\d{2}-\d{2}$/.test(t.day)))throw Error('Esta versão não contém uma troca de dois prazos.');
 return {workspace,project,changes};
}
async function inspect(call,s,id){
 const t=await call('get_detailed_task',{taskId:id});
 if(t.id!==id||t.workspaceId!==s.workspace||t.ctcTaskProjectId!==s.project||![10,20].includes(t.situation)||!/^\d{4}-\d{2}-\d{2}T/.test(t.currentDueDate))throw Error('Tarefa #'+id+' sem prazo conferível, encerrada ou fora do projeto selecionado.');
 return {id,title:t.title,live:t.currentDueDate};
}
async function run(route,x,who,connect=conectarPrazos){
 const db=store.open();
 try{return await processar(db,scope(db,x.client,x.version),route,x,who,connect)}finally{db.close()}
}
async function processar(db,s,route,x,who,connect=conectarPrazos){
  if(!['conferir-prazos','confirmar-prazos'].includes(route))throw Error('Operação desconhecida.');
  db.exec('CREATE TABLE IF NOT EXISTS prazo_preview(id TEXT PRIMARY KEY,who TEXT,client TEXT,version TEXT,at INTEGER,state TEXT,body TEXT)');
  if(route==='conferir-prazos'){
   if(busy.has(s.workspace))throw Error('Há uma atualização em andamento. Confira novamente em seguida.');
   const rows=await conferirTroca(s,connect);
   if(rows.some(r=>r.divergente)){
    const anterior=db.prepare("SELECT body,state,at FROM prazo_preview WHERE who=? AND client=? AND version=? AND state IN ('final','confirmando') ORDER BY at DESC LIMIT 1").get(who,x.client,x.version);
    if(anterior?.state==='confirmando'&&Date.now()-anterior.at<600000)throw Error('A confirmação anterior está em andamento. Aguarde a conferência.');
    const parcial=anterior&&JSON.parse(anterior.body);
    for(const r of rows.filter(r=>r.divergente)){
     const p=!parcial?.complete&&parcial?.rows?.find(p=>p.id===r.id&&p.base===r.base&&p.target===r.live&&p.title===r.title);
     if(p?.gravacaoConferida&&p.after===r.live)r.gravacaoConferida=true;
     else if(p?.gravacaoTentada||p?.prazoReconciliado)r.prazoReconciliado=true;
     else throw Error('Um prazo atual diverge da versão de origem. Confira os prazos atuais e prepare a troca novamente.');
     r.prazoOriginal=p.prazoOriginal||p.live;
     r.after=r.live;
    }
   }
   const token=randomUUID();
   db.prepare('INSERT INTO prazo_preview VALUES(?,?,?,?,?,?,?)').run(token,who,x.client,x.version,Date.now(),'aberto',JSON.stringify(rows));
   return {token,rows,project:s.project,workspace:s.workspace};
  }
  const receipt=db.prepare('SELECT * FROM prazo_preview WHERE id=? AND who=? AND client=? AND version=?').get(String(x.token||''),who,x.client,x.version);
  if(!receipt)throw Error('Faça a conferência antes de confirmar.');
  if(receipt.state==='final')return JSON.parse(receipt.body);
  if(Date.now()-receipt.at>600000||receipt.state!=='aberto')throw Error('Faça uma nova conferência ao vivo.');
  if(busy.has(s.workspace))throw Error('Há uma atualização em andamento. Confira novamente em seguida.');
  const rows=JSON.parse(receipt.body);
  busy.add(s.workspace);
  try{
   const claim=db.prepare("UPDATE prazo_preview SET state='confirmando',at=? WHERE id=? AND state='aberto'").run(Date.now(),receipt.id);
   if(!claim.changes)throw Error('Esta conferência já está em processamento.');
   let note='';
   try{
    await connect('ekyte',async call=>{
     for(const r of rows){
      const atual=await inspect(call,s,r.id);
      if(atual.title!==r.title)throw Error('O título da tarefa #'+r.id+' mudou depois da conferência. Confira novamente antes de atualizar.');
      if(atual.live!==r.live)throw Error('O prazo mudou depois da conferência. Confira novamente antes de atualizar.');
     }
     for(const r of rows){
      const fresh=await inspect(call,s,r.id);
      if(fresh.title!==r.title)throw Error('O título da tarefa #'+r.id+' mudou durante a atualização.');
      if(fresh.live!==r.live)throw Error('O prazo mudou durante a atualização.');
      if(r.target===r.live)continue;
      r.gravacaoTentada=true;
      db.prepare("UPDATE prazo_preview SET body=? WHERE id=? AND state='confirmando'").run(JSON.stringify({complete:false,rows}),receipt.id);
      await call('update_task',{taskId:r.id,patchDoc:[JSON.stringify({op:'replace',path:'/currentDueDate',value:r.target})]});
      if((await inspect(call,s,r.id)).live!==r.target)throw Error('O eKyte não confirmou o novo prazo.');
      r.gravacaoConferida=true;r.after=r.target;
      db.prepare("UPDATE prazo_preview SET body=? WHERE id=? AND state='confirmando'").run(JSON.stringify({complete:false,rows}),receipt.id);
     }
    });
   }catch(e){note=e.message}
   const result=await connect('ekyte',async call=>{
    const out=[];
    for(const r of rows){try{
     const atual=await inspect(call,s,r.id);
     out.push({...r,after:atual.live,...(atual.title!==r.title&&{tituloAtual:atual.title})});
    }catch{out.push({...r,after:null})}}
    return out;
   }).catch(()=>rows.map(r=>({...r,after:null})));
   const report={rows:result,note,complete:result.every(r=>(r.gravacaoConferida||r.prazoReconciliado)&&r.after===r.target&&!Object.hasOwn(r,'tituloAtual'))};
   db.prepare("UPDATE prazo_preview SET state='final',body=? WHERE id=?").run(JSON.stringify(report),receipt.id);
   return report;
  }finally{busy.delete(s.workspace)}
}
async function conferirTroca(s,connect=conectarPrazos){
 return connect('ekyte',async call=>{
  const rows=[];for(const change of s.changes){
   const t=await inspect(call,s,change.id);
   rows.push({...change,...t,target:change.day+t.live.slice(10),divergente:t.live.slice(0,10)!==change.base});
  }return rows;
 });
}
module.exports={run,processar,escopoDaTroca,conferirTroca};
