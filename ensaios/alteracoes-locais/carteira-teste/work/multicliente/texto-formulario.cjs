const campos=new Set(['74','80','296','297','29208','38116','40030']);
const marcaDeOpcao=/[☐☑☒]|\[\s*[xX]?\s*\]/u;
const inicioDeExemplo=/\b(?:exemplos?\s*:|ex\.\s*:|por exemplo\s*[:,])/iu;
function leituraDeQuestionario(texto=''){
 if(!marcaDeOpcao.test(texto)&&!(texto.includes('?')&&inicioDeExemplo.test(texto)))return {};
 return {leitura:'O trecho contém perguntas e exemplos ou opções. Para atribuir um objetivo ou uma preferência ao cliente, identifique a resposta preenchida ou a opção marcada que sustenta a atribuição. Quando faltar a resposta no trecho, registre o que ainda precisa ser confirmado.'};
}
function respostasDoQuestionario(texto){
 const linhas=texto.split(/\r?\n/u).map(l=>l.trim()).filter(Boolean);
 return linhas.flatMap((linha,i)=>{
  const preenchida=/\bresposta(?: preenchida)?\s*:\s*/iu.exec(linha);
  if(preenchida&&inicioDeExemplo.test(linha.slice(0,preenchida.index)))return [];
  const resposta=preenchida?linha.slice(preenchida.index+preenchida[0].length):linha;
  const literal=resposta.split(inicioDeExemplo,1)[0].replace(/\s*\($/u,'').trim();
  const partes=literal.split(/([☐☑☒]|\[\s*[xX]?\s*\])/u);
  if(partes.length===1){
   if(literal.includes('?')||!/[\p{L}\p{N}]/u.test(literal))return [];
   if(preenchida)return [literal];
   const instrucao=/^(?:\d+(?:\.\d+)*[.)]?\s+|indique\b|assinale\b|selecione\b|marque\b|descreva\b|informe\b)/iu;
   return i>0&&/[?:]$/u.test(linhas[i-1])&&!inicioDeExemplo.test(linhas[i-1])&&!instrucao.test(linha)&&!literal.endsWith(':')?[literal]:[];
  }
  const marcadas=[];
  for(let i=1;i<partes.length;i+=2)if(/[☑☒x]/iu.test(partes[i])&&partes[i+1].trim())marcadas.push((partes[i]+partes[i+1]).trim());
  return marcadas;
 });
}
function contemRespostaDoQuestionario(texto,prova){
 return /[\p{L}\p{N}]/u.test(prova.replace(marcaDeOpcao,''))&&respostasDoQuestionario(texto).some(r=>r.includes(prova));
}
function textoPlano(valor){
 const entidades={amp:'&',nbsp:' ',lt:'<',gt:'>',quot:'"',apos:"'"};
 return String(valor??'').replace(/<\/?[a-z][\w:-]*(?:\s+[^<>]*?)?\s*\/?>/giu,' ')
  .replace(/&(amp|nbsp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/giu,(original,chave)=>{
   const nome=chave.toLowerCase();
   if(nome[0]!=='#')return entidades[nome];
   const n=nome.startsWith('#x')?Number.parseInt(nome.slice(2),16):Number(nome.slice(1));
   return n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):original;
  }).replace(/\s+/gu,' ').trim();
}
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
  const descricao=textoPlano(typeof form.description==='string'?form.description:'');
  const modeloDeStory=Number(form.formId??form.form?.id)===10&&form.form?.name==='Post Único: Story, Reel, Short, TikTok';
  function visitar(obj,caminho){
   if(!obj||typeof obj!=='object')return;
   for(const [chave,v] of Object.entries(obj)){
    const campoDoStory=modeloDeStory&&caminho==='form'&&(chave==='97'||chave==='24106');
    const linhaDeStory=chave==='29208'&&Number(form.formId??form.form?.id)===20&&/^form\.300\.(\d+)$/u.exec(caminho);
    const redacaoDaPeca=chave==='73492'&&Number(form.formId??form.form?.id)===6029&&/^form\.73488\.\d+$/u.test(caminho);
    if(/^\d+$/.test(chave)&&typeof v==='string'){
     const documentoGoogle=/(?:^|[\s"'=>(])(https:\/\/docs\.google\.com\/document\/d\/[\w-]+)(?=[/?#\s"'<)]|$)/gu;
     const urls=new Set(Array.from(v.matchAll(documentoGoogle),m=>m[1]));
     for(const url of urls){
      if(!trechos.some(t=>t.caminho===caminho+'.'+chave&&t.url===url))trechos.push({campo:chave,caminho:caminho+'.'+chave,uso:'documento vinculado',url,texto:url});
     }
     if(!(campos.has(chave)||campoDoStory||redacaoDaPeca||(chave==='1'&&form.form?.name==='Post Único: Feed')))continue;
     const visivel=textoPlano(v);
     const texto=urls.size?visivel.replace(/https:\/\/docs\.google\.com\/document\/d\/[\w-]+(?:[/?#][^\s<>]*)?/gu,'').replace(/\s+/gu,' ').trim():visivel;
     if(linhaDeStory&&texto){
      const anexos=Array.isArray(obj['291'])?[...new Set(obj['291'].map(a=>String(a?.id??'')).filter(id=>/^[1-9]\d*$/u.test(id)))]:[];
      trechos.push({campo:chave,caminho:caminho+'.'+chave,uso:'prévia da imagem',peca:'Story '+(Number(linhaDeStory[1])+1),...(anexos.length&&{anexos}),texto:texto.slice(0,1500)});
      continue;
     }
     if(redacaoDaPeca&&texto){
      trechos.push({campo:chave,caminho:caminho+'.'+chave,uso:'redação da peça',peca:textoPlano(obj['73489']),texto:texto.slice(0,1500)});
      continue;
     }
     const uso=chave==='296'||chave==='97'?'orientação de criação':chave==='24106'?'prévia da imagem':'texto registrado';
     if(texto.length>=12&&!trechos.some(t=>t.campo===chave&&t.texto===texto.slice(0,1500)))trechos.push({campo:chave,...(descricao&&texto===descricao&&form.form?.name?{descricaoDaPeca:true,formatoDoFormulario:form.form.name}:{}),caminho:caminho+'.'+chave,uso,texto:texto.slice(0,1500)});
    }else if(/^\d+$/.test(chave)&&typeof v==='object')visitar(v,caminho+'.'+chave);
   }
  }
  visitar(valores?.form,'form');
  const formato=typeof form.form?.name==='string'?form.form.name.trim():'';
  if(trechos.length)resultado.push({id:form.id,...(formato&&{formato}),reviewStatus:form.reviewStatus,trechos:trechos.slice(0,12)});
 }
 return resultado;
}
function comFormulario(fonte,formularios){
 if(!formularios?.length)return fonte;
 const rotulos={'orientação de criação':'Orientação de criação · ','prévia da imagem':'Prévia do formulário, pode incluir instruções de montagem · ','redação da peça':'Campo de redação, pode incluir direção de arte · '};
 const texto=formularios.flatMap(f=>f.trechos.map(t=>(rotulos[t.uso]||'')+(t.peca?t.peca+' · ':'')+'Formulário '+f.id+', campo '+t.campo+(t.anexos?.length?', anexos '+t.anexos.join(', '):'')+' · '+t.texto+(t.uso==='documento vinculado'?' · Link para documento editável. Para citar o conteúdo ou atribuir aprovação a uma versão, confira o documento e a revisão correspondente.':''))).join('\n');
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
 const formularios=(documento.formularios||[]).filter(f=>f.id&&Object.hasOwn(revisoes,f.reviewStatus)).map(f=>[f.id,f.formato,revisoes[f.reviewStatus]].filter(Boolean).join(' · '));
 if(!documento.task)return {};
 const estado={situacaoDaTarefa:situacoes[documento.estado],revisoesDoFormulario:formularios.join('\n')};
 const recibos=documento.recibosDoHistorico;
 if(Number.isInteger(recibos?.localizados)&&Number.isInteger(recibos.selecionados)&&Array.isArray(documento.revisoes)){
  const fontes=documento.revisoes.filter(h=>h.formulario&&h.recibo&&h.transcricao&&h.rev&&Array.isArray(h.eventos));
  const quantidade=new Set(fontes.map(h=>String(h.formulario))).size;
  estado.historicoConsultado=recibos.localizados?'Recibos localizados: '+recibos.localizados+'. Selecionados nesta consulta: '+recibos.selecionados+'. Formulários com transcrição conferida: '+quantidade+'.':'Nenhum recibo de histórico localizado na pasta consultada.';
  if(documento.limiteHistorico)estado.historicoConsultado+=' '+documento.limiteHistorico;
 }
 return estado;
}
function perguntasDeDistribuicao(packet,pedido,referencias){
 const ids=require('./tarefas-citadas.cjs').tarefasCitadas(pedido);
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
function objetivosDocumentados(fontes,pedido){
 const ids=require('./tarefas-citadas.cjs').tarefasCitadas(pedido);
 return fontes.flatMap(s=>{
  if(s.type!=='briefing de tarefa'||String(s.estado)==='40'||!ids.has(String(s.task)))return [];
  const briefing=s.text.split('Texto registrado na tarefa')[0];
  const objetivo=briefing.match(/Objetivo e direcionamento do post\s*:\s*([\s\S]+?)(?=\s+(?:Leitura estratégica|Direções obrigatórias|Story complementar|Descrição do tipo de tarefa)|$)/iu)?.[1]?.trim();
  if(!objetivo)return [];
  const direcoes=briefing.match(/Direções obrigatórias\s*:?\s*([\s\S]+?)(?=\s+(?:Canais\s*:|Descrição do tipo de tarefa)|$)/iu)?.[1]||'';
  const publico=direcoes.match(/(?:^|\s)Público\s*:\s*([^.!?\n]+[.!?]?)/iu)?.[1]?.trim();
  const restricoesDeRedacao=direcoes.split(/(?<=[.!?])\s+|\n+/u).map(s=>s.trim()).filter(s=>/^Não (?:usar|escrever|empregar|prometer|afirmar|mencionar)\b/iu.test(s));
  return [{tarefa:s.task,fonte:s.id,objetivo,...(publico?{publico}:{}),...(restricoesDeRedacao.length?{restricoesDeRedacao}:{})}];
 });
}
function evidenciasDoIndicador(texto){
 const frases=require('./afirmacoes.cjs').units(texto);
 const percentual=s=>/\d\s*%/u.test(s);
 const amostra=/\b(?:amostra|pesquisa|levantamento|estudo)\s+(?:incluiu|considerou|abarcou|abrangeu|ouviu|entrevistou|avaliou|analisou|foi realizad[oa])\b/iu;
 const limite=/\b(?:amostra|pesquisa|levantamento|estudo|dados?|resultados?)\s+(?:não (?:permite[m]?|representa[m]?|demonstra[m]?|comprova[m]?|abrange[m]?|inclui|incluem)|se (?:restringe[m]?|limita[m]?))\b/iu;
 return frases.filter((s,i)=>percentual(s)||/^(?:Fonte|Elaboração)\s*:/iu.test(s)||
  amostra.test(s)&&percentual(frases[i+1]||'')||limite.test(s)&&percentual(frases[i-1]||''))
  .map(s=>s.replace(/\s+#\p{L}[\s\S]*$/u,'').trim()).join(' ');
}
function fonteDaComparacao(fonte,packet,perguntas){
 if(!perguntas||String(fonte.task)!==String(perguntas.considerados.tarefa)||fonte.type!=='briefing de tarefa')return fonte;
 const [briefing,registrado]=fonte.text.split('Texto registrado na tarefa');
 if(!registrado&&!fonte.historicoDoPedido)return fonte;
 const documento=packet.dropbox?.sources?.find(d=>String(d.task)===String(fonte.task)&&d.path===fonte.caminho);
 const recortes=[];
 for(const f of documento?.formularios||[])for(const t of f.trechos||[]){
  if(t.uso!=='texto registrado'||!t.texto.includes('%'))continue;
  const trecho=evidenciasDoIndicador(t.texto);
  if(trecho)recortes.push('Formulário '+f.id+', campo '+t.campo+(t.descricaoDaPeca&&t.formatoDoFormulario?' · descrição da peça · '+t.formatoDoFormulario:'')+' · '+trecho);
 }
 const saida={...fonte,text:[briefing.trim(),...new Set(recortes)].join('\n')};
 if(fonte.historicoDoPedido){
  // Na geração nova, o histórico identifica a edição sem fornecer a legenda de referência.
  saida.historicoDoPedido={...fonte.historicoDoPedido,formularios:fonte.historicoDoPedido.formularios.map(f=>({
   ...f,eventos:f.eventos.filter(e=>e&&typeof e==='object').map(({ordem,autor,data,acao,campo})=>({ordem,autor,data,acao,campo}))
  }))};
 }
 return saida;
}
module.exports={leituraDeQuestionario,respostasDoQuestionario,contemRespostaDoQuestionario,textoPlano,perguntasDeDistribuicao,objetivosDocumentados,textosFormularios,comFormulario,complementarArquivo,estadosDaFonte,descricoesDosFormularios,descricoesEmOutrasTarefas,fonteDaComparacao,evidenciasDoIndicador};
