function registrar(refs,packet,cliente){
 if(!cliente||packet.client!==cliente)throw Error('Consulta de outro cliente');
 const fontes=refs.filter(r=>r.text?.trim()).map(r=>{
  const candidatas=(packet.dropbox?.sources||[]).filter(d=>r.caminho&&d.path===r.caminho&&(!r.task||String(d.task)===String(r.task)));
  const d=candidatas.length===1?candidatas[0]:null;
  return {id:r.id,titulo:r.title,tipo:r.type,trechoConsultado:r.text,...(r.task?{tarefa:r.task}:{}),...(d?{arquivo:d.path,revisao:d.rev,projeto:d.project,coleta:d.limite||packet.dropbox.state}:{}),...(r.caminho&&!d?{limite:'Metadados do arquivo não conciliados neste recibo.'}:{}),...(r.id==='B'?{limite:'Pedido apresentado à IA; não equivale a documento independente ou aprovação.'}:{})};
 });
 return {cliente,em:new Date().toISOString(),alcance:'Referências fornecidas à gerência para formular esta pergunta. Não são fontes de uma entrega final nem comprovam ausência de informação no acervo completo.',fontes};
}
function registrarRecortes(recortes,refs,packet,cliente,identidade){
 if(identidade&&identidade.id!==cliente)throw Error('Identidade de outra conta');
 const identidadeFornecida=identidade&&recortes.some(([title,text])=>title==='Identidade da conta selecionada'&&text===JSON.stringify(identidade));
 const documentos=recortes.filter(([title,text])=>!(identidadeFornecida&&title==='Identidade da conta selecionada'&&text===JSON.stringify(identidade)));
 const fornecidas=documentos.map(([title,text],i)=>{const candidatas=refs.filter(r=>r.title===title&&r.text?.startsWith(text));return candidatas.length===1?{...candidatas[0],text}:{id:'RECORTE'+(i+1),title,type:'recorte não conciliado',text}});
 return {...registrar(fornecidas,packet,cliente),...(identidadeFornecida?{identidadeDaConta:structuredClone(identidade)}:{})};
}
function reunir(consultas,cliente){
 if(consultas.some(c=>c.cliente!==cliente))throw Error('Consultas de clientes diferentes');
 const identidades=[...new Map(consultas.filter(c=>c.identidadeDaConta).map(c=>[JSON.stringify(c.identidadeDaConta),c.identidadeDaConta])).values()];
 if(identidades.length>1||identidades.some(i=>i.id!==cliente))throw Error('Identidades divergentes nas consultas');
 return {cliente,em:new Date().toISOString(),alcance:'Recortes principais fornecidos à revisão que pediu informação. Não representam o acervo completo nem aprovação de conteúdo.',fontes:[...new Map(consultas.flatMap(c=>c.fontes).map(f=>[JSON.stringify(f),f])).values()],...(identidades.length?{identidadeDaConta:structuredClone(identidades[0])}:{})};
}
module.exports={registrar,registrarRecortes,reunir};
