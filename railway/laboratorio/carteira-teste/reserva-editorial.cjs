const {createHash}=require('node:crypto');
const reservas=require('./reservas-editoriais.json');
function digitos(texto){
 const palavras=texto.replace(/\\[nrt]/g,' ').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
 const hashes=[];
 for(let i=0;i+9<=palavras.length;i++)hashes.push(createHash('sha256').update(palavras.slice(i,i+9).join(' ')).digest('hex'));
 return hashes;
}
function obter(chave,cliente,ator){
 if(!chave)return null;
 const r=reservas[chave];
 if(ator!=='Operador · perfil de ensaio'||!Object.hasOwn(reservas,chave)||r.cliente!==cliente)throw Error('Reserva incompatível com este ensaio.');
 const carteira=Object.values(reservas).filter(s=>s.cliente===cliente&&(s.uso==='aceite'||s.protegerNosEnsaiosDoCliente===true));
 const protegidas=[r,...carteira];
 return {...r,tarefasReservadas:[...new Set(protegidas.map(s=>String(s.tarefa)))],arquivosDropbox:[...new Set(protegidas.flatMap(s=>s.arquivosDropbox||[]))],hashes:[...new Set(protegidas.flatMap(s=>s.hashes))]};
}
function coincide(texto,reserva){
 const protegidos=new Set(reserva.hashes);
 return digitos(texto).some(h=>protegidos.has(h));
}
function citaTarefaReservada(texto,retidas){
 for(const m of texto.matchAll(/https?:\/\/app\.ekyte\.com\/#\/forms\/task\/(\d+)(?=\/|[?#"'\s)]|$)/giu)){
  if(retidas.has(m[1]))return true;
 }
 const citacoes=texto.matchAll(/\btarefa\s*(?:n[º°.]?\s*)?[#:]?\s*(\d+)\b|["'](?:task|taskId|task_id|tarefa)["']\s*:\s*"?(\d+)\b|[/\\]TAREFAS[/\\]+(\d+)(?=[_ /\\"'])/giu);
 for(const m of citacoes)if(retidas.has(m[1]||m[2]||m[3]))return true;
 return false;
}
function filtrarMemoria(lista,reserva){
 if(!reserva)return lista;
 const retidas=new Set((reserva.tarefasReservadas||[reserva.tarefa]).map(String));
 return lista.filter(item=>{
  const texto=JSON.stringify(item);
  return !citaTarefaReservada(texto,retidas)&&!coincide(texto,reserva);
 });
}
function filtrar(packet,reserva){
 if(packet.client!==reserva.cliente)throw Error('Pacote de outro cliente na reserva.');
 const retidas=new Set(reserva.tarefasReservadas||[String(reserva.tarefa)]);
 const arquivos=new Set(reserva.arquivosDropbox||[]);
 const semConteudoReservado=item=>{
  const texto=JSON.stringify(item);
  return !citaTarefaReservada(texto,retidas)&&!coincide(texto,reserva);
 };
 const manter=x=>{
  if([x.task,x.tarefa,x.id].some(id=>retidas.has(String(id))))return false;
  if(arquivos.has(x.id)||arquivos.has(x.file_id))return false;
  for(const caminho of [x.path,x.path_display,x.caminho,x.arquivo]){
   const pasta=typeof caminho==='string'&&caminho.match(/(?:^|[/\\])TAREFAS[/\\](\d+)(?=[_ /\\]|$)/iu);
   if(pasta&&retidas.has(pasta[1]))return false;
  }
  return semConteudoReservado(x);
 };
 const filtrado={...packet};
 if(Array.isArray(packet.dropbox?.excluidos))filtrado.dropbox={...packet.dropbox,excluidos:packet.dropbox.excluidos.filter(manter)};
 for(const [conector,campo] of [['dropbox','sources'],['ekyte','tasks'],['ekyte','projects'],['ekyte','verificacoesDeTarefa'],['read_ai','excerpts']]){
  const origem=packet[conector];
  if(Array.isArray(origem?.[campo]))filtrado[conector]={...filtrado[conector],[campo]:origem[campo].filter(campo==='projects'?semConteudoReservado:manter)};
 }
 if(Array.isArray(packet.reportei?.sources)){
  const sources=packet.reportei.sources.map(s=>Array.isArray(s.posts)?{...s,posts:s.posts.filter(manter)}:s).filter(manter);
  filtrado.reportei={...packet.reportei,sources};
 }
 return filtrado;
}
function diagnosticarCoincidencia(resposta,reserva){
 const protegidos=new Set(reserva.hashes);
 const comuns=texto=>[...new Set(digitos(texto).filter(h=>protegidos.has(h)))].sort();
 const campos=[];
 function visitar(valor,caminho){
  if(typeof valor==='string'){
   const hashes=comuns(valor);
   if(hashes.length)campos.push({campo:caminho,grupos:hashes.length,assinatura:createHash('sha256').update(hashes.join('\n')).digest('hex')});
  }else if(valor&&typeof valor==='object'){
   for(const [k,v] of Object.entries(valor))visitar(v,caminho?caminho+'.'+k:k);
  }
 }
 visitar(resposta,'');
 return {campos,gruposNaRespostaSerializada:comuns(JSON.stringify(resposta)).length};
}
function redigirComReserva(gerar,prompt,schema,opcoes,reserva,registrar){
 const resposta=gerar(prompt,schema,opcoes);
 if(!reserva||!coincide(JSON.stringify(resposta),reserva))return resposta;
 registrar('A proposta gerada coincidiu com a referência reservada. A Redação recebeu novamente somente a entrada original.',diagnosticarCoincidencia(resposta,reserva));
 const instrucao=' Redija uma proposta independente. Organize as informações em outra ordem. Ao apresentar um produto, desenvolva primeiro uma característica documentada e distribua a identificação do modelo e a descrição técnica por frases distintas. Preserve os termos técnicos necessários. Use somente as evidências do pedido.';
 const nova=gerar(prompt+instrucao,schema,opcoes);
 if(coincide(JSON.stringify(nova),reserva)){
  registrar('A segunda proposta também coincidiu com a referência reservada.',diagnosticarCoincidencia(nova,reserva));
  const erro=Error('Ensaio retido: coincidência na segunda proposta gerada.');
  erro.code='PROPOSTA_COINCIDENTE_COM_RESERVA';
  throw erro;
 }
 return nova;
}
module.exports={digitos,obter,coincide,filtrar,filtrarMemoria,redigirComReserva};
