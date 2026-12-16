const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
function novoCiclo(env=process.env,registrar=require('./multicliente/trilha-pedido.cjs').registrar){
 let anterior='',numero=0;
 return function redigir(gerar,prompt,schema,opcoes){
  const dir=env.TRILHA_DO_PEDIDO;
  if(!dir||dir!==env.PILOT_STORE||path.basename(dir)!==env.CICLO_PEDIDO_ID||!env.CICLO_CLIENTE||
     !['copy','roteiro'].includes(env.CICLO_TIPO)||!schema?.properties)return gerar();
  const fontes=path.join(dir,'fontes-consultadas.json');
  if(!fs.existsSync(fontes))return gerar();
  const contexto=['CICLO_PEDIDO_ID','CICLO_CLIENTE','CICLO_TIPO','DELEGACAO_EDITORIAL','FUNCIONARIO_EDITORIAL',
   'ORIENTACOES_REDACAO','RESERVA_EDITORIAL','RAILWAY_DEPLOYMENT_ID'].map(k=>env[k]);
  const chave=hash(JSON.stringify([1,++numero,anterior,contexto,hash(fs.readFileSync(fontes)),
   hash(fs.readFileSync(path.join(dir,'pedido.json'))),prompt,schema,opcoes]));
  const arquivo=path.join(dir,'redacao-'+chave+'.json');
  function recuperar(){
   const {texto,digest}=JSON.parse(fs.readFileSync(arquivo,'utf8'));
   if(hash(chave+JSON.stringify(texto))!==digest||!valido(texto))throw Error('Registro de redação inválido. Revise o pedido antes de retomar.');
   anterior=digest;
   registrar('Executor','Retomou o texto da Redação já produzido para este pedido',{Etapa:numero,Registro:chave});
   return texto;
  }
  function valido(t){return t&&typeof t==='object'&&!Array.isArray(t)&&(schema.required||Object.keys(schema.properties)).every(k=>Object.hasOwn(t,k))}
  if(fs.existsSync(arquivo))return recuperar();
  const texto=gerar();
  anterior=hash(chave+JSON.stringify(texto));
  if(!valido(texto))return texto;
  const tmp=arquivo+'.'+randomUUID()+'.tmp';
  try{
   fs.writeFileSync(tmp,JSON.stringify({texto,digest:anterior}),{mode:0o600,flag:'wx'});
   try{fs.linkSync(tmp,arquivo)}catch(e){if(e.code==='EEXIST')return recuperar();throw e}
  }finally{fs.rmSync(tmp,{force:true})}
  return texto;
 };
}
module.exports={novoCiclo,retomar:novoCiclo()};
