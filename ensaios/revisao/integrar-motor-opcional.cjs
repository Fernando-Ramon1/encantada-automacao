const fs=require('node:fs'),path=require('node:path');
function aplicar(app){
 const f=path.join(app,'carteira-teste/infer.mjs');let s=fs.readFileSync(f,'utf8');
 const antigo="import {getLlama,LlamaChatSession} from 'node-llama-cpp';";
 const novo="const {getLlama,LlamaChatSession}=process.env.ENCANTADA_CONTA_ENSAIO==='1'?{}:await import('node-llama-cpp');";
 if(s.includes(novo))return;
 if(s.split(antigo).length!==2)throw Error('Importação do motor local ausente ou ambígua');
 fs.writeFileSync(f,s.replace(antigo,novo));
}
module.exports={aplicar};
