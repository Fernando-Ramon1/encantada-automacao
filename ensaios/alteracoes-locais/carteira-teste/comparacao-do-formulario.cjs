const normal=s=>s.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();

function comparaPerguntasSemPrometer(frase,perguntas,destinatarios=[]){
 const inicial=perguntas?.considerados,final=perguntas?.destinatarios;
 if(!inicial?.formulario||inicial.formulario!==final?.formulario||!inicial.tarefa||inicial.tarefa!==final.tarefa||inicial.campo==null||final.campo==null||inicial.campo===final.campo)return false;
 const partes=[inicial.texto,final.texto];
 if(!partes.every(t=>typeof t==='string'&&/^Quem\s+[^.!?:;,\n]+\?$/iu.test(t)))return false;
 if(partes.some(t=>/\b(?:garant\p{L}*|assegur\p{L}*|sempre|automaticamente|para que|de modo que|faz com que)\b/iu.test(t)))return false;
 let instrucao=normal(frase).replace(/\.$/u,'');
 const publico=normal(destinatarios.join(' e '));
 if(publico&&instrucao.startsWith(publico+', '))instrucao=instrucao.slice(publico.length+2);
 const verbo=/^(?:comparem?|confrontem?|cruzem?|cotejem?|contrastem?) /u.exec(instrucao);
 if(!verbo)return false;
 const grupos=instrucao.slice(verbo[0].length);
 if(grupos===partes.map(t=>normal(t.slice(0,-1))).join(' com '))return true;
 return /^quem (?:é|foi) (?:considerado|indicado|cogitado)\?$/u.test(normal(inicial.texto))&&
  /^quem (?:recebe|recebeu|assume|assumiu|é escolhido|foi escolhido)\b/u.test(normal(final.texto))&&
  /^as pessoas consideradas com (?:as|aquelas) (?:efetivamente |realmente )?(?:escolhidas|selecionadas)$/u.test(grupos);
}
const verbo='(?:confiram?|verifiquem?|consultem?|examinem?)';
const registro='(?:o registro|os registros|a documentação)(?: da (?:decisão|escolha))?';
const criterio='(?:o critério|os critérios|a justificativa|o motivo) da (?:escolha|decisão)(?: final)?';
const consultaAoRegistro=new RegExp('^'+verbo+' (?:'+criterio+' (?:no registro|nos registros)(?: da decisão)?|'+registro+' para (?:identificar|verificar|conferir) '+criterio+')$','u');
function pedeConsultaAoRegistro(frase){
 // A instrução deixa em aberto a resposta. Uma premissa, um prazo ou o nome
 // de um documento específico exige o exame da frase completa com as fontes.
 const s=normal(frase).replace(/[.!]$/u,'');
 return consultaAoRegistro.test(s)||/^(?:procurem?|busquem?|identifiquem?|verifiquem?) nos registros (?:o motivo|o critério) que (?:justificou|orientou|motivou) a (?:escolha|decisão) final$/u.test(s);
}
function publicoDaAcao(objetivos=[]){
 const pares=objetivos.flatMap(o=>(o.acoesParaOLeitor||[o.objetivo||'']).map(a=>/(?:^|[.!?]\s+)(?:conduzir|orientar|incentivar|convidar|estimular) ([\p{L}&]+ e [\p{L}&]+) a \p{L}+/iu.exec(a)?.[1])
  .filter(par=>par&&typeof o.publico==='string'&&par.split(' e ').every(w=>o.publico.toLowerCase().split(/[\s,.]+/u).includes(w.toLowerCase()))));
 return new Set(pares).size===1?pares[0]:null;
}
function perguntaPelosDestinatarios(frase,criterios){
 const origem=criterios.perguntasDoFormulario?.destinatarios;
 if(!origem?.tarefa||!origem.formulario||origem.campo==null||typeof origem.texto!=='string')return false;
 // A pergunta pode pedir o critério como complemento. Uma causa, quantidade
 // ou restrição sobre os participantes exige avaliar a premissa separadamente.
 const referencia=/^quem recebe (os projetos|as oportunidades)( (?:mais )?estratégic[oa]s)?\?$/u.exec(normal(origem.texto));
 if(!referencia)return false;
 let texto=normal(frase);
 const ocasiao=normal(criterios.ocasiao||'');
 if(ocasiao)for(const artigo of ['no','na']){
  const prefixo=artigo+' '+ocasiao+', ';
  if(texto.startsWith(prefixo))texto=texto.slice(prefixo.length);
 }
 texto=texto.replace(/^(?:uma pergunta precisa ser feita|a pergunta é): /u,'').replace(/ e por qual critério\?$/u,'?');
 const pergunta=normal(origem.texto);
 return texto===pergunta||texto===pergunta.replace(' mais estratégic',' estratégic');
}
module.exports={comparaPerguntasSemPrometer,pedeConsultaAoRegistro,perguntaPelosDestinatarios,publicoDaAcao};
