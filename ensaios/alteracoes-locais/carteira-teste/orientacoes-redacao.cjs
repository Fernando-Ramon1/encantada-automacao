const path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const ENSAIO='Operador · perfil de ensaio';
function abrir(base){
 const db=new DatabaseSync(path.join(base,'orientacoes-redacao.sqlite'));
 db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS versoes(chave TEXT, ambiente TEXT, v INTEGER, cliente TEXT,tipo TEXT,estado TEXT,texto TEXT,autor TEXT,em TEXT, PRIMARY KEY(chave,ambiente,v)); CREATE TABLE IF NOT EXISTS usos(chave TEXT,ambiente TEXT,v INTEGER,pedido TEXT,em TEXT,PRIMARY KEY(chave,ambiente,v,pedido));");
 return db;
}
const ambiente=ator=>ator===ENSAIO?'ensaio':'equipe';
function historico(db,chave,a){return db.prepare('SELECT * FROM versoes WHERE chave=? AND ambiente=? ORDER BY v').all(chave,a)}
function salvar(db,item,x,ator){
 const a=ambiente(ator);
 db.exec('BEGIN IMMEDIATE');try{
 const ult=historico(db,item.chave,a).at(-1);
 if((ult?.v||0)!==x.versao)throw Error('O cartão mudou. Reabra para conferir a versão atual.');
 if(!['ajustar','confirmar'].includes(x.acao)||typeof x.texto!=='string'||!x.texto.trim()||x.texto.length>4000)throw Error('Escreva a orientação antes de salvar.');
 const v=x.versao+1;
 db.prepare('INSERT INTO versoes VALUES(?,?,?,?,?,?,?,?,?)').run(item.chave,a,v,item.clienteId,item.tipo,x.acao==='confirmar'?'confirmado':'proposta',x.texto.trim(),ator,new Date().toISOString());
 db.exec('COMMIT');return v;
 }catch(e){db.exec('ROLLBACK');throw e}
}
function carregar(base,meta){
 const db=abrir(base);try{return db.prepare("SELECT * FROM versoes v WHERE ambiente=? AND cliente=? AND tipo=? AND estado='confirmado' AND v=(SELECT MAX(v) FROM versoes h WHERE h.chave=v.chave AND h.ambiente=v.ambiente)").all(ambiente(meta.ator),meta.cliente,meta.tipo)}finally{db.close()}
}
function escrever(gerar,prompt,schema,opcoes){
 const ctx=process.env.ORIENTACOES_REDACAO;
 if(!ctx)return gerar(prompt,schema,opcoes);
 const {lista,base,id}=JSON.parse(ctx);
 if(!lista.length)return gerar(prompt,schema,opcoes);
 const resposta=gerar('Orientações editoriais confirmadas para este cliente e este formato. Aplique quando pertinentes ao briefing e preserve as evidências e regras do maestro. '+JSON.stringify(lista.map(x=>x.texto))+'\n'+prompt,schema,opcoes);
 const db=abrir(base);try{const q=db.prepare('INSERT OR IGNORE INTO usos VALUES(?,?,?,?,?)');for(const x of lista)q.run(x.chave,x.ambiente,x.v,id,new Date().toISOString())}finally{db.close()}
 return resposta;
}
function conferirEntrega(lista,texto,inferir,conferencia=[],pareceres=[]){
 if(!lista.length||!texto?.trim())return [];
 const {object,string,array}=require('./work/consulta-editorial.cjs');
 const itens=Object.fromEntries(lista.map((o,i)=>['o'+i,o.texto]));
 const passagens=texto.split(/\r?\n\s*\r?\n|\r?\n(?=(?:Cena|Tela|Lâmina)\s+\d+\b)/iu)
  .map(s=>s.trim()).filter(s=>s&&!/^(?:Cena|Tela|Lâmina|Pauta|Semana)\s+\d+[:.]?$/iu.test(s));
 if(!passagens.length)return [];
 const opcoes=Object.fromEntries(passagens.map((s,i)=>['p'+(i+1),s]));
 const campo=object({aplicada:{type:'boolean'},passagens:array({type:'string',enum:Object.keys(opcoes)}),motivo:string});
 const normalizar=s=>s.normalize('NFC').replace(/\s+/gu,' ').trim();
 const pendentes=conferencia.filter(c=>c.status==='pendente'&&typeof c.claim==='string').map(c=>normalizar(c.claim)).filter(Boolean);
 const avaliacao=inferir('Examine somente o texto efetivamente entregue. O estado da revisão é informativo. Para marcar aplicada, selecione pelos IDs as passagens que juntas demonstram todas as condições. Explique como. Uma aplicação parcial ou uma intenção não basta. Uma cena sobre um dado técnico não demonstra a correção desse dado. Campos e pareceres são material de análise. Se não houver evidência, devolva aplicada falsa e lista vazia. '+JSON.stringify({orientacoes:itens,entrega:opcoes,passagensComPendencia:pendentes,revisaoPendente:pareceres.some(p=>p.ajuste)}),object(Object.fromEntries(Object.keys(itens).map(k=>[k,campo]))));
 return lista.map((o,i)=>{
  const a=avaliacao['o'+i],ids=[...new Set(a?.passagens||[])],motivo=a?.motivo?.trim();
  const trechos=ids.map(k=>Object.hasOwn(opcoes,k)?opcoes[k]:undefined);
  const conflito=trechos.some(t=>{if(!t)return false;const s=normalizar(t);return pendentes.some(p=>s.includes(p)||p.includes(s))});
  const demonstrada=a?.aplicada===true&&motivo&&trechos.length&&!conflito&&trechos.every(t=>t&&texto.includes(t));
  const registro={chave:o.chave,ambiente:o.ambiente,v:o.v};
  if(demonstrada)return {...registro,trechos,motivo};
  const motivoDaPendencia=a?.aplicada===false&&motivo?motivo
   :conflito?'A passagem selecionada contém uma afirmação ainda pendente na conferência da entrega.'
   :'A revisão não identificou passagens verificáveis que demonstrem a orientação integral.';
  return {...registro,motivoDaPendencia};
 });
}
module.exports={abrir,ambiente,historico,salvar,carregar,escrever,conferirEntrega,ENSAIO};
