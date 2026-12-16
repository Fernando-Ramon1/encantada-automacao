const {test}=require('node:test'),assert=require('node:assert/strict');
const {preservar,contexto}=require('./rascunho-em-espera.cjs');
test('retoma versão, preserva pergunta e recusa troca de cliente ou alteração',()=>{
 const r=preservar({client:'oficina',id:'pedido-1'},{titulo:'Visita à oficina'},{pergunta:'Qual o horário?'});
 assert.match(contexto(r,'oficina'),/Qual o horário/);
 assert.match(contexto(r,'oficina'),/Visita à oficina/);
 assert.throws(()=>contexto(r,'outra'));
 r.campos.titulo='Visita às 9h';
 assert.throws(()=>contexto(r,'oficina'));
});
