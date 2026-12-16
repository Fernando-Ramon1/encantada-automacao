import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {abrir,raiz} from './local.mjs';
const m=JSON.parse(fs.readFileSync(path.join(raiz,'proveniencia.json')));
for(const [nome,servico] of Object.entries(m.servicos))
 for(const [file,{noPacote}] of Object.entries(servico.arquivos))
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(raiz,'railway',nome,file))).digest('hex'),noPacote,file);
console.log('OK · integridade dos fontes distribuídos');
for(const nome of ['caderno','carteira-homologacao','laboratorio']){
 const s=await abrir(nome);
 try{
  const headers={Authorization:'Basic '+Buffer.from(s.auth).toString('base64'),'Content-Type':'application/json'};
  assert.equal((await fetch(s.url+s.rota)).status,401);
  const pagina=await fetch(s.url+s.rota,{headers});assert.equal(pagina.status,200);const html=await pagina.text();
  assert.ok(html.length>1000);
  if(nome==='caderno'){
   const estado=async()=>await (await fetch(s.url+'/api/state',{headers})).json();
   assert.equal((await estado()).base.tasks[0].id,990002);
   const pedido={type:'request',id:'pedido-ficticio-01',task:990002,channel:'Feed',text:'Escreva um convite para a oficina fictícia.',test:true};
   const post=()=>fetch(s.url+'/api/events',{method:'POST',headers,body:JSON.stringify(pedido)});
   for(let i=0;i<2;i++){const r=await post();assert.ok(r.ok,await r.text());}
   const e=await estado();assert.equal(e.events.filter(x=>x.id===pedido.id).length,1);assert.equal(e.jobs.length,1);
  }else if(nome==='carteira-homologacao'){
   const r=await fetch(s.url+'/api/carteira/clientes',{headers});assert.equal(r.status,200);assert.match(await r.text(),/Oficina Horizonte/);
  }else{
   for(const termo of ['Quem faz o quê','Marketing','Audiovisual','Criação','Performance','Processos','Nando'])assert.ok(html.includes(termo),termo);
   assert.ok(!html.includes('__MODELO__'));
  }
  console.log('OK · '+nome+' · autenticação, interface e dados');
 }finally{const fim=once(s.proc,'exit');s.proc.kill();await fim}
}
process.env.PILOT_STORE=fs.mkdtempSync(path.join(os.tmpdir(),'encantada-memoria-'));
const mem=await import(pathToFileURL(path.join(raiz,'railway/laboratorio/memoria.mjs')));
const d={id:'pedido-ficticio',cliente:'oficina-demo',projeto:'mostra',pedido:'Criar convite.',briefing:'Horário em aberto.',versoes:[{n:1,texto:'Visite a oficina às dez.'}]};
const hip=await mem.propor(d,{parecer:'Confirme o horário antes de incluir no convite.',versao:1,area:'Marketing',alcance:'cliente',papeis:['funcionário']},async()=>'Só incluir horário documentado.');
assert.equal(hip.estado,'hipótese');assert.equal(mem.contexto(d,'Marketing','Redação').length,0);
mem.decidir(d,{id:hip.id,acao:'confirmar',revisao:hip.eventos.length,motivo:'Revisão fictícia do teste.'});
assert.equal(mem.contexto(d,'Marketing','Redação')[0].metodo,'Só incluir horário documentado.');
assert.equal(mem.contexto({...d,cliente:'outro-demo'},'Marketing','Redação').length,0);
assert.equal(mem.contexto(d,'Marketing','Maestro').length,0);
console.log('OK · hipótese, confirmação, isolamento por cliente e regras fixas do maestro');
for (const [arquivo, registro] of Object.entries(m.ensaio)) {
 const bytes = fs.readFileSync(path.join(raiz, 'ensaios/alteracoes-locais', arquivo));
 assert.equal(createHash('sha256').update(bytes).digest('hex'), registro.local, arquivo);
}
const {decidirPeloParecer} = await import('../ensaios/alteracoes-locais/carteira-teste/decisao-por-exigencias.cjs');
assert.equal(decidirPeloParecer('Problema 1: a legenda não menciona a oficina de argila, conforme exigido no pedido.\nDecisão: encaminhar com ajuste.').decisao, 'Devolver para refação');
assert.equal(decidirPeloParecer('Decisão: encaminhar.').decisao, 'Encaminhar');
console.log('OK · integridade dos ensaios locais e duas decisões de revisão');
