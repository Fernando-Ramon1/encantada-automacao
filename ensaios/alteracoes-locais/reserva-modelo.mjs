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
export async function reservarModelo(arquivo=path.join(os.tmpdir(),'encantada-modelo-exclusivo.sqlite'),informarEspera,equipe=process.env.PEDIDO_DA_EQUIPE==='1'){
 const fila=new DatabaseSync(arquivo+'.fila'),db=new DatabaseSync(arquivo);
 let id;
 try{
  fila.exec('PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS fila(ordem INTEGER PRIMARY KEY AUTOINCREMENT,pid INTEGER NOT NULL,inicio TEXT NOT NULL)');
  // A tabela separada permite que executores antigos concluam suas reservas.
  fila.exec(`CREATE TABLE IF NOT EXISTS atendimento(ordem INTEGER PRIMARY KEY,equipe INTEGER NOT NULL,emUso INTEGER NOT NULL DEFAULT 0);
   CREATE TRIGGER IF NOT EXISTS limpar_atendimento AFTER DELETE ON fila BEGIN DELETE FROM atendimento WHERE ordem=OLD.ordem; END;`);
  fila.exec('BEGIN IMMEDIATE');
  try{
   id=fila.prepare('INSERT INTO fila(pid,inicio) VALUES(?,?)').run(process.pid,identidade(process.pid)).lastInsertRowid;
   fila.prepare('INSERT INTO atendimento(ordem,equipe) VALUES(?,?)').run(id,equipe?1:0);
   fila.exec('COMMIT');
  }catch(e){fila.exec('ROLLBACK');id=undefined;throw e}
  // O pedido da equipe pode passar até três posições. Ensaios mais antigos ganham a vez.
  const ordem=fila.prepare(`SELECT f.ordem,f.pid,f.inicio FROM fila f LEFT JOIN atendimento a ON a.ordem=f.ordem
   ORDER BY coalesce(a.emUso,0) DESC,f.ordem-3*coalesce(a.equipe,0),coalesce(a.equipe,0) DESC,f.ordem`);
  let anteriores,ultimoAviso=0;
  for(;;){
   const posicoes=ordem.all(),primeiro=posicoes[0];
   if(primeiro?.ordem===Number(id)){
    try{db.exec('BEGIN IMMEDIATE')}catch(e){if(e.errcode!==5&&e.errcode!==6)throw e}
    if(db.isTransaction){fila.prepare('UPDATE atendimento SET emUso=1 WHERE ordem=?').run(id);break}
   }else if(primeiro&&identidade(primeiro.pid)!==primeiro.inicio){
    fila.prepare('DELETE FROM fila WHERE ordem=?').run(primeiro.ordem);continue;
   }
   if(informarEspera){
    const chamadas=posicoes.findIndex(p=>p.ordem===Number(id));
    const agora=Date.now();
    if(chamadas!==anteriores||agora-ultimoAviso>=30000){
     informarEspera(chamadas);
     anteriores=chamadas;ultimoAviso=agora;
    }
   }
   await esperar(250);
  }
  const liberar=()=>{try{db.close()}finally{fila.prepare('DELETE FROM fila WHERE ordem=?').run(id);fila.close()}};
  liberar.temOutraChamada=()=>!!fila.prepare('SELECT 1 FROM fila WHERE ordem <> ? LIMIT 1').get(id);
  return liberar;
 }catch(e){if(id)fila.prepare('DELETE FROM fila WHERE ordem=?').run(id);db.close();fila.close();throw e}
}
