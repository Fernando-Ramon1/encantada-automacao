import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export function versaoParaConferir(meta){
 const r=meta.resultado;
 if(!['copy','roteiro','mensal'].includes(meta.tipo)||!r?.texto?.trim()||!r.versao||['Interrompido','Aguardando informação'].includes(r.estado))return null;
 return createHash('sha256').update(JSON.stringify([r.versao,r.titulo,r.texto,r.estado,r.calendario,r.pendencias,r.fontes])).digest('hex');
}
const arquivo=dir=>path.join(dir,'conferencias-humanas.sqlite');
export function conferencias(dir,incluirTexto=false){
 if(!fs.existsSync(arquivo(dir)))return [];
 const db=new DatabaseSync(arquivo(dir),{readOnly:true});
 try{return db.prepare('SELECT versao, hash, autor, em, nota'+(incluirTexto?', texto':'')+' FROM conferencias ORDER BY rowid').all()}finally{db.close()}
}
export function registrarConferencia(dir,meta,ator,pedido){
 if(meta.ator!==ator)throw Error('Somente a pessoa responsável pelo pedido pode registrar a conferência.');
 const hash=versaoParaConferir(meta);
 if(!hash||hash!==pedido.hash||meta.resultado.versao!==pedido.versao)throw Error('A entrega mudou. Reabra a versão antes de conferir.');
 if(typeof pedido.nota!=='string'||pedido.nota.length>4000)throw Error('A observação deve ter até 4.000 caracteres.');
 const db=new DatabaseSync(arquivo(dir));
 try{
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS conferencias (versao TEXT NOT NULL, hash TEXT NOT NULL, autor TEXT NOT NULL, em TEXT NOT NULL, nota TEXT NOT NULL, texto TEXT NOT NULL, PRIMARY KEY(hash,autor))');
  db.prepare('INSERT OR IGNORE INTO conferencias VALUES(?,?,?,?,?,?)').run(pedido.versao,hash,ator,new Date().toISOString(),pedido.nota.trim(),meta.resultado.texto);
  const gravado=db.prepare('SELECT versao,hash,autor,em,nota FROM conferencias WHERE hash=? AND autor=?').get(hash,ator);
  if(gravado.nota!==pedido.nota.trim())throw Error('Esta versão já foi conferida. Reabra o pedido para ler o registro existente.');
  return gravado;
 }finally{db.close()}
}
