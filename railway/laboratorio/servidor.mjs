import {clientesDaEquipe,pedidosTrabalho,comparacaoDeCopy,htmlComparacaoDeCopy} from './pedidos-trabalho.mjs';
import {opcoesDeJaneiro} from './bases-da-equipe.mjs';
import {pessoaDaEquipe} from './conta-bia.mjs';
import {apresentar} from './apresentar.mjs';
import fs from 'node:fs';
import http from 'node:http';
import {retomarEnsaios} from './retomar-ensaios.mjs';
import {usoDosEnsaios} from './uso-ensaios.mjs';
import {consultarUso} from './medir-pedidos.mjs';
import {lerExecutor} from './saude-executor.mjs';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {ensaiar,areas} from './maestros.mjs';
import {consulta,solicitar,devolver,retomar,aprovar,demandasDeVideo} from './fluxo.mjs';
import {filmDir} from './montagem.mjs';
import {opcoesDeMontagem} from './projetos.mjs';
import {iniciarObservador} from './observador.mjs';
import {painelRedacao,decidirRedacao} from "./aprendizados-redacao.mjs";
import {trechosDeOrientacao,aprendizadosRedacao,ficha,propor,decidir,acompanhar,avaliarResultado,pendenciasPosteriores} from './memoria.mjs';
import {chamar,obj,string,funcoes} from './motor.mjs';
const password=process.env.PREVIEW_PASSWORD?.trim();
if(!password)throw Error('Credencial ausente');
const digest=v=>createHash('sha256').update(v).digest();
const expected=digest('Basic '+Buffer.from('fernando:'+password).toString('base64'));
const usuarioEnsaio='equipe-ensaio',autorEnsaio='Operador · perfil de ensaio';
const senhaEnsaio=createHmac('sha256',password).update('perfil da equipe no laboratório v1').digest('base64url');
const qaAuth=digest('Basic '+Buffer.from(usuarioEnsaio+':'+senhaEnsaio).toString('base64'));
const nPwd=process.env.NANDO_PASSWORD?.trim();
const nAuth=nPwd?digest('Basic '+Buffer.from('nando:'+nPwd).toString('base64')):null;
import {dados} from './dados.mjs';
const base=dados,mp4=base+'/prova.mp4';
fs.mkdirSync(base,{recursive:true});
execFileSync('ffmpeg',['-loglevel','error','-y','-loop','1','-framerate','24','-i','0JV_8764.jpg','-t','3','-vf','scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',mp4]);
const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,nb_frames:format=duration','-of','json',mp4]));
const deploy=process.env.RAILWAY_DEPLOYMENT_ID||'local';
const ledger=base+'/chamadas-a71efcab-58ed-415c-b133-7f6056414a37.jsonl';
const observador=iniciarObservador(base);
function observar(){try{observador.checar()}catch(e){console.error('Falha na verificação de alertas:',e.message)}}
observar();setInterval(observar,30000).unref();
const emAnalise=new Map();
function lerResultado(d,x){
 if(emAnalise.has(x.id))return emAnalise.get(x.id);
 const job=avaliarResultado(d,x,async r=>{
  const fonte=JSON.stringify({relato:r,copy:d.versoes.find(v=>v.n===r.versao)?.texto});
  const leitura=await chamar(d,'Performance','Análise de resultados','Extraia apenas o que o relato permite observar e a evidência que falta para interpretar desempenho. Um ensaio interno não tem resultado de audiência.',fonte,obj({observacao:string,lacuna:string}));
  const {parecer}=await chamar(d,'Performance','Gerência de Performance','Confira a análise do funcionário contra o relato original. A fonte foi informada pelo operador. Distinga o que é verificável, a limitação e a hipótese. Nunca atribua publicação, aprovação ou desempenho a um ensaio.',JSON.stringify({fonte,leitura}),obj({parecer:string}));
  return {leitura,parecer};
 }).finally(()=>emAnalise.delete(x.id));
 emAnalise.set(x.id,job);return job;
}
async function retomarResultados(){for(const x of pendenciasPosteriores()){try{const d=consulta(x.demanda);if(d)await lerResultado(d,x)}catch(e){console.error('Leitura posterior pendente:',e.message)}}}
setImmediate(retomarResultados);
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const recebido=digest(req.headers.authorization||'');
 const somenteLeitura=nAuth&&timingSafeEqual(nAuth,recebido);
 const pessoa=pessoaDaEquipe(req.headers.authorization,process.env);
 const equipeEnsaio=Boolean(pessoa)||timingSafeEqual(qaAuth,recebido),rota=req.url.split('?')[0],autorEquipe=pessoa||autorEnsaio;
 if(pessoa && rota==='/'){res.writeHead(302,{Location:'/trabalho'});return res.end()}
 if(equipeEnsaio&&!['/agentes','/agentes/redacao/decidir','/trabalho','/trabalho/pedidos','/apresentar','/apresentar/base','/apresentar/pedido','/apresentar/geracao','/apresentar/refacao'].includes(rota)&&!/^\/equipe(?:$|\/api(?:$|\/[a-f0-9-]{36}$)|\/filme\/[a-f0-9-]{36}\/[a-f0-9]{64}\.mp4$)/.test(rota)){res.writeHead(403);return res.end()}
 const idEnsaio=equipeEnsaio&&rota.match(/^\/equipe\/(?:api|filme)\/([a-f0-9-]{36})/);
 if(idEnsaio&&consulta(idEnsaio[1])?.historico[0]?.autor!==autorEquipe){res.writeHead(403);return res.end('{}')}
 if(!equipeEnsaio&&!somenteLeitura&&!timingSafeEqual(expected,recebido)){res.writeHead(401,{'WWW-Authenticate':'Basic realm="Laboratorio privado"'});return res.end()}
 if(somenteLeitura&&(req.method!=='GET'||req.url!=='/nando/dados')){res.writeHead(403);return res.end()}
 if(rota==='/agentes/redacao/decidir')return decidirRedacao(req,res,dados,equipeEnsaio?autorEquipe:'Fernando');
 if(rota==='/agentes' && req.method==='GET'){
   const {abas}=JSON.parse(fs.readFileSync("regras.json","utf8"));
   const registro=JSON.parse(fs.readFileSync("apresentacao/passagem-flow.json","utf8"));
   const memorias=aprendizadosRedacao();
   const redacao=painelRedacao(dados,equipeEnsaio?autorEquipe:"Fernando",memorias,memorias.length?consulta():[]);
   const modelo=JSON.stringify({abas,funcoes,...registro,redacao}).replace(/</g,"\\u003c");
   res.setHeader("Content-Type","text/html; charset=utf-8");
   return res.end(fs.readFileSync("apresentacao/agentes.html","utf8").replace("__MODELO__",()=>modelo));
 }
 if(rota==='/supervisao/prontidao' && req.method==='GET'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   const pagina=fs.readFileSync('apresentacao/prontidao.html','utf8');
   return res.end(pagina.replace(/<!--reteste-copy:([a-f0-9-]{36})-->/,(_,id)=>{
     const comparacao=comparacaoDeCopy(id);
     return htmlComparacaoDeCopy(comparacao);
   }));
 }
 if(rota==='/trabalho/pedidos')return pedidosTrabalho(req,res,equipeEnsaio?autorEquipe:'Fernando',undefined,demandasDeVideo);
 if(rota==='/nando/pedidos'&&req.method==='GET'){
  if(equipeEnsaio){res.writeHead(403);return res.end()}
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  try{return res.end(JSON.stringify(await consultarUso()))}catch{res.statusCode=503;return res.end(JSON.stringify({erro:'Medições temporariamente indisponíveis.'}))}
 }
 if(rota==='/trabalho' && req.method==='GET'){
   const ator=equipeEnsaio?autorEquipe:'Fernando';
   const calendario=ator==='Aline'?[]:opcoesDeJaneiro();
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(fs.readFileSync('apresentacao/trabalho.html','utf8').replace('__ATOR__',ator).replace('__USUARIO__',JSON.stringify(ator)).replace('__CLIENTES__',()=>JSON.stringify(clientesDaEquipe)).replace('__CALENDARIO__',()=>JSON.stringify(calendario).replace(/</g,'\u003c')));
 }
 if(rota==='/apresentar'||rota.startsWith('/apresentar/'))return apresentar(req,res,equipeEnsaio?autorEquipe:'Fernando',!equipeEnsaio);
 if(req.method==='GET'&&req.url==='/nando/dados'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({...observador.painel(),executor:lerExecutor('/data/ciclo-privado-v2')}))}
 if(req.method==='POST'&&req.url==='/nando/pergunta'){
  res.setHeader('Content-Type','application/json');
  try{
   if(req.headers['content-type']!=='application/json'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))throw Error('Origem inválida');
   let raw='';for await(const b of req){raw+=b;if(raw.length>2500)throw Error('Pergunta extensa')};const q=JSON.parse(raw).pergunta;
   if(typeof q!=='string'||!q.trim()||q.length>1000)throw Error('Informe a pergunta');
   const temas=['consumo','problemas','responsáveis','fora do escopo'];
   const {tema}=await chamar({id:'nando-privado',pedidoAtual:1,versoes:[]},'Supervisão','Nando','Classifique a pergunta operacional. Use fora do escopo para ações ou consultas sem dados no painel.',q,obj({tema:{type:'string',enum:temas}}));
   const p=observador.painel();
   const linhas=tema==='consumo'?p.uso.filter(r=>r.medidas).sort((a,b)=>b.tokens-a.tokens).map(r=>({id:r.id,texto:r.tokens+' tokens medidos em '+r.medidas+'/'+r.chamadas+' chamadas'})):tema==='problemas'?p.avisos.filter(a=>a.ativo).map(a=>({id:a.demanda,texto:a.tipo+' · '+a.nota})):tema==='responsáveis'?p.uso.map(r=>({id:r.id,texto:r.dono+' · '+r.estado})):[];
   return res.end(JSON.stringify({tema,linhas,em:p.em}));
  }catch(e){res.statusCode=400;return res.end(JSON.stringify({erro:e.message}))}
 }
 if(req.method==='GET'&&['/processo/arte-flow/comparacao.jpg','/processo/arte-flow/recibo.json','/processo/arte-flow/resultado.png'].includes(rota)){
  const raiz='/data/ciclo-privado-v2/arte-composta',recibo=raiz+'/recibo.json';
  const r=fs.existsSync(recibo)?JSON.parse(fs.readFileSync(recibo)):null;
  const arquivo=r?.cliente==='c15'&&r.tarefa===6396014&&/^[a-f0-9]{64}$/.test(r.hash)?raiz+'/'+r.hash+'.png':null;
  if(rota.endsWith('.png')){
   if(!arquivo||!fs.existsSync(arquivo)){res.writeHead(404);return res.end()}
   res.setHeader('Content-Type','image/png');return fs.createReadStream(arquivo).pipe(res);
  }
  const imagem=rota.endsWith('.jpg'),f='observacao-arte/'+(imagem?'comparacao.jpg':'recibo.json');
  if(!fs.existsSync(f)){res.writeHead(404);return res.end()}
  res.setHeader('Content-Type',imagem?'image/jpeg':'application/json; charset=utf-8');
  if(imagem)return res.end(fs.readFileSync(f));
  const dados=JSON.parse(fs.readFileSync(f));
  if(arquivo&&fs.existsSync(arquivo))dados.railway={em:r.em,hash:r.hash,pixelsAlteradosFora:r.resultado.pixelsAlteradosFora};
  return res.end(JSON.stringify(dados));
 }
 if(req.method==='GET'&&req.url.startsWith('/processo/ensaios')){
  res.setHeader('Content-Type','application/json');
  const casos=JSON.parse(fs.readFileSync('carteira-teste/casos.json','utf8'));
  const permitidos=casos.flatMap(c=>['mensal','copy'].map(tipo=>({chave:c.id+'-'+tipo,c,tipo})));
  const dir='/data/ciclo-privado-v2/';
  const atual=lerExecutor(dir);const uso=usoDosEnsaios(dir+'medicao');
  const selecionado=new URL(req.url,'http://local').searchParams.get('id');
  if(selecionado&&!permitidos.some(x=>x.chave===selecionado)){res.writeHead(404);return res.end('{}')}
  const resultados=permitidos.filter(x=>!selecionado||x.chave===selecionado).map(({chave,c,tipo})=>{
   const file=dir+chave+'.json',r=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
   const emAndamento=atual.cliente===c.cliente&&atual.tipo===tipo&&(!r?.fim||Date.parse(atual.inicio)>Date.parse(r.fim));
   const estado=emAndamento?atual.estado:r?.estado||'planejado';
   return {id:chave,cliente:c.cliente,solicitante:'Operador de ensaio',pedido:c[tipo],fonte:tipo==='mensal'?c.fonte:c.titulo,referencia:tipo==='mensal'?c.rev:c.tarefa,estado,em:emAndamento?atual.inicio:r?.fim||null,dono:'Executor editorial da carteira',uso:r?.id?uso.porDemanda[r.id]||null:null,ultima:emAndamento&&r?'Nova tentativa em andamento. O resultado anterior está disponível na conferência.':r?.motivo||'Ensaio da carteira',registroAnterior:Boolean(emAndamento&&r),...(r&&selecionado?{registro:r}: {})};
  });
  
  return res.end(JSON.stringify(selecionado?resultados[0]:resultados));
 }
 if(req.method==='GET'&&rota==='/processo'){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.end(fs.readFileSync('processo.html','utf8').replace('__CLIENTES__',()=>JSON.stringify(clientesDaEquipe).replace(/</gu,'\\u003c')));
 }
 if(req.method==='GET'&&req.url.split('?')[0]==='/supervisao'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync('supervisao.html'))}
 const memoria=/^\/memoria\/([a-f0-9-]{36})$/.exec(req.url);
 if(memoria){
  res.setHeader('Content-Type','application/json');
  try{
   const d=consulta(memoria[1]);if(!d){res.writeHead(404);return res.end('{}')}
   if(req.method==='GET')return res.end(JSON.stringify(ficha(d)));
   if(req.method!=='POST'||req.headers['content-type']!=='application/json'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)){res.writeHead(403);return res.end('{}')}
   let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>12000)throw Error('Pedido grande demais')}
   const x=JSON.parse(body);let result;
   if(x.acao==='propor')result=await propor(d,x,async r=>{
    const trechos=trechosDeOrientacao(r.parecer);
    const opcoes=['Sem orientação explícita',...trechos];
    const {trecho}=await chamar(d,r.area,'Curadoria de hipótese','Selecione a frase do parecer humano que dá uma orientação de trabalho para repetir no futuro. Prefira uma instrução explícita sobre o que conferir ou fazer. Caso haja somente descrição, elogio ou ambiguidade, selecione Sem orientação explícita. Não use o briefing como origem de uma preferência.',JSON.stringify({area:r.area,alcance:r.alcance,parecer:r.parecer}),obj({trecho:{type:'string',enum:opcoes}}));
    return trechos.includes(trecho)?trecho:{semOrientacao:true};
   });
   else if(x.acao==='resultado'){result=acompanhar(d,x);setImmediate(()=>lerResultado(d,result).catch(e=>console.error('Leitura posterior pendente:',e.message)))}
   else if(x.acao==='avaliar')result=await lerResultado(d,x);
   else result=decidir(d,x);
   return res.end(JSON.stringify(result));
  }catch(e){res.statusCode=400;return res.end(JSON.stringify({erro:e.message}))}
 }
 if(rota==='/equipe' && req.method==='GET'){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  let pagina=fs.readFileSync('equipe.html','utf8').replace('__OPCOES_VIDEO__',()=>JSON.stringify(opcoesDeMontagem(clientesDaEquipe,equipeEnsaio?autorEquipe:'Fernando · ensaio da equipe')).replace(/</gu,'\\u003c'));
  pagina=pagina.replace('__CONFERE_VIDEO__',equipeEnsaio||somenteLeitura?'nao':'sim');
  if(equipeEnsaio)pagina=pagina.replace(/<a href="\/(?:processo|supervisao)">[^<]*<\/a>/g,'');
  return res.end(pagina);
 }
 const filme=/^\/equipe\/filme\/([a-f0-9-]{36})\/([a-f0-9]{64})\.mp4$/.exec(req.url);
 if(filme && ['GET','HEAD'].includes(req.method)){
  if(!consulta(filme[1])?.videos?.some(v=>v.hash===filme[2])){res.writeHead(404);return res.end()}
  const path=filmDir+'/'+filme[2]+'.mp4',size=fs.statSync(path).size;
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start=range?Number(range[1]):0,end=range&&range[2]?Math.min(Number(range[2]),size-1):size-1;
  if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  res.writeHead(range?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':end-start+1,...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});
  if(req.method==='HEAD')return res.end();return fs.createReadStream(path,{start,end}).pipe(res);
 }
 const match=/^\/equipe\/api(?:\/([a-f0-9-]{36}))?$/.exec(req.url);
 if(match){
  res.setHeader('Content-Type','application/json');
  res.setHeader('X-Versao-Fluxo',deploy);
  try{
   let result;
   if(req.method==='GET'){result=consulta(match[1]);if(equipeEnsaio&&!match[1])result=result.filter(d=>d.solicitante===autorEquipe)}
   else if(req.method==='POST' && req.headers['content-type']==='application/json' && (!req.headers.origin||new URL(req.headers.origin).host===req.headers.host)){
    let buf='';req.setEncoding('utf8');for await(const chunk of req){buf+=chunk;if(buf.length>10000)throw Error('Pedido grande demais')}
    const x=JSON.parse(buf);if(equipeEnsaio&&x.acao==='aprovar'){res.writeHead(403);return res.end('{}')}const autor=equipeEnsaio?autorEquipe:undefined;result=match[1]?(x.acao==='aprovar'?aprovar(match[1],x):devolver(match[1],x,autor)):solicitar(x,autor);
   }else{res.writeHead(403);return res.end('{}')}
   if(!result)res.statusCode=404;
   return res.end(JSON.stringify(result));
  }catch(e){res.statusCode=400;return res.end(JSON.stringify({erro:e.message}))}
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}
 if(req.url==='/recibo'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({deploy,areas,meta,jpeg:digest(fs.readFileSync('0JV_8764.jpg')).toString('hex'),mp4:digest(fs.readFileSync(mp4)).toString('hex'),chamadas:fs.existsSync(ledger)?fs.readFileSync(ledger,'utf8').trim().split('\n').map(JSON.parse):[]}))}
 if(req.url==='/prova.mp4'){const data=fs.readFileSync(mp4);res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':data.length});return res.end(data)}
 if(req.url!=='/'){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<title>Prova privada · Flow</title><h1>Flow · prova técnica de vídeo</h1><video controls playsinline height="560" src="/prova.mp4"></video>')
}).listen(process.env.PORT||8080);
setImmediate(retomar);
if(!process.env.PILOT_STORE){setImmediate(()=>retomarEnsaios());setInterval(()=>retomarEnsaios(),60000).unref()}
