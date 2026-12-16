import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gerar} from './provedor.mjs';
fs.mkdirSync('.local',{recursive:true});
const dir=fs.mkdtempSync(path.resolve('.local/opencode-'));
let recebeu=false;
const server=http.createServer(async(req,res)=>{
 let body='';for await(const b of req)body+=b;
 recebeu=body.includes('Convite de controle');
 res.writeHead(200,{'Content-Type':'text/event-stream'});
 for(const delta of [{role:'assistant',content:'{"texto":"Oficina"}'},{}]){
  const e={id:'chatcmpl-test',object:'chat.completion.chunk',created:1,model:'controle',choices:[{index:0,delta,finish_reason:delta.role?null:'stop'}]};
  res.write('data: '+JSON.stringify(e)+'\n\n');
 }
 res.end('data: [DONE]\n\n');
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{
 const config=path.join(dir,'config.json');
 fs.writeFileSync(config,JSON.stringify({enabled_providers:['ensaio'],provider:{ensaio:{npm:'@ai-sdk/openai-compatible',name:'Ensaio',options:{baseURL:'http://127.0.0.1:'+server.address().port+'/v1',apiKey:'controle'},models:{controle:{name:'Controle'}}}}}));
 Object.assign(process.env,{OPENCODE_CONFIG:config,OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_AUTOUPDATE:'1',XDG_DATA_HOME:dir,XDG_CONFIG_HOME:dir,XDG_STATE_HOME:dir,XDG_CACHE_HOME:dir,ENCANTADA_IA:'opencode',ENCANTADA_IA_MODELO:'ensaio/controle'});
 const r=await gerar({system:'Teste',prompt:'Convite de controle',schema:{type:'object',required:['texto'],properties:{texto:{type:'string'}}}});
 assert.ok(recebeu);assert.equal(r.resposta.texto,'Oficina');console.log('OpenCode real com servidor de controle local OK');
}finally{server.close()}
