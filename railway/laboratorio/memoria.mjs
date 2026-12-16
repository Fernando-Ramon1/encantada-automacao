import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const db=new DatabaseSync(path.join(process.env.PILOT_STORE||'/data','memoria.sqlite'));
db.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS registro(id TEXT PRIMARY KEY, demanda TEXT NOT NULL, tipo TEXT NOT NULL, corpo TEXT NOT NULL); CREATE INDEX IF NOT EXISTS registro_demanda ON registro(demanda)');
const get=id=>JSON.parse(db.prepare('SELECT corpo FROM registro WHERE id=?').get(id)?.corpo||'null');
const todos=tipo=>db.prepare('SELECT corpo FROM registro WHERE tipo=? ORDER BY rowid').all(tipo).map(r=>JSON.parse(r.corpo));
const agora=()=>new Date().toISOString();
const salvar=r=>db.prepare('UPDATE registro SET corpo=? WHERE id=?').run(JSON.stringify(r),r.id);
function inserir(r){db.prepare('INSERT INTO registro VALUES(?,?,?,?)').run(r.id,r.demanda,r.tipo,JSON.stringify(r));return r}
const texto=(s,limite=2500)=>typeof s==='string' && s.trim().length>0 && s.length<=limite;
export function contexto(d,area,papel){
 if(papel==='Maestro'||papel==='Curadoria de hipótese')return [];
 const cargo=papel.startsWith('Gerência')?'gerente':'funcionário';
 const ensaio=d.historico?.[0]?.autor==='Operador · perfil de ensaio';
 const autorizado=r=>{
  const ultima=r.eventos?.filter(e=>e.novo).at(-1);
  if(!ultima?.autor||ultima.novo!=='confirmado')return false;
  return ultima.autor!=='Supervisão simulada · ensaio'||ensaio;
 };
 return todos('aprendizado').filter(r=>autorizado(r)&&r.estado==='confirmado'&&r.cliente===d.cliente&&r.area===area&&r.papeis.includes(cargo)&&(r.alcance==='cliente'||r.demanda===d.id)).map(r=>({id:r.id,versao:r.eventos.length,metodo:r.metodo}));
}
export function ficha(d){
 const itens=db.prepare('SELECT corpo FROM registro WHERE demanda=? ORDER BY rowid DESC').all(d.id).map(r=>JSON.parse(r.corpo));
 return {itens,versoes:d.versoes.map(v=>({n:v.n,texto:v.texto})),acompanhamento:d.videos?.map(v=>({versao:v.versao,hash:v.hash,estado:itens.some(r=>r.tipo==='resultado'&&r.autor!=='Supervisão simulada · ensaio'&&r.hash===v.hash&&r.versao===v.versao)?'Fonte registrada para conferência':'Aguardando evidência posterior'}))||[]};
}
function origem(d,n){
 const v=d.versoes.find(x=>x.n===n);if(!v)throw Error('Escolha uma versão desta demanda.');
 const anterior=d.versoes.find(x=>x.n===v.anterior);
 return {versao:v.n,proposta:v.texto,antes:anterior?.texto??null,briefing:d.briefing,pedido:d.pedido,videos:(d.videos||[]).filter(x=>x.versao===n).map(x=>x.hash)};
}
export function trechosDeOrientacao(parecer){
 const aceiteIsolado=/^(?:(?:(?:a|o) )?(?:arte|texto|peça|copy|roteiro|entrega|versão)(?: final)? (?:foi |está )?aprovad[oa]|aprovad[oa](?: (?:pela|pelo) cliente)?|(?:a |o )?cliente aprovou(?: (?:a|o) (?:versão|entrega|arte|texto|peça|roteiro)(?: final)?)?|ok|de acordo)[.!]*$/iu;
 return parecer.split(/(?<=[.!?])\s+|\n+/u).map(s=>s.trim()).filter(s=>s&&!aceiteIsolado.test(s));
}
export async function propor(d,x,gerar){
 if(!texto(x.parecer)||!['Marketing','Audiovisual','Criação','Processos','Performance'].includes(x.area)||!['cliente','demanda'].includes(x.alcance)||!Array.isArray(x.papeis)||!x.papeis.length||!x.papeis.every(p=>['gerente','funcionário'].includes(p)))throw Error('Confira parecer, área, alcance e destinatários.');
 const o=origem(d,x.versao),em=agora(),autor=x.teste===true?'Supervisão simulada · ensaio':'Fernando';
 const r=inserir({id:randomUUID(),tipo:'aprendizado',demanda:d.id,cliente:d.cliente,projeto:d.projeto,area:x.area,alcance:x.alcance,papeis:[...new Set(x.papeis)],fonte:o,parecer:x.parecer.trim(),autor,em,estado:'em análise',eventos:[{em,autor,acao:'Registrou parecer literal'}]});
 try{const proposta=trechosDeOrientacao(r.parecer).length?await gerar(r):{semOrientacao:true};
 if(typeof proposta==='object'&&proposta.semOrientacao){r.estado='precisa de esclarecimento';r.eventos.push({em:agora(),autor:'IA',acao:'Não identificou orientação explícita no parecer'});salvar(r);return r}
 if(!texto(proposta))throw Error('Hipótese ausente');
 r.metodo=proposta.trim();r.estado='hipótese';r.eventos.push({em:agora(),autor:'IA',acao:'Propôs método',metodo:r.metodo})}
 catch(e){r.estado='falha na proposta';r.eventos.push({em:agora(),autor:'Sistema',acao:'Preservou o parecer após falha na geração'})}
 salvar(r);return r;
}
export function decidir(d,x){
 const r=get(x.id);
 if(!r||r.tipo!=='aprendizado'||r.demanda!==d.id||r.eventos.length!==x.revisao||!texto(x.motivo))throw Error('Decisão desatualizada ou incompleta.');
 const alvo={confirmar:'confirmado',reverter:'revertido',restaurar:'confirmado'}[x.acao];
 if(!({hipótese:['confirmar'],confirmado:['reverter'],revertido:['restaurar']}[r.estado]||[]).includes(x.acao))throw Error('Transição indisponível.');
 r.eventos.push({em:agora(),autor:x.teste===true?'Supervisão simulada · ensaio':'Fernando',acao:x.acao,motivo:x.motivo.trim(),anterior:r.estado,novo:alvo});
 r.estado=alvo;salvar(r);return r;
}
export function acompanhar(d,x){
 const video=d.videos?.find(v=>v.hash===x.hash&&v.versao===x.versao);
 if(!video||!texto(x.resultado)||!texto(x.fonte,1000)||!texto(x.periodo,150))throw Error('Indique a versão, a fonte, o período e o resultado observado.');
 return inserir({id:randomUUID(),tipo:'resultado',demanda:d.id,cliente:d.cliente,versao:video.versao,hash:video.hash,resultado:x.resultado.trim(),fonte:x.fonte.trim(),periodo:x.periodo.trim(),autor:x.teste===true?'Supervisão simulada · ensaio':'Fernando',em:agora(),estado:'Relato registrado; vínculo e interpretação sujeitos a conferência'});
}
export async function avaliarResultado(d,x,gerar){
 const r=get(x.id);if(r?.tipo!=='resultado'||r.demanda!==d.id)throw Error('Resultado fora desta demanda');
 const anterior=todos('parecer posterior').find(p=>p.fonte===r.id);if(anterior)return anterior;
 const leitura=await gerar(r);
 const concorrente=todos('parecer posterior').find(p=>p.fonte===r.id);if(concorrente)return concorrente;
 return inserir({id:randomUUID(),tipo:'parecer posterior',demanda:d.id,cliente:d.cliente,versao:r.versao,hash:r.hash,fonte:r.id,...leitura,autor:'Gerência de Performance · IA',em:agora(),estado:'Interpretação proposta sobre o relato da supervisão'});
}
export function pendenciasPosteriores(){const feitos=new Set(todos('parecer posterior').map(x=>x.fonte));return todos('resultado').filter(x=>!feitos.has(x.id))}

export function aprendizadosRedacao(){
 return todos('aprendizado').filter(r=>r.area==='Marketing'&&r.papeis.includes('funcionário'));
}