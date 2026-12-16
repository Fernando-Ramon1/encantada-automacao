const fs=require('node:fs'),path=require('node:path');
function aplicar(app){
 const c=path.join(app,'conta-inferencia.cjs'),i=path.join(app,'carteira-teste/infer.mjs');let conta=fs.readFileSync(c,'utf8'),infer=fs.readFileSync(i,'utf8');
 const antigo="const cli=path.join(process.env.LOCALAPPDATA,'Programs/OpenAI/Codex/bin/codex.exe');",novo="const cli=require('./caminhos-execucao.cjs').codex();";
 if(!conta.includes(novo)){if(conta.split(antigo).length!==2)throw Error('Caminho do CLI ausente ou ambíguo');conta=conta.replace(antigo,novo)}
 const re=/modelPath:"(?:[^"\\]|\\.)*"/g,sub='modelPath:caminhosExecucao.modelo()';
 if(!infer.includes(sub)){if((infer.match(re)||[]).length!==1)throw Error('Caminho do modelo ausente ou ambíguo');infer="import caminhosExecucao from '../caminhos-execucao.cjs';\n"+infer.replace(re,sub)}
 fs.copyFileSync(path.join(__dirname,'caminhos-execucao.cjs'),path.join(app,'caminhos-execucao.cjs'));fs.writeFileSync(c,conta);fs.writeFileSync(i,infer);
}
module.exports={aplicar};
