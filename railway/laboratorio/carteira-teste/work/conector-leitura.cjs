const {spawn}=require('node:child_process');
const readline=require('node:readline');
const path=require('node:path');

function contaDoAcervo(tool,configurada){
 if(!tool?.inputSchema?.required?.includes('link_id'))return;
 const contas=tool._meta?.link_accounts||[];
 const candidatas=contas.filter(c=>configurada?c.link_id===configurada:c.profile_name==='Mestre Encantado');
 if(candidatas.length!==1||!candidatas[0].link_id)throw Error('Selecione a conexão Dropbox do acervo da Encantada.');
 return candidatas[0].link_id;
}
async function readConnector(app,callback,timeoutMs=240000,preferDedicated=false){
 const child=spawn('codex',['app-server','--enable','apps'],{windowsHide:true,stdio:['pipe','pipe','ignore']});
 const pending=new Map();let sequence=0;
 const lines=readline.createInterface({input:child.stdout});
 lines.on('line',line=>{
  let msg;try{msg=JSON.parse(line)}catch{return}
  const waiter=pending.get(msg.id);
  if(!waiter||msg.method)return;
  pending.delete(msg.id);
  if(msg.error)waiter.reject(Error(msg.error.message));else waiter.resolve(msg.result);
 });
 let closed;
 function stop(error){closed=error;for(const waiter of pending.values())waiter.reject(error);pending.clear()}
 child.stdin.on('error',stop);
 child.stdout.on('end',()=>stop(Error('Conector encerrou a leitura')));
 child.on('error',stop);child.on('exit',()=>stop(Error('Conector encerrado')));
 const deadline=setTimeout(()=>{stop(Error('Tempo da consulta excedido'));child.kill()},timeoutMs);
 function rpc(method,params){return new Promise((resolve,reject)=>{if(closed)return reject(closed);const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,method,params})+'\n',error=>{if(error)stop(error)})})}
 try{
  await rpc('initialize',{clientInfo:{name:'selma_piloto',version:'1'},capabilities:{experimentalApi:true}});
  child.stdin.write('{"method":"initialized"}\n');
  const {thread}=await rpc('thread/start',{ephemeral:true,cwd:path.join(__dirname,'executor-vazio'),approvalPolicy:'never',sandbox:'read-only'});
  const threadId=thread.id;
  const inventory=await rpc('mcpServerStatus/list',{threadId,detail:'toolsAndAuthOnly',limit:100});
  const dedicated=preferDedicated&&inventory.data.find(s=>s.name===app&&s.tools?.create_task);
  const svc=dedicated||inventory.data.find(s=>s.name==='codex_apps');
  const names=Object.keys(svc?.tools||{}).filter(n=>dedicated||n.includes(app));
  async function call(name,args){
   const tool=names.find(n=>(dedicated&&n===name)||n===app+'.'+name||n.endsWith(app+'_'+name)||n.endsWith(app+'__'+name)||n.endsWith(app+'/'+name));
   if(!tool)throw Error(app+' indisponível: '+name+' ('+names.slice(0,3).join(', ')+')');
   if(app==='dropbox'){
    const link=contaDoAcervo(svc.tools[tool],args.link_id||process.env.DROPBOX_LINK_ID);
    if(link)args={...args,link_id:link};
   }
   const result=await rpc('mcpServer/tool/call',{threadId,server:svc.name,tool,arguments:args});
   if(result.isError){
    const detail=(result.content||[]).map(c=>c.text||'').join(' ');
    if(/RESOURCE_EXHAUSTED|RATE_LIMIT_EXCEEDED|rate limit exceeded/i.test(detail))throw Error('RATE_LIMIT_EXCEEDED '+app+' '+name);
    throw Error('Falha do conector ao consultar '+name);
   }
   const data=result.structuredContent??JSON.parse(result.content[0].text);
   if(data.error||data.error_code)throw Error('Consulta recusada pelo conector '+app+': '+name+(typeof data.error_code==='string'?' · '+data.error_code:''));
   return data;
  }
  return await callback(call);
 }finally{clearTimeout(deadline);lines.close();child.stdin.end();child.kill()}
}
async function lerRevisaoDropbox(call,id,antes){
 const data=await call('fetch',{id});
 const depois=(await call('get_file_metadata',{path_or_file_id:id})).file;
 if(!antes?.rev||antes.rev!==depois?.rev||!antes.path_display||antes.path_display!==depois.path_display)throw Error('O arquivo mudou durante a leitura do Dropbox.');
 return data;
}
module.exports={readConnector,lerRevisaoDropbox,contaDoAcervo};

