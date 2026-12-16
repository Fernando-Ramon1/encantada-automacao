const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
function ask(prompt,schema,options={}){
 const result=spawnSync(process.execPath,[path.join(__dirname,'../infer.mjs')],{input:JSON.stringify({prompt,schema}),encoding:'utf8',maxBuffer:16e6,timeout:900000});
 if(result.status!==0){console.error('Inferência falhou',result.status,String(result.stderr).slice(-1200));throw Error('Executor Railway: falha na inferência; versão anterior preservada.')}
 return JSON.parse(result.stdout.slice(result.stdout.indexOf('{')));
}
const string={type:'string'};
const array=items=>({type:'array',items});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
module.exports={ask,string,array,object};
