import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {abrir} from './local.mjs';
const peso=process.env.ENCANTADA_MODELO;
if(!peso||!path.isAbsolute(peso))throw Error('Informe o caminho absoluto do GGUF em ENCANTADA_MODELO.');
const hash=createHash('sha256');
for await(const chunk of fs.createReadStream(peso))hash.update(chunk);
assert.equal(hash.digest('hex'),'3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597');
const s=await abrir('laboratorio');
try{
 process.chdir(s.app);process.env.PILOT_STORE=s.dados;
 const arquivo=path.join(s.app,'motor.mjs'),original=fs.readFileSync(arquivo,'utf8');
 // A imagem usa /app. Somente a cópia temporária aponta para o peso local verificado.
 const literal="'/app/'+arquivo";assert.ok(original.includes(literal));
 fs.writeFileSync(arquivo,original.replace(literal,()=>JSON.stringify(peso)));
 const {delegar,chamar,obj,string}=await import(pathToFileURL(arquivo));
 const d={id:randomUUID(),cliente:'c-demo',pedidoAtual:1,versoes:[],historico:[],pedido:'Escreva uma legenda convidando famílias para a visita à Oficina Horizonte.',briefing:'A Oficina Horizonte recebe famílias para conhecer a produção de cerâmica. O horário ainda será confirmado.'};
 const ordem=await delegar(d,'Marketing');assert.ok(ordem.celula&&ordem.trecho);
 const redacao=await chamar(d,'Marketing','Redação','Escreva uma legenda curta. Use apenas fatos do briefing.',JSON.stringify({pedido:d.pedido,briefing:d.briefing,ordem}),obj({texto:string}));
 assert.ok(redacao.texto.trim());d.versoes.push({n:1,texto:redacao.texto});
 const gerente=await chamar(d,'Marketing','Gerência','Revise a entrega. Confira o briefing e indique um motivo para sua decisão.',JSON.stringify({briefing:d.briefing,ordem,entrega:redacao.texto}),obj({decisao:{type:'string',enum:['encaminhar','devolver']},motivo:string}));
 assert.ok(gerente.motivo.trim());
 const trilha=fs.readFileSync(path.join(s.dados,'chamadas-equipe.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(trilha.map(x=>x.papel),['Maestro','Redação','Gerência']);
 assert.ok(trilha.every(x=>x.demanda===d.id&&x.estado==='ok'&&x.saida>0));
 console.log(JSON.stringify({exemplo:'fictício',ordem,redacao,gerente,chamadas:trilha.map(({papel,modelo,entrada,saida,ms})=>({papel,modelo,entrada,saida,ms}))},null,2));
}finally{s.proc.kill()}
