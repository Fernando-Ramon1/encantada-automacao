import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
export function sinais(d,agora,espera){
 const achados=[],h=d.historico||[],ultimo=h.at(-1);
 const sinal=(tipo,e,nota)=>achados.push({chave:[d.id,tipo,e.n].join('/'),demanda:d.id,cliente:d.cliente,tipo,nota,dono:d.dono,evento:e.n,emFonte:e.em});
 if(!ultimo)return achados;
 if(d.estado==='aguardando aceite'){
 const e=h.findLast(e=>e.acao==='Ofereceu versão a Audiovisual');
 if(e && agora-Date.parse(e.em)>=espera)sinal('Transferência aguardando aceite',e,'Marketing ofereceu V'+e.versao+' a Audiovisual em '+e.em+'.');
 }
 const grupos=new Map();
 for(const e of h){
 if(e.acao==='Aceitou a versão e atribuiu a preparação de montagem'||e.acao==='Solicitou ajuste'){grupos.clear();continue}
 if(!e.acao.startsWith('Devolveu'))continue;
 const literal=(e.motivo||e.parecer||'').trim();
 if(!literal)continue;
 const requisito=(e.requisito||'').trim();
 const pedido=[d.pedido,...h.filter(x=>x.acao==='Solicitou ajuste'&&x.n<=e.n).map(x=>x.motivo)].filter(Boolean).at(-1)||'';
 const comprovado=requisito.length>=15 && pedido.includes(requisito);
 const chave=e.autor+'/'+(comprovado?'requisito/'+requisito:'parecer/'+literal).toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
 const lista=grupos.get(chave)||[];lista.push(e);grupos.set(chave,lista);
 }
 for(const lista of grupos.values())if(lista.length>=2)sinal('Devolução recorrente',lista[1],'Eventos '+lista.map(e=>e.n).join(', ')+'. Motivo registrado: '+(lista[1].motivo||lista[1].parecer));
 const v=d.videos?.at(-1),copy=d.versoes?.at(-1);
 if(d.estado==='precisa de direção'&&copy?.texto?.trim()){
  const reescrita=h.findLast(e=>e.acao==='Reescreveu após conferência do MP4'&&e.versao===copy.n);
  const base=reescrita&&d.versoes.find(x=>x.n===reescrita.anterior&&x.n===copy.anterior);
  if(ultimo.acao==='A refação manteve o texto do MP4'&&ultimo.versao===copy.n)
   sinal('Refação manteve a legenda do MP4',ultimo,'A Redação preservou a versão '+copy.n+'. Consulte o parecer do arquivo antes de pedir outra montagem.');
  else if(base&&base.texto.trim()===copy.texto.trim())
   sinal('Refação manteve a legenda do MP4',reescrita,'As versões '+base.n+' e '+copy.n+' têm a mesma legenda após a devolução do MP4. Consulte o motivo da devolução e as frases lidas no arquivo.');
 }
 if(v&&['conferência interna','revisado internamente','consolidação'].includes(d.estado)&&(v.versao!==copy?.n||v.copy!==copy?.texto))sinal('Vídeo apresentado com copy divergente',ultimo,'Vídeo V'+v.versao+' e copy vigente V'+copy?.n+'.');
 return achados;
}
export function iniciarObservador(root='/data',espera=30*60000){
 // This handle can only read the operation. Alerts live in an independent database.
 const op=new DatabaseSync(path.join(root,'passagens.sqlite'),{readOnly:true});op.exec('PRAGMA query_only=ON');
 const avisos=new DatabaseSync(path.join(root,'alertas-nando.sqlite'));
 avisos.exec('CREATE TABLE IF NOT EXISTS avisos(chave TEXT PRIMARY KEY, json TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1)');
 const ler=()=>op.prepare('SELECT corpo FROM demandas').all().map(r=>JSON.parse(r.corpo));
 function checar(agora=Date.now()){
 const demandas=ler();
 const encontrados=demandas.flatMap(d=>sinais(d,agora,espera));
 const comparaveis=new Map();
 const {chamadas}=lerChamadas(demandas);
 for(const d of demandas.filter(d=>d.estado==='revisado internamente').sort((a,b)=>String(a.videos?.at(-1)?.aprovacao?.em).localeCompare(String(b.videos?.at(-1)?.aprovacao?.em)))){
  const revisao=d.videos?.at(-1)?.aprovacao;
  if(!revisao?.em||!revisao.finalidade||!d.modo)continue;
  const ateAceite=chamadas.filter(x=>x.demanda===d.id&&x.em<=revisao.em);
  if(!ateAceite.length||ateAceite.some(x=>!Number.isFinite(x.entrada)||!Number.isFinite(x.saida)))continue;
  const tokens=ateAceite.reduce((n,x)=>n+x.entrada+x.saida,0);
  const chave=JSON.stringify([d.cliente,d.projeto,d.modo,revisao.finalidade,d.pedidoAtual]);
  const anteriores=comparaveis.get(chave)||[];
  if(anteriores.length>=8){
   const sorted=[...anteriores].sort((a,b)=>a-b),m=Math.floor(sorted.length/2);
   const mediana=sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2;
   if(mediana>0&&tokens>2*mediana){
    const e=d.historico.findLast(e=>e.acao==='Registrou conferência interna por versão');
    if(e)encontrados.push({chave:d.id+'/consumo/'+e.n,demanda:d.id,cliente:d.cliente,tipo:'Consumo acima da referência do ensaio',nota:tokens+' tokens até o aceite; mediana '+mediana+' em '+anteriores.length+' entregas anteriores deste cliente, projeto, fluxo, rodada e finalidade.',dono:d.dono,evento:e.n,emFonte:e.em});
   }
  }
  anteriores.push(tokens);comparaveis.set(chave,anteriores);
 }
 avisos.exec('BEGIN IMMEDIATE');
 try{avisos.exec('UPDATE avisos SET ativo=0 WHERE ativo=1');
 for(const a of encontrados)avisos.prepare('INSERT INTO avisos VALUES(?,?,1) ON CONFLICT(chave) DO UPDATE SET ativo=1').run(a.chave,JSON.stringify({...a,detectado:new Date(agora).toISOString()}));
 avisos.exec('COMMIT')}catch(e){avisos.exec('ROLLBACK');throw e}
 }
 function lerChamadas(demandas){
 const ids=new Map(demandas.map(d=>[d.id,d]));
 const chamadas=[];let ilegivel=0;
 const principal=path.join(root,'chamadas-equipe.jsonl'),pasta=path.join(root,'medicoes-importadas'),vistos=new Set();
 const arquivos=[principal,...(fs.existsSync(pasta)?fs.readdirSync(pasta).filter(n=>n.endsWith('.jsonl')&&ids.has(n.slice(0,-6))).map(n=>path.join(pasta,n)):[])];
 for(const arquivo of arquivos)if(fs.existsSync(arquivo))for(const line of fs.readFileSync(arquivo,'utf8').split(/\n/).filter(Boolean)){
 try{const x=JSON.parse(line),chave=JSON.stringify([x.demanda,x.inicio,x.area,x.papel]);
 if(arquivo!==principal&&(vistos.has(chave)||path.basename(arquivo)!==x.demanda+'.jsonl'))continue;
 vistos.add(chave);chamadas.push({demanda:x.demanda,cliente:ids.get(x.demanda)?.cliente||null,area:x.area,papel:x.papel,rodada:x.rodada,versao:x.versao??null,em:x.inicio,entrada:x.entrada??null,saida:x.saida??null,ms:x.ms,filaMs:x.filaMs??null,estado:x.estado,memorias:x.memorias||[]})}catch{ilegivel++}
 }
 return {chamadas,ilegivel}
 }
 function painel(){
 const demandas=ler(),{chamadas,ilegivel}=lerChamadas(demandas);
 const uso=demandas.map(d=>{const a=chamadas.filter(x=>x.demanda===d.id);
 const medidas=a.filter(x=>Number.isFinite(x.entrada)&&Number.isFinite(x.saida));
 return {id:d.id,cliente:d.cliente,modo:d.modo||null,dono:d.dono,estado:d.estado,chamadas:a.length,medidas:medidas.length,tokens:medidas.length?medidas.reduce((n,x)=>n+x.entrada+x.saida,0):null,usoPorVersaoDisponivel:a.filter(x=>x.versao!==null).length,renderMs:(d.videos||[]).map(v=>v.renderMs??null),aceite:d.videos?.at(-1)?.aprovacao?.finalidade||null}});
 return {em:new Date().toISOString(),avisos:avisos.prepare('SELECT * FROM avisos ORDER BY rowid DESC').all().map(r=>({...JSON.parse(r.json),ativo:!!r.ativo})),uso,chamadas,ilegivel};
 }
 return {checar,painel,fechar(){op.close();avisos.close()}};
}
