const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function abrangePautas(instrucao,evidencias){
 const alvos=Array.from(instrucao.matchAll(/\b(?:pauta|post|episodio|peca)s?\s+(\d+(?:(?:\s*,\s*|\s+e\s+)\d+)*)/gu),m=>m[1].match(/\d+/g).map(Number)).flat();
 return !alvos.length||evidencias.every(e=>alvos.includes(e.numero));
}
function aberturaPedida(fonte,passagem,pautas){
 if(typeof fonte!=='string')return false;
 for(const frase of require('./afirmacoes.cjs').units(fonte)){
  const literal=normalize(passagem).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const instrucao=normalize(frase).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const i=instrucao.indexOf(literal);
  if(i<0||!abrangePautas(normalize(frase),pautas))continue;
  const antes=instrucao.slice(0,i);
  if(/\b(?:repita|repetir|mantenha|preserve|use sempre)\b/u.test(antes)&&!/\b(?:nao|nunca|evite|sem)\b/u.test(antes))return frase;
 }
 return false;
}
function registrarCombinado(pautas,instrucoes){
 const protegidas=pautas.filter((p,i)=>instrucoes[i]).map(p=>p.numero);
 return {recorrenciaPedida:protegidas.length===pautas.length,...(protegidas.length?{pautasCombinadas:protegidas,instrucoesDaEquipe:[...new Set(instrucoes.filter(Boolean))]}:{})};
}
function alvoDoGrupo(grupo,pautas=grupo.pautas){
 const ordenadas=pautas.slice().sort((a,b)=>a.numero-b.numero);
 const protegidas=new Set(grupo.pautasCombinadas||[]);
 const deslocadas=new Set((grupo.trechosForaDoAssunto||[]).map(p=>p.numero));
 const origem=ordenadas.find(p=>protegidas.has(p.numero))||ordenadas.find(p=>!deslocadas.has(p.numero))||ordenadas[0];
 return {origem,alterar:ordenadas.filter(p=>(p!==origem||deslocadas.has(p.numero))&&!protegidas.has(p.numero))};
}
function conferirAssuntoDoTrecho(grupo,pecas,consultar){
 if(grupo.nome!=='Trecho repetido na copy'||grupo.recorrenciaPedida)return;
 const {object,string}=require('../consulta-editorial.cjs');
 const fichas=grupo.pautas.filter(p=>!grupo.pautasCombinadas?.includes(p.numero)).map(p=>{
  const f=pecas.find(f=>f.numero===p.numero);
  return f&&{numero:p.numero,titulo:f.titulo,objetivo:f.objetivo,acao:f.acao,passagem:p.acao,copy:f.copy};
 }).filter(Boolean);
 if(!fichas.length)return;
 const campos=Object.fromEntries(fichas.map(f=>['pauta'+f.numero,object({relacao:{type:'string',enum:['pertinente','outro assunto','incerta']},temaLiteral:string,motivo:string})]));
 const parecer=consultar('Confira em cada ficha se a passagem repetida desenvolve o tema ou a ação previstos. Leia a copy ao redor. Uma história pode ilustrar o assunto se a ligação estiver explicada. Use outro assunto somente quando identificar a mudança concreta de assunto, cite um trecho literal do título, objetivo ou ação que estabelece o tema e explique o desvio. Quando a ligação for incerta ou faltar contexto, use incerta. Avalie também a primeira ocorrência. '+JSON.stringify(fichas),object(campos));
 grupo.pertinenciaAConferir=fichas.flatMap(f=>{
  const r=parecer['pauta'+f.numero];
  if(r?.relacao!=='incerta'||!r.motivo?.trim())return [];
  return [{numero:f.numero,trecho:f.passagem,motivo:r.motivo.trim(),versao:versaoDaPertinencia(f)}];
 });
 grupo.trechosForaDoAssunto=fichas.flatMap(f=>{
  const r=parecer['pauta'+f.numero];
  if(r?.relacao!=='outro assunto'||!r.motivo?.trim()||!r.temaLiteral?.trim()||r.temaLiteral.trim().length<6||![f.titulo,f.objetivo,f.acao].some(s=>s?.includes(r.temaLiteral)))return [];
  return [{numero:f.numero,trecho:f.passagem,tema:r.temaLiteral,motivo:r.motivo.trim()}];
 });
}
function monthlyPatterns(pieces,mandates=[]){
 const aberturas=new Map();
 for(const p of pieces){
  const frase=String(p.copy||'').trim().split(/(?<=[.!?])\s+|\n/u)[0];
  const chave=normalize(frase).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const palavras=chave.split(' ');
  const conteudo=new Set(palavras.filter(t=>t.length>=3&&!/^(?:uma|umas|uns|que|com|para|sua|seu|seus|suas|nos|nas|dos|das|pelo|pela|por|como|qual|isso|essa|esse)$/u.test(t)));
  if(palavras.length<9&&(palavras.length<5||conteudo.size<3))continue;
  if(!aberturas.has(chave))aberturas.set(chave,[]);
  aberturas.get(chave).push({numero:p.numero,acao:frase});
 }
 const repetidas=[...aberturas.values()].filter(p=>p.length>=2).map(pautas=>({
  nome:'Mesma frase de abertura',campo:'copy',pautas,
  ...registrarCombinado(pautas,pautas.map(p=>mandates.map(t=>aberturaPedida(t,p.acao,[p])).find(Boolean))),
  orientacao:'Conserve a primeira ocorrência. Reescreva somente a copy da outra pauta, a partir do episódio ou assunto específico daquela ficha. Preserve a fala autêntica se o briefing a exigir.'
 }));
 // Uma inserção curta pode mudar a frase de abertura e preservar o restante.
 const janelas=new Map(),pares=new Set();
 for(const p of pieces){
  for(const frase of String(p.copy||'').split(/(?<=[.!?])\s+|\n/u)){
   if(/^(?:Fonte|Elaboração|Créditos):/iu.test(frase.trim()))continue;
   const palavras=[...frase.matchAll(/[\p{L}\p{N}]+/gu)];
   for(let i=0;i+9<=palavras.length;i++){
    const janela=palavras.slice(i,i+9),tokens=janela.map(m=>normalize(m[0]));
    if(new Set(tokens.filter(t=>t.length>=4)).size<4)continue;
    const chave=tokens.join(' ');
    const anterior=janelas.get(chave);
    if(!anterior){janelas.set(chave,{numero:p.numero,frase,palavras,i});continue}
    const par=anterior.numero+'-'+p.numero;
    if(anterior.numero===p.numero||pares.has(par)||repetidas.some(g=>!g.recorrenciaPedida&&[anterior.numero,p.numero].every(n=>g.pautas.some(q=>q.numero===n))))continue;
    let tamanho=9;
    while(palavras[i+tamanho]&&anterior.palavras[anterior.i+tamanho]&&normalize(palavras[i+tamanho][0])===normalize(anterior.palavras[anterior.i+tamanho][0]))tamanho++;
    const trecho=(s,t,idx)=>s.slice(t[idx].index,t[idx+tamanho-1].index+t[idx+tamanho-1][0].length);
    const passagem=trecho(frase,palavras,i);
    const obrigatoria=mandates.some(t=>aberturaPedida(t,passagem,[anterior,p]));
    if(obrigatoria)continue;
    const partes=[anterior,p];
    const combinado=registrarCombinado(partes,partes.map(item=>mandates.map(t=>aberturaPedida(t,passagem,[item])).find(Boolean)));
    pares.add(par);
    repetidas.push({nome:'Trecho repetido na copy',campo:'copy',pautas:[{numero:anterior.numero,acao:trecho(anterior.frase,anterior.palavras,anterior.i)},{numero:p.numero,acao:passagem}],...combinado,orientacao:'Preserve o tema e os dados da peça. Refaça a passagem compartilhada com a outra pauta e confira a nova copy completa.'});
   }
  }
 }
 const groups=[
  {name:'Pedir ao leitor a próxima pauta ou uma dúvida',matches:(action,copy)=>/qual (?:informacao|assunto|tema|desses assuntos|deles|dessas frentes).{0,90}(?:gostaria|merece|aprofund|conhecer melhor)|(?:pergunta|duvida).{0,45}gostaria de ver abordad|(?:votar|votar no repertorio|escolher uma prioridade).{0,55}(?:gostaria de ler|frentes de conteudo)|(?:comentar|enviar|deixar|deixe) (?:uma |sua )?(?:pergunta|duvida)/.test(action+' '+copy)},
  {name:'Observar ou apontar o destaque visual de um projeto',matches:action=>/(?:detalhe de luz|do plano geral ao recorte|do conjunto ao detalhe|em dois enquadramentos|observar nas imagens|iluminacao mais chama atencao|onde a luz chama atencao)/.test(action)}
 ];
 return groups.flatMap(g=>{
  const pautas=[];
  for(const p of pieces){
   const acao=g.matches(normalize(p.acao),'')?p.acao:require('./afirmacoes.cjs').units(p.copy).find(frase=>g.matches('',normalize(frase)));
   if(acao)pautas.push({numero:p.numero,acao});
  }
  if(pautas.length<3)return [];
  const instrucoes=pautas.map(p=>mandates.map(t=>aberturaPedida(t,p.acao,[p])).find(Boolean));
  return [{nome:g.name,pautas,...registrarCombinado(pautas,instrucoes),orientacao:'Confira se as pautas têm finalidades distintas ou se a recorrência faz parte de uma série combinada.'}];
 }).concat(repetidas);
}
function instrucaoDeRecorrencia(trecho,mandates,evidencias){
 if(typeof trecho!=='string'||trecho.trim().length<12)return '';
 for(const fonte of mandates){
  if(typeof fonte!=='string')continue;
  const frases=require('./afirmacoes.cjs').units(fonte);
  for(const frase of frases){
   if(!frase.includes(trecho.trim()))continue;
   const instrucao=normalize(frase);
   const pedido=/\b(?:repita|repetir|repetir sempre|use sempre|em cada (?:post|episodio|pauta|publicacao)|(?:em |n?[ao]s? )?tod[oa]s? (?:[oa]s? )?(?:posts|episodios|pautas|publicacoes|pecas)|ao (?:final|fim) de cada)\b/u.exec(instrucao);
   if(!pedido||/\b(?:nao|nunca|evite|dispensavel|sem precisar)\b[^,;.!?]{0,65}$/u.test(instrucao.slice(0,pedido.index)))continue;
   if(/\b(?:nao|nunca|evite)\s+(?:repita|repetir|use|usar|peca|pedir|convide|convidar)\b/u.test(instrucao))continue;
   const termos=new Set((normalize(trecho).match(/[a-z]{4,}/g)||[]).filter(t=>!['repita','repetir','sempre','todos','todas','cada','posts','publicacoes','pecas','episodios','pautas','final','para','sobre','manter','mantenha','mesmo','mesma','campanha','serie','leitor','publico','equipe','conteudo','pessoas','pessoa','voce','deve','devem'].includes(t)).map(t=>t.slice(0,5)));
   if(!abrangePautas(instrucao,evidencias))continue;
   const confirmaAcao=e=>{
    const palavras=(normalize(e.acao).match(/[a-z]{4,}/g)||[]).map(t=>t.slice(0,5));
    return new Set(palavras.filter(t=>termos.has(t))).size>=2;
   };
   if(evidencias.every(confirmaAcao))return frase;
  }
 }
 return '';
}
function confirmedGroups(plan,suggestions,mandates=[]){
 const groups=[];
 for(const g of suggestions||[]){
  const evidence=new Map();
  for(const e of g.pautas){
   const p=plan.pecas.find(p=>p.numero===e.numero);
   if(p&&e.trecho.trim().length>=8&&[p.acao,p.copy,p.roteiro].some(t=>t?.includes(e.trecho)))evidence.set(e.numero,{numero:e.numero,acao:e.trecho});
  }
  if(evidence.size>=3){
   const pautas=[...evidence.values()];
   const combinado=registrarCombinado(pautas,pautas.map(p=>instrucaoDeRecorrencia(g.combinadoLiteral,mandates,[p])));
   const instrucao=combinado.instrucoesDaEquipe?.[0];
   groups.push({nome:g.finalidade,pautas,orientacao:g.avaliacao,...combinado,...(instrucao?{instrucaoDaEquipe:instrucao}:{})});
  }
 }
 return groups;
}
function versaoDaPertinencia(f){
 return require('node:crypto').createHash('sha256').update(JSON.stringify([f.titulo,f.objetivo,f.acao,f.copy])).digest('hex');
}
function conferirCopyFinal(pecas,orientacoes,conferencias=[]){
 for(const p of pecas){
  delete p.repeticoesNaCopy;
  const vigentes=(p.pertinenciaDaCopy||[]).filter(e=>e.versao===versaoDaPertinencia(p)&&p.copy?.includes(e.trecho)&&!orientacoes.some(o=>aberturaPedida(o,e.trecho,[p])));
  if(vigentes.length){
   p.pertinenciaDaCopy=vigentes;
   p.repeticoesNaCopy=vigentes.map(e=>e.aviso);
  }else delete p.pertinenciaDaCopy;
 }
 for(const grupo of monthlyPatterns(pecas,orientacoes).filter(g=>g.campo==='copy'&&!g.recorrenciaPedida)){
  const {origem:primeira,alterar:outras}=alvoDoGrupo(grupo);
  const origem=pecas.find(p=>p.numero===primeira.numero);
  for(const ocorrencia of outras){
   const p=pecas.find(p=>p.numero===ocorrencia.numero);
   const aviso='A passagem “'+ocorrencia.acao+'” também aparece na pauta '+origem.numero+' · '+origem.titulo+' · '+(origem.tarefa?'tarefa indicada '+origem.tarefa:'tarefa sem vínculo confirmado')+'. Consulte a copy dessa pauta antes de ajustar a passagem.';
   (p.repeticoesNaCopy??=[]).push(aviso);
  }
 }
 for(const grupo of conferencias){
  for(const e of grupo.pertinenciaAConferir||[]){
   const p=pecas.find(f=>f.numero===e.numero);
   if(!p||versaoDaPertinencia(p)!==e.versao||!p.copy?.includes(e.trecho)||orientacoes.some(o=>aberturaPedida(o,e.trecho,[p])))continue;
   const outras=grupo.pautas.filter(f=>f.numero!==e.numero).map(f=>pecas.find(x=>x.numero===f.numero)).filter(Boolean);
   const consultar=outras.map(f=>'pauta '+f.numero+' · '+f.titulo+' · '+(f.tarefa?'tarefa '+f.tarefa:'tarefa sem vínculo confirmado')).join(', ');
   const aviso='Conferir a relação de “'+e.trecho+'” com o tema desta pauta. '+e.motivo+(consultar?' Para consultar a repetição identificada na redação anterior, veja '+consultar+'.':'');
   if(!p.repeticoesNaCopy?.includes(aviso)){
    (p.repeticoesNaCopy??=[]).push(aviso);
    (p.pertinenciaDaCopy??=[]).push({trecho:e.trecho,versao:e.versao,aviso});
   }
  }
 }
}
function escopoDaRefacao(grupos,pecas){
 const porNumero=new Map(pecas.map(p=>[p.numero,p]));
 const campos=new Map(),motivos={};
 for(const grupo of grupos){
  if(grupo.recorrenciaPedida)continue;
  const ocorrencias=grupo.pautas.filter(p=>porNumero.has(p.numero)).slice().sort((a,b)=>a.numero-b.numero);
  const {origem:primeira,alterar:seguintes}=alvoDoGrupo(grupo,ocorrencias);
  for(const p of seguintes){
   const somenteCopy=grupo.campo==='copy'&&campos.get(p.numero)!=='ficha';
   campos.set(p.numero,somenteCopy?'copy':'ficha');
   const referencia=p.numero===primeira.numero?ocorrencias.find(e=>e.numero!==p.numero)||primeira:primeira;
   const origem=porNumero.get(referencia.numero);
   const comparacao='Pauta '+origem.numero+' · '+origem.titulo+' · '+(origem.tarefa?'tarefa '+origem.tarefa:'sem tarefa vinculada')+'\n'+referencia.acao;
   const chave='Revisar '+p.numero+' · '+porNumero.get(p.numero).titulo;
   const desvio=grupo.trechosForaDoAssunto?.find(x=>x.numero===p.numero);
   const motivo=[grupo.nome,'Trecho desta pauta: '+p.acao,'Consultar '+comparacao,desvio?'Refaça o trecho conforme o tema “'+desvio.tema+'”. '+desvio.motivo:grupo.orientacao].filter(Boolean).join('\n');
   motivos[chave]=[motivos[chave],motivo].filter(Boolean).join('\n\n');
  }
 }
 return {numeros:[...campos.keys()].sort((a,b)=>a-b),somenteCopy:[...campos].filter(([,v])=>v==='copy').map(([n])=>n),motivos};
}
function conferirAcoesFinais(pecas,grupos){
 const porNumero=new Map(pecas.map(p=>[p.numero,p]));
 for(const p of pecas)delete p.repeticoesDeAcao;
 for(const grupo of grupos||[]){
  if(grupo.campo==='copy'||grupo.recorrenciaPedida)continue;
  const aindaIguais=grupo.pautas.filter(p=>{
   const ficha=porNumero.get(p.numero);
   return p.acao&&ficha&&[ficha.acao,ficha.copy,ficha.roteiro].some(t=>t?.includes(p.acao));
  }).sort((a,b)=>a.numero-b.numero);
  if(aindaIguais.length<3)continue;
  const alvos=alvoDoGrupo(grupo,aindaIguais);
  const origem=porNumero.get(alvos.origem.numero);
  for(const trecho of alvos.alterar){
   const pauta=porNumero.get(trecho.numero);
   const aviso=grupo.nome+' · “'+trecho.acao+'”. Consulte a pauta '+origem.numero+' · '+origem.titulo+' · '+(origem.tarefa?'tarefa '+origem.tarefa:'sem tarefa vinculada')+'. '+grupo.orientacao;
   (pauta.repeticoesDeAcao??=[]).push(aviso);
  }
 }
}
function combinadosPerdidos(grupos,antes,depois){
 const origem=new Map(antes.map(p=>[p.numero,p])),proposta=new Map(depois.map(p=>[p.numero,p]));
 const perdas=new Set();
 for(const grupo of grupos){
  for(const e of grupo.pautas){
   if(!e.acao||!(grupo.pautasCombinadas||[]).includes(e.numero))continue;
   for(const campo of grupo.campo==='copy'?['copy']:['acao','copy','roteiro']){
    if(origem.get(e.numero)?.[campo]?.includes(e.acao)&&!proposta.get(e.numero)?.[campo]?.includes(e.acao))perdas.add('Pauta '+e.numero+' · '+campo+' · '+e.acao);
   }
  }
 }
 return [...perdas];
}
function compararRepeticoes(antes,depois){
 function contar(grupos){
  const pares=new Map();
  for(const grupo of grupos.filter(g=>!g.recorrenciaPedida)){
   const numeros=[...new Set(grupo.pautas.map(p=>p.numero))].sort((a,b)=>a-b);
   for(const [i,n] of numeros.entries())for(const outro of numeros.slice(i+1)){
    if(grupo.pautasCombinadas?.includes(n)&&grupo.pautasCombinadas.includes(outro))continue;
    const chave=(grupo.campo==='copy'?'Copy':'Ação')+' · pautas '+n+' e '+outro;
    pares.set(chave,(pares.get(chave)||0)+1);
   }
  }
  return pares;
 }
 const anterior=contar(antes),atual=contar(depois),reduzidas=[],agravadas=[];
 for(const par of new Set([...anterior.keys(),...atual.keys()])){
  const de=anterior.get(par)||0,para=atual.get(par)||0;
  if(para!==de)(para<de?reduzidas:agravadas).push(par+' ('+de+' → '+para+')');
 }
 return {melhorou:reduzidas.length>0&&!agravadas.length,reduzidas,agravadas};
}
module.exports={monthlyPatterns,confirmedGroups,conferirCopyFinal,escopoDaRefacao,compararRepeticoes,conferirAcoesFinais,combinadosPerdidos};
module.exports.conferirAssuntoDoTrecho=conferirAssuntoDoTrecho;
