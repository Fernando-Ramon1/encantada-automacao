const {randomUUID}=require('node:crypto');
const store=require('./store.cjs');
const {readConnector}=require('../conector-leitura.cjs');
const busy=new Set();
function scope(db,client,id){
 const p=store.profile(client),v=store.read(db,'historical_edits',client,id);
 if(v?.origin!=='eKyte'||!v.previous)throw Error('Selecione uma alteração de prazos de um projeto do eKyte.');
 const project=Number(/^Projeto (\d+)$/.exec(v.source)?.[1]);
 if(!project)throw Error('Projeto sem identificação.');
 const changes=v.rows.flatMap(r=>{
  const old=v.previous.rows.find(t=>t.id===r.id);
  return old&&old.date!==r.date?[{id:Number(r.id),base:old.date,day:r.date}]:[];
 });
 if(changes.length!==2||changes[0].id===changes[1].id||changes[0].day!==changes[1].base||changes[1].day!==changes[0].base||changes.some(t=>!Number.isSafeInteger(t.id)||!/^\d{4}-\d{2}-\d{2}$/.test(t.day)))throw Error('Esta versão não contém uma troca de dois prazos.');
 return {workspace:p.workspace,project,changes};
}
async function inspect(call,s,id){
 const t=await call('get_detailed_task',{taskId:id});
 if(t.id!==id||t.workspaceId!==s.workspace||t.ctcTaskProjectId!==s.project||![10,20].includes(t.situation)||!/^\d{4}-\d{2}-\d{2}T/.test(t.currentDueDate))throw Error('Tarefa #'+id+' sem prazo conferível, encerrada ou fora do projeto selecionado.');
 return {id,title:t.title,live:t.currentDueDate};
}
async function run(route,x,who,connect=readConnector){
 const db=store.open();
 try{
  db.exec('CREATE TABLE IF NOT EXISTS prazo_preview(id TEXT PRIMARY KEY,who TEXT,client TEXT,version TEXT,at INTEGER,state TEXT,body TEXT)');
  const s=scope(db,x.client,x.version);
  if(route==='conferir-prazos'){
   const rows=await connect('ekyte',async call=>{
    const rows=[];for(const change of s.changes){
     const t=await inspect(call,s,change.id);
     rows.push({...change,...t,target:change.day+t.live.slice(10)});
    }return rows;
   });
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
   db.prepare("UPDATE prazo_preview SET state='confirmando' WHERE id=?").run(receipt.id);
   let note='';
   try{
    await connect('ekyte',async call=>{
     for(const r of rows)if((await inspect(call,s,r.id)).live!==r.live)throw Error('O prazo mudou depois da conferência. Confira novamente antes de atualizar.');
     for(const r of rows){
      const fresh=await inspect(call,s,r.id);
      if(fresh.live!==r.live)throw Error('O prazo mudou durante a atualização.');
      if(r.target===r.live)continue;
      await call('update_task',{taskId:r.id,patchDoc:[JSON.stringify({op:'replace',path:'/currentDueDate',value:r.target})]});
      if((await inspect(call,s,r.id)).live!==r.target)throw Error('O eKyte não confirmou o novo prazo.');
     }
    });
   }catch(e){note=e.message}
   const result=await connect('ekyte',async call=>{
    const out=[];
    for(const r of rows){try{out.push({...r,after:(await inspect(call,s,r.id)).live})}catch{out.push({...r,after:null})}}
    return out;
   }).catch(()=>rows.map(r=>({...r,after:null})));
   const report={rows:result,note,complete:result.every(r=>r.after===r.target)};
   db.prepare("UPDATE prazo_preview SET state='final',body=? WHERE id=?").run(JSON.stringify(report),receipt.id);
   return report;
  }finally{busy.delete(s.workspace)}
 }finally{db.close()}
}
module.exports={run};
