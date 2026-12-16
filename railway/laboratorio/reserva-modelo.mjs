import {DatabaseSync} from 'node:sqlite';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as esperar} from 'node:timers/promises';
function identidade(pid){
 if(process.platform==='linux'){
  try{const stat=fs.readFileSync('/proc/'+pid+'/stat','utf8').split(/\)\s/).at(-1).split(' ');return stat[0]==='Z'?null:stat[19]}catch{return null}
 }
 try{process.kill(pid,0);return String(pid)}catch{return null}
}
// A fila ordena as chamadas entre processos. O segundo banco mantém a exclusão
// mútua pela duração da inferência e libera a reserva mesmo após uma queda.
export async function reservarModelo(arquivo=path.join(os.tmpdir(),'encantada-modelo-exclusivo.sqlite'),informarEspera){
 const fila=new DatabaseSync(arquivo+'.fila'),db=new DatabaseSync(arquivo);
 let id;
 try{
  fila.exec('PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS fila(ordem INTEGER PRIMARY KEY AUTOINCREMENT,pid INTEGER NOT NULL,inicio TEXT NOT NULL)');
  id=fila.prepare('INSERT INTO fila(pid,inicio) VALUES(?,?)').run(process.pid,identidade(process.pid)).lastInsertRowid;
  const contar=informarEspera&&fila.prepare('SELECT count(*) AS chamadas FROM fila WHERE ordem < ?');
  let anteriores;
  for(;;){
   const primeiro=fila.prepare('SELECT ordem,pid,inicio FROM fila ORDER BY ordem LIMIT 1').get();
   if(primeiro?.ordem===Number(id)){
    try{db.exec('BEGIN IMMEDIATE');break}catch(e){if(e.errcode!==5&&e.errcode!==6)throw e}
   }else if(primeiro&&identidade(primeiro.pid)!==primeiro.inicio){
    fila.prepare('DELETE FROM fila WHERE ordem=?').run(primeiro.ordem);continue;
   }
   if(contar){
    const {chamadas}=contar.get(id);
    if(chamadas!==anteriores){anteriores=chamadas;informarEspera(chamadas)}
   }
   await esperar(250);
  }
  const liberar=()=>{try{db.close()}finally{fila.prepare('DELETE FROM fila WHERE ordem=?').run(id);fila.close()}};
  liberar.temOutraChamada=()=>!!fila.prepare('SELECT 1 FROM fila WHERE ordem > ? LIMIT 1').get(id);
  return liberar;
 }catch(e){if(id)fila.prepare('DELETE FROM fila WHERE ordem=?').run(id);db.close();fila.close();throw e}
}
