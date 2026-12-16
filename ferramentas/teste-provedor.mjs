import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gerar,configuracao} from './provedor.mjs';
import {abrir,raiz} from './local.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const dir=fs.mkdtempSync(path.join(raiz,'.local-teste-'));
const bin=path.join(dir,'controle.mjs');
fs.writeFileSync(bin,`let s='';for await(const b of process.stdin)s+=b;
const x=JSON.parse(s);
console.log(JSON.stringify({resposta:x.schema?{texto:x.prompt}:'Orientação de ensaio'}));`);
process.env.ENCANTADA_IA='comando';process.env.ENCANTADA_IA_BIN=bin;
const schema={type:'object',properties:{texto:{type:'string'}},required:['texto'],additionalProperties:false};
test('configuração inválida e resposta incompatível são recusadas',async()=>{
 assert.throws(()=>configuracao({ENCANTADA_IA:'opencode'}));
 await assert.rejects(gerar({prompt:'teste',schema:{type:'integer'}}),/formato/);
});
for(const nome of ['laboratorio','carteira-homologacao'])test(nome,async()=>{
 const s=await abrir(nome);
 try{
 const f=nome==='laboratorio'?'carteira-teste/infer.mjs':'infer.mjs';
 const r=spawnSync(process.execPath,[f],{cwd:s.app,input:JSON.stringify({schema,prompt:'pedido de controle'}),env:{...process.env,PILOT_STORE:s.dados},encoding:'utf8',windowsHide:true});
 assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),{texto:'pedido de controle'});
 }finally{s.proc.kill()}
});
process.on('exit',()=>{fs.unlinkSync(bin);fs.rmdirSync(dir)});
