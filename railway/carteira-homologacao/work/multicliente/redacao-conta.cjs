const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
function writeWithAccount(prompt,schema,options={}){
 const env={...process.env};delete env.OPENAI_API_KEY;delete env.CODEX_API_KEY;
 const auth=JSON.parse(fs.readFileSync(path.join(env.CODEX_HOME,'auth.json'),'utf8'));
 if(auth.auth_mode!=='chatgpt'||!auth.tokens?.access_token)throw Error('Redação requer a sessão ChatGPT da homologação.');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'edicao-'));
 try{
  const spec=path.join(dir,'formato.json'),output=path.join(dir,'redacao.json');
  fs.writeFileSync(spec,JSON.stringify(schema));
  const args=['exec','--ephemeral','--skip-git-repo-check','--ignore-user-config','-s','read-only','--disable','apps','--disable','shell_tool','-c','forced_login_method="chatgpt"','-c','web_search="disabled"','--output-schema',spec,'-o',output,'-'];
  const r=spawnSync('codex',args,{env,cwd:dir,input:prompt,encoding:'utf8',timeout:options.timeout||120000,maxBuffer:4e6});
  if(r.status!==0)throw Error('Redação com a sessão ChatGPT indisponível.');
  return JSON.parse(fs.readFileSync(output,'utf8'));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={writeWithAccount};
