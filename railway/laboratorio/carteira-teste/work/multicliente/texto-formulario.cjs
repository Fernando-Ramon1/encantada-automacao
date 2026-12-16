const campos=new Set(['74','80','296','297','29208','38116','40030']);
function descricoesDosFormularios(documento,tarefa){
 const forms=documento.forms?.items||documento.forms;
 if(!Array.isArray(forms))return [];
 return forms.filter(f=>Number(f.ctcTaskId)===tarefa&&f.id&&f.form?.name&&typeof f.description==='string'&&f.description.trim().length>=60)
  .map(f=>({id:f.id,nome:f.formName,formato:f.form.name,assinatura:require('node:crypto').createHash('sha256').update(f.description).digest('hex')}));
}
function descricoesEmOutrasTarefas(documentos){
 const grupos=new Map();
 for(const d of documentos){
  for(const f of d.descricoesDosFormularios||[]){
   if(!grupos.has(f.assinatura))grupos.set(f.assinatura,new Map());
   grupos.get(f.assinatura).set(d.task+'/'+f.id,{fonte:d.key,tarefa:d.task,formulario:f.id,nome:f.nome,formato:f.formato});
  }
 }
 return [...grupos.values()].map(grupo=>[...grupo.values()]).filter(itens=>new Set(itens.map(x=>x.tarefa)).size>1);
}
function textosFormularios(documento){
 const todos=documento.forms?.items||documento.forms;
 if(!Array.isArray(todos))return [];
 const ids=[documento.task_id,documento.task?.id,documento.id].filter(id=>id!=null).map(String);
 if(!ids.length||!ids.every(id=>/^\d+$/u.test(id)&&id===ids[0]))return [];
 const resultado=[];
 for(const form of todos){
  if(String(form.ctcTaskId)!==ids[0])continue;
  let valores=form.values;
  if(typeof valores==='string'){try{valores=JSON.parse(valores)}catch{continue}}
  const trechos=[];
  const textoPlano=v=>v.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
  const descricao=textoPlano(typeof form.description==='string'?form.description:'');
  function visitar(obj,caminho){
   if(!obj||typeof obj!=='object')return;
   for(const [chave,v] of Object.entries(obj)){
    if((campos.has(chave)||(chave==='1'&&form.form?.name==='Post Único: Feed'))&&typeof v==='string'){
     const texto=textoPlano(v);
     if(texto.length>=12&&!trechos.some(t=>t.campo===chave&&t.texto===texto.slice(0,1500)))trechos.push({campo:chave,...(descricao&&texto===descricao&&form.form?.name?{descricaoDaPeca:true,formatoDoFormulario:form.form.name}:{}),caminho:caminho+'.'+chave,uso:chave==='296'?'orientação de criação':'texto registrado',texto:texto.slice(0,1500)});
    }else if(/^\d+$/.test(chave)&&typeof v==='object')visitar(v,caminho+'.'+chave);
   }
  }
  visitar(valores?.form,'form');
  if(trechos.length)resultado.push({id:form.id,reviewStatus:form.reviewStatus,trechos:trechos.slice(0,12)});
 }
 return resultado;
}
function comFormulario(fonte,formularios){
 if(!formularios?.length)return fonte;
 const texto=formularios.flatMap(f=>f.trechos.map(t=>(t.uso==='orientação de criação'?'Orientação de criação · ':'')+'Formulário '+f.id+', campo '+t.campo+' · '+t.texto)).join('\n');
 return {...fonte,formularios,excerpt:fonte.excerpt+'\nTexto registrado na tarefa da época. Aprovação, autoria e vigência exigem verificação própria.\n'+texto.slice(0,4500)};
}
function complementarArquivo(cliente,docs,indice){
 return docs.map(d=>{
  const r=indice[cliente]?.[d.task];
  if(!r||r.rev!==d.rev||r.arquivo!==d.id||r.path!==d.path)return d;
  if(!d.formularios?.length)return comFormulario(d,r.formularios);
  // O acervo confirma a mesma revisão. Conserve caminhos e campos mais completos da leitura ao vivo.
  const formularios=d.formularios.map(f=>{
   const arquivo=r.formularios.find(a=>a.id===f.id);
   if(!arquivo)return f;
   const trechos=(f.trechos||[]).map(t=>{
    const igual=arquivo.trechos.find(a=>a.campo===t.campo&&a.texto===t.texto&&(!a.caminho||!t.caminho||a.caminho===t.caminho));
    return igual?{...igual,...t}:t;
   });
   const faltantes=arquivo.trechos.filter(a=>!trechos.some(t=>t.campo===a.campo&&t.texto===a.texto));
   return {...f,trechos:[...trechos,...faltantes]};
  });
  const ausentes=r.formularios.filter(a=>!formularios.some(f=>f.id===a.id));
  return {...d,formularios:[...formularios,...ausentes]};
 });
}
function estadosDaFonte(documento){
 const situacoes={10:'Ativa',20:'Pausada',30:'Concluída',40:'Cancelada'};
 const revisoes={0:'Não enviado para revisão',10:'Aguardando revisão',20:'Rejeitado',30:'Aprovado com ressalvas',40:'Aprovado'};
 const formularios=(documento.formularios||[]).filter(f=>f.id&&Object.hasOwn(revisoes,f.reviewStatus)).map(f=>f.id+' · '+revisoes[f.reviewStatus]);
 return documento.task?{situacaoDaTarefa:situacoes[documento.estado],revisoesDoFormulario:formularios.join('\n')}:{}; 
}
function perguntasDeDistribuicao(packet,pedido,referencias){
 const ids=new Set(String(pedido).match(/\b\d{6,9}\b/gu)||[]);
 const perguntas=[];
 for(const d of packet.dropbox?.sources||[]){
  if(!ids.has(String(d.task))||String(d.estado)==='40')continue;
  if(referencias&&(!d.path||!referencias.some(r=>String(r.task)===String(d.task)&&r.type==='briefing de tarefa'&&r.caminho===d.path)))continue;
  for(const f of d.formularios||[])for(const t of f.trechos||[]){
   if(t.uso!=='texto registrado')continue;
   for(const [texto] of String(t.texto||'').matchAll(/\bQuem\s+[^?!;.\n]{1,110}\?/giu)){
    if(f.id&&t.campo!=null)perguntas.push({texto,tarefa:d.task,formulario:f.id,campo:t.campo});
   }
  }
 }
 for(const considerados of perguntas.filter(p=>/^Quem (?:é|foi) (?:considerad[oa]|cogitad[oa]|indicad[oa])\?$/iu.test(p.texto))){
  const destinatarios=perguntas.find(p=>p.tarefa===considerados.tarefa&&p.formulario===considerados.formulario&&/\b(?:recebem?|assume|assumiu)\b[^?]*\bprojetos?\b/iu.test(p.texto));
  if(destinatarios)return {considerados,destinatarios};
 }
 return null;
}
module.exports={perguntasDeDistribuicao,textosFormularios,comFormulario,complementarArquivo,estadosDaFonte,descricoesDosFormularios,descricoesEmOutrasTarefas};
