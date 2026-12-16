const fs=require('node:fs'),path=require('node:path');
const {catalog}=require('./work/multicliente/historico.cjs');
const {hash,gravar}=require('./historico-equipe.cjs');
const {profile}=require('./work/multicliente/store.cjs');
const fontes=require('./work/multicliente/fontes.cjs');
const {readConnector}=require('./work/conector-leitura.cjs');
const emCurso=new Map();
function pastaDoCliente(raiz,cliente){return path.join(raiz,'.fontes-planejamento',profile(cliente).id)}
function localizar(raiz,cliente,id){
 if(!/^consulta-[a-f0-9]{64}$/.test(id))return null;
 const arq=path.join(pastaDoCliente(raiz,cliente),id+'.json');if(!fs.existsSync(arq))return null;
 const r=JSON.parse(fs.readFileSync(arq));
 return r.cliente===cliente&&'consulta-'+hash([cliente,r.plano])===id?r.plano:null;
}
function consultar(raiz,cliente,mes,conectar=readConnector){
 const p=profile(cliente),pasta=pastaDoCliente(raiz,cliente),indice='consulta-'+mes+'.json';
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes))throw Error('Mês inválido');
 const arquivo=path.join(pasta,indice);
 if(fs.existsSync(arquivo)){
  const r=JSON.parse(fs.readFileSync(arquivo));const idade=Date.now()-Date.parse(r.em);
  if(r.cliente===cliente&&r.mes===mes&&idade>=0&&idade<(r.incompleta?60000:900000))return Promise.resolve(r);
 }
 if(emCurso.has(arquivo))return emCurso.get(arquivo);
 const tarefa=(async()=>{
  const nomes=['dropbox','ekyte'];
  const respostas=await Promise.allSettled([conectar('dropbox',async call=>{
   const {documentos,planos}=await require('./cronogramas-coletados.cjs').consultarComDocumentos(p,call,()=>fontes.dropbox(p,'planejamento calendário editorial '+mes,call));
   return {...documentos,cronogramas:planos};
  }),conectar('ekyte',call=>fontes.ekyte(p,mes,call))]);
  const em=new Date().toISOString(),pacote={},estados={};let incompleta=false;
  for(const [i,r] of respostas.entries()){
   const nome=nomes[i],dados=r.status==='fulfilled'?r.value:{state:'Consulta indisponível'};
   if(r.status==='rejected'||dados.incompleta)incompleta=true;
   pacote[nome]={...dados,client:cliente,at:em};estados[nome]=dados.state;
  }
  fs.mkdirSync(pasta,{recursive:true});const planos=[];
  for(const plano of [...catalog(cliente,pacote),...(pacote.dropbox.cronogramas||[])]){
   plano.at??=em;
   plano.estadoFonte=plano.origin==='eKyte'?estados.ekyte:estados.dropbox;
   const id='consulta-'+hash([cliente,plano]);gravar(pasta,id+'.json',{cliente,plano});planos.push(id);
  }
  const r={cliente,mes,em,incompleta,estados,planos};gravar(pasta,indice,r);return r;
 })().finally(()=>emCurso.delete(arquivo));
 emCurso.set(arquivo,tarefa);return tarefa;
}
module.exports={localizar,consultar};
