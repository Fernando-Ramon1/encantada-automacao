const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const clients=require('./clientes.cjs');
const root=()=>process.env.PILOT_STORE||'/data';
function open(){
 const db=new DatabaseSync(path.join(root(),'carteira.sqlite'));db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS historical_edits(id TEXT PRIMARY KEY, client TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, client TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, client TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, client TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY, client TEXT NOT NULL, body TEXT NOT NULL);');return db;
}
function read(db,table,client,id){const row=db.prepare('SELECT body FROM '+table+' WHERE client=? AND id=?').get(client,id);return row&&JSON.parse(row.body)}
function list(db,table,client){return db.prepare('SELECT body FROM '+table+' WHERE client=? ORDER BY rowid DESC').all(client).map(r=>JSON.parse(r.body))}
function create(db,table,client,record){const r={...record,client,id:randomUUID(),at:new Date().toISOString()};if(table==='jobs')db.prepare('INSERT INTO jobs VALUES(?,?,?,?)').run(r.id,client,'aguardando',JSON.stringify(r));else db.prepare('INSERT INTO '+table+' VALUES(?,?,?)').run(r.id,client,JSON.stringify(r));return r}
function profile(id){const p=clients.find(p=>p.id===id);if(!p)throw Error('Cliente desconhecido');return p}
function queue(db,x,who,{test=false,replay=test}={}){
 profile(x.client);const parent=x.parent?read(db,'versions',x.client,x.parent):null;
 if(x.parent&&!parent)throw Error('A versão não pertence a este cliente.');
 const month=parent?.month||x.month;if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)||typeof x.request!=='string'||!x.request.trim()||x.request.length>16000)throw Error('Informe o mês e o pedido.');
 if(parent&&x.project&&String(x.project)!==parent.project)throw Error('A versão pertence a outro projeto.');
 const project=parent?.project||String(x.project||'');
 if(project&&!/^\d+$/.test(project))throw Error('Projeto inválido.');
 return create(db,'jobs',x.client,{month,project,parent:parent?.id,request:x.request,who,test:parent?.test??test,replay});
}
function activeRules(history){
 const retired=new Set(history.filter(r=>r.kind==='retirar').map(r=>r.from));
 return history.filter(r=>r.kind==='confirmar'&&!retired.has(r.id));
}
function review(db,x,who){
 const v=read(db,'versions',x.client,x.version);if(!v||!x.comment?.trim())throw Error('Parecer ou versão ausente.');
 if(x.kind==='retirar'){
  const rule=read(db,'feedback',x.client,x.from);
  if(who!=='fernando'||rule?.kind!=='confirmar'||rule.version!==v.id)throw Error('Selecione a regra confirmada desta versão como supervisão.');
  if(list(db,'feedback',x.client).some(r=>r.kind==='retirar'&&r.from===rule.id))throw Error('Retirada já registrada.');
  return create(db,'feedback',x.client,{kind:'retirar',version:v.id,project:rule.project,scope:rule.scope,test:v.test,from:rule.id,text:x.comment.trim(),author:who});
 }
 if(x.kind==='confirmar'){
  const prior=read(db,'feedback',x.client,x.from);if(!prior||prior.kind!=='proposta'||prior.version!==v.id||who!=='fernando')throw Error('Confirmação exige proposta desta versão e supervisão.');
 }
 if(!['parecer','proposta','confirmar'].includes(x.kind))throw Error('Tipo de parecer inválido');
 if(x.kind==='proposta'){const prior=read(db,'feedback',x.client,x.from);if(!prior||prior.kind!=='parecer'||prior.version!==v.id)throw Error('Vincule a proposta ao parecer original.')}
 return create(db,'feedback',x.client,{kind:x.kind,version:v.id,project:v.project,scope:x.scope==='cliente'?'cliente':'projeto',test:v.test,from:x.from||null,text:x.comment.trim(),author:who});
}
module.exports={open,profile,read,list,create,queue,review,activeRules,clients};
