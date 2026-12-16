const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const {handle}=require('./runtime.cjs');
const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))};
async function read(req,max){let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>max)throw Error();chunks.push(c)}return JSON.parse(Buffer.concat(chunks))}
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff');
 try{const u=new URL(req.url,'http://localhost'),auth=req.headers.authorization||'';
 if(u.pathname.startsWith('/executor/'))return send(res,410,{});
 const raw=Buffer.from(auth.slice(6),'base64'),who=raw.toString().split(':')[0];
 const expected=who==='fernando'?process.env.PILOT_AUTH_HASH:who==='homologacao'?process.env.QA_HASH:who==='aline'?process.env.ALINE_AUTH_HASH:who==='bia'?process.env.BIA_AUTH_HASH:null;
 if(!expected||!auth.startsWith('Basic ')||digest(raw)!==expected.trim()){res.setHeader('WWW-Authenticate','Basic realm="Homologacao privada"');return send(res,401,{})}
 const assets={'/':'carteira.html','/carteira':'carteira.html','/carteira.js':'carteira.js'};
 if(req.method==='GET'&&Object.hasOwn(assets,u.pathname)){res.writeHead(200,{'Content-Type':u.pathname.endsWith('.js')?'text/javascript':'text/html; charset=utf-8'});const page=fs.readFileSync(assets[u.pathname],'utf8');
  if(assets[u.pathname]!=='carteira.html')return res.end(page);
  const team=who==='aline'||who==='bia';
  const nav=team?'':'<nav><a href="https://caderno-piloto.up.railway.app/" rel="noreferrer">Abrir o piloto privado da Selma</a></nav>';
  const intro=team
   ? '<p>Escolha o cliente para começar.</p><ul><li><strong>Planejamento mensal</strong> · Em <b>Criar planejamento</b>, escolha o mês, escreva no briefing o objetivo e o que já foi combinado. Clique em <b>Gerar mês</b>.</li><li><strong>Copy</strong> · Em <b>Peça avulsa</b>, selecione <b>Copy</b>, descreva o que o cliente precisa e clique em <b>Criar peça</b>.</li></ul>'
   : '<p>Homologação privada · Executor e versões no Railway. As revisões usam as fontes salvas na versão. Novos pedidos usam o acervo datado da homologação.</p>';
  const clientPage=team?page.replace(/<!-- filtro-acervo -->[\s\S]*?<!-- fim-filtro-acervo -->/,'').replaceAll('<label class="project-choice">Projeto ', '<label class="project-choice" data-auto hidden>Para qual projeto é este pedido? '):page;
  const history=who==='fernando'?'<section id="teamHistory"><h2>Pedidos recentes da equipe</h2><button id="updateFeed" type="button">Atualizar</button><details><summary>Filtrar pedidos</summary><label>Cliente <select id="feedClient"><option value="">Todos os clientes</option></select></label><label>Quem pediu <select id="authorFilter"><option value="">Todos</option><option value="aline">Aline</option><option value="bia">Bia</option></select></label></details><div id="teamOrders" aria-live="polite">Carregando pedidos…</div><button id="moreFeed" hidden type="button">Mostrar mais pedidos</button></section>':'';
  return res.end(clientPage.replace('<!-- pedidos-da-equipe -->',history).replace('<!-- nav-piloto-selma -->',nav).replace('<!-- orientacao-inicial -->',intro))}
 if(u.pathname==='/api/carteira/historico-equipe'&&req.method==='GET'){
  if(who!=='fernando')return send(res,403,{error:'Acesso de supervisão obrigatório.'});
  const store=require('./work/multicliente/store.cjs'),client=u.searchParams.get('cliente');
  if(client)store.profile(client);const db=store.open();
  try{
   const rows=db.prepare("SELECT id,client,state,json_extract(body,'$.at') at,json_extract(body,'$.who') who,json_extract(body,'$.request') request,json_extract(body,'$.kind') kind,json_extract(body,'$.pieceKind') pieceKind,json_extract(body,'$.parent') parent,json_extract(body,'$.version') version,json_extract(body,'$.piece') piece,json_extract(body,'$.stories') stories,json_extract(body,'$.error') error FROM jobs WHERE (? IS NULL OR client=?) ORDER BY at DESC,rowid DESC").all(client,client);
   return send(res,200,rows.filter(r=>store.clients.some(p=>p.id===r.client)));
  }finally{db.close()}
 }
 if(!allowed(req.method,u.pathname))return send(res,403,{error:'Operação fora desta homologação.'});
 if(req.method==='POST'&&(req.headers['content-type']?.split(';')[0]!=='application/json'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)))return send(res,403,{});
 const body=req.method==='POST'?await read(req,100000):{};
 const result=await handle({method:req.method,url:u.pathname+u.search,body,who});send(res,200,result);
 }catch{return send(res,400,{error:'Pedido inválido'})}
}).listen(process.env.PORT||8080);
function allowed(method,p){return (method==='GET'?['clientes','cliente','versao','avulsa']:method==='POST'?['pedidos','avulsa','conferir-prazos','confirmar-prazos']:[]).some(k=>p==='/api/carteira/'+k)}
