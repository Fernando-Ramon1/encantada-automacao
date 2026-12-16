const fs=require('node:fs'),path=require('node:path');
const marcador="const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../medicao');";
function aplicar(app){
 const f=path.join(app,'carteira-teste/infer.mjs');let s=fs.readFileSync(f,'utf8');
 if(s.includes(marcador))return {alterado:false};
 const linhas=s.match(/^const dir="(?:[^"\\]|\\.)*";\r?$/gm)||[];
 if(linhas.length!==1)throw Error('Diretório de medição ausente ou ambíguo; não alterar');
 s=s.replace(linhas[0],marcador).replace("import path from 'node:path';","import path from 'node:path';\nimport {fileURLToPath} from 'node:url';");
 if(!s.includes("import {fileURLToPath}"))throw Error('Importação da localização não integrada');
 fs.writeFileSync(f,s);return {alterado:true};
}
module.exports={aplicar,marcador};
