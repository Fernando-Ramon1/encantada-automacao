const fs=require('node:fs'),path=require('node:path'),{readConnector}=require('../conector-leitura.cjs'),sources=require('./fontes.cjs');
const directory=path.join(__dirname,'rodada-dezembro');fs.mkdirSync(directory,{recursive:true});
const clients=require('./clientes.cjs').sort((a,b)=>Number(!!b.dossier)-Number(!!a.dossier)||Number(a.archived)-Number(b.archived));
const month='2026-12',brief='Preparar o mês de dezembro com base nos planejamentos anteriores, nas pautas já cadastradas e nos dados disponíveis. Propor uma distribuição pelas semanas; deixar campanhas, canais, volume e datas sem evidência como propostas para validação.';
function save(file,data){const name=path.join(directory,file);fs.writeFileSync(name+'.tmp',JSON.stringify(data));fs.renameSync(name+'.tmp',name)}
async function run(app){
 const subset=clients.filter(p=>!fs.existsSync(path.join(directory,p.id+'-'+app+'.json')));
 for(let i=0;i<subset.length;i+=6){
 const group=subset.slice(i,i+6);try{await readConnector(app,async call=>{
 for(const p of group){
  try{const r=await sources[app](p,app==='dropbox'?brief:month,call);save(p.id+'-'+app+'.json',{client:p.id,month,at:new Date().toISOString(),...r});console.log(app,p.id,r.sources?.length??r.state??'ok')}
  catch(e){save(p.id+'-'+app+'-erro.json',{error:e.message,at:new Date().toISOString()});console.error(app,p.id,e.message)}
 }
 },1800000)}catch(e){console.error(app,group[0].id,e.message)}
 }
}
if(require.main===module)Promise.all(['dropbox','ekyte','reportei'].map(run)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={directory,month,brief,save};
