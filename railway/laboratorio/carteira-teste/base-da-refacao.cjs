const path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const st=require('./work/multicliente/store.cjs');
function importarBase(db,dir,meta){
 if(!meta.revisa)return null;
 const tabela=meta.tipo==='mensal'?'versions':'pieces';
 const fonte=new DatabaseSync(path.join(path.dirname(dir),meta.revisa,'carteira.sqlite'),{readOnly:true});
 try{
  const versao=st.read(fonte,tabela,meta.cliente,meta.versaoBase);
  if(!versao||versao.packet?.client!==meta.cliente)throw Error('Não foi possível recuperar a versão e o contexto deste cliente.');
  const inserir=db.prepare('INSERT OR IGNORE INTO '+tabela+'(id,client,body) VALUES(?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try{
   const vistos=new Set(),cadeia=[];
   for(let v=versao;v&&!vistos.has(v.id);v=v.parent&&st.read(fonte,tabela,meta.cliente,v.parent)){
    vistos.add(v.id);cadeia.push(v);
   }
   const jobs=tabela==='pieces'?st.list(fonte,'jobs',meta.cliente):[];
   for(const v of cadeia.reverse()){
    const job=jobs.find(j=>j.stories&&(j.piece===v.id||j.piece===v.propostaDeEdicao));
    const filho=job&&st.read(fonte,'pieces',meta.cliente,job.stories);
    const completa=filho?.parent===job?.piece&&filho?require('./entrega-copy.cjs').comStories(v,filho):v;
    inserir.run(v.id,meta.cliente,JSON.stringify(completa));
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  return st.read(db,tabela,meta.cliente,versao.id);
 }finally{fonte.close()}
}
module.exports={importarBase};
