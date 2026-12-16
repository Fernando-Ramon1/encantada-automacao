import {integrar} from './integrar-ia.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import net from 'node:net';
const require=createRequire(import.meta.url);
export const raiz=fileURLToPath(new URL('../',import.meta.url));
const cliente={id:'c-demo',name:'Oficina Horizonte (fictícia)',archived:false,workspace:990001,dossier:'/Exemplos/Oficina_990001',folder:'/Exemplos/Oficina'};
const tarefa={id:990002,title:'Visita à oficina de cerâmica',brief:'Anunciar uma visita fictícia à oficina. A data depende de confirmação.',format:'Feed'};
const fonte={path:cliente.dossier+'/TAREFAS/990002_VISITA/DADOS_V1.json',rev:'exemplo-v1',workspace:cliente.workspace,dossier:cliente.dossier};
const servicos={laboratorio:'servidor.mjs','carteira-homologacao':'gateway.cjs',caderno:'service.cjs'};
export async function abrir(nome='laboratorio'){
 if(!Object.hasOwn(servicos,nome))throw Error('Serviço desconhecido: '+nome);
 const parent=path.join(raiz,'.local');fs.mkdirSync(parent,{recursive:true});
 const sessao=fs.mkdtempSync(path.join(parent,'sessao-')),app=path.join(sessao,'app'),dados=path.join(sessao,'dados');
 fs.cpSync(path.join(raiz,'railway',nome),app,{recursive:true});fs.mkdirSync(dados);
 const gravar=(file,data)=>{const f=path.join(app,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(data));};
 if(nome==='caderno'){
  gravar('base.json',{tasks:[tarefa],sources:[fonte],planningGuide:[],monthlyReferences:{}});
  gravar('voz-selma.json',{sources:[],usage:[],edition:'exemplo'});
  gravar('planning-evidence.json',{reports:[],references:[],editorialUse:[]});
 }else{
  const sub=(nome==='laboratorio'?'carteira-teste/':'')+'work/multicliente/';
  gravar(sub+'catalogo.json',[cliente]);gravar(sub+'bases-verificadas.json',{[cliente.id]:fonte});
  for(const key of ['conversas','formularios-verificados','cobertura-arquivada'])gravar(sub+key+'.json',{});
  if(nome==='laboratorio'){
   gravar('belmonte.json',{id:'demo-b',cliente:'Ateliê fictício',fotos:[],ensaio:true});
   gravar('aluparts.json',{id:'demo-a',cliente:'Oficina fictícia',fotos:[],ensaio:true});
   gravar('carteira-teste/casos.json',[]);gravar('carteira-teste/reservas-editoriais.json',{});gravar('carteira-teste/reserva-lar.json',{});
   gravar('apresentacao/passagem-flow.json',{fluxo:[],uso:{chamadas:0}});
   fs.writeFileSync(path.join(app,'briefing.txt'),tarefa.brief);
  }else{const db=new DatabaseSync(path.join(app,'seed.sqlite'));db.exec('PRAGMA user_version=1');db.close();}
 }
 const senha=randomBytes(18).toString('base64url'),auth='fernando:'+senha;
 const env={};for(const key of ['SystemRoot','WINDIR','TEMP','TMP','HOME','USERPROFILE','PATH','LOCALAPPDATA'])if(process.env[key])env[key]=process.env[key];
 if(nome==='laboratorio'){
  const ffmpeg=require('@ffmpeg-installer/ffmpeg').path,probe=require('@ffprobe-installer/ffprobe').path;
  env.PATH=[path.dirname(ffmpeg),path.dirname(probe),env.PATH].join(path.delimiter);
  execFileSync(ffmpeg,['-loglevel','error','-f','lavfi','-i','color=c=teal:s=720x1280','-frames:v','1',path.join(app,'0JV_8764.jpg')],{windowsHide:true});
 }
 const listener=net.createServer();
 await new Promise((ok,fail)=>listener.once('error',fail).listen(0,'127.0.0.1',ok));
 const porta=listener.address().port;await new Promise(ok=>listener.close(ok));
 Object.assign(env,{PORT:String(porta),PILOT_STORE:dados,PREVIEW_PASSWORD:senha,PILOT_AUTH_HASH:createHash('sha256').update(auth).digest('hex'),PILOT_APRESENTACAO_DIR:path.join(dados,'apresentacao'),CODEX_HOME:path.join(sessao,'conectores-vazios')});
 const log=fs.openSync(path.join(sessao,'servidor.log'),'a');
 integrar(app,nome,env);
 const proc=spawn(process.execPath,['--require',path.join(raiz,'ferramentas/somente-local.cjs'),servicos[nome]],{cwd:app,env,windowsHide:true,stdio:['ignore',log,log]});fs.closeSync(log);
 const url='http://127.0.0.1:'+porta,rota=nome==='laboratorio'?'/agentes':nome==='caderno'?'/':'/carteira';
 for(let i=0;i<150;i++){
  if(proc.exitCode!==null)throw Error(fs.readFileSync(path.join(sessao,'servidor.log'),'utf8'));
  try{const r=await fetch(url+rota);if(r.status===401)return {url,rota,senha,auth,proc,dados,app,sessao};}catch{}
  await new Promise(ok=>setTimeout(ok,150));
 }
 proc.kill();throw Error('Servidor não iniciou. Consulte '+sessao);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const s=await abrir(process.argv[2]);
 console.log('Abra '+s.url+s.rota+'\nUsuário local: fernando\nSenha temporária: '+s.senha+'\nEncerre com Ctrl+C.');
 for(const sinal of ['SIGINT','SIGTERM'])process.once(sinal,()=>s.proc.kill());
}
