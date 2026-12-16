const campos=['titulo','abertura','corpo','final','laminas','telas'];
function alvo(pedido,formato){
 let s=pedido.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(formato==='email')s=s.replace(/\bassunto\b/g,'titulo').replace(/\b(?:preheader|previa da caixa de entrada)\b/g,'abertura');
 s=s.replace(/\bencerramento\b/gu,'fechamento');
 const candidatos=s.matchAll(/\b(?:so|somente|apenas) (?:(?:mud[ae]|troca|troque|ajust[ae]|alter[ae]|refaz|refaca|reescrev[ae]|revis[ae]|retir[ae]|remov[ae]|exclu[ai]|apaga|apague|tir[ae]) )?(?:n?[oa] )?(fechamento|final|abertura|titulo|corpo)\b/gu);
 let m;
 for(const candidato of candidatos){
  const antes=s.slice(0,candidato.index);
  if(/\b(?:preserv[ae]|mantenha|mantem|conserv[ae]|nao|sem mudar|sem alterar)\s*$/u.test(antes))continue;
  m=candidato;break;
 }
 if(!m)return null;
 const alvos=[m[1]],resto=s.slice(m.index+m[0].length);
 const lista=/\s*(?:,\s*(?:e\s+)?|e\s+)(?:n?[oa] )?(fechamento|final|abertura|titulo|corpo)\b/gy;
 for(let item;(item=lista.exec(resto));){
  if(/^\s+(?:nao|fica|ficam|deve|devem|permanece|permanecem|continua|continuam|sem|inalterad[oa]|igual|intact[oa])\b/u.test(resto.slice(lista.lastIndex)))break;
  alvos.push(item[1]);
 }
 const selecionados=[...new Set(alvos.map(c=>c==='fechamento'?'final':c))];
 return selecionados.length===1?selecionados[0]:selecionados;
}
function preservar(anterior,candidata,campo){
 const editaveis=new Set([campo].flat());
 const substituido=k=>editaveis.has(k)&&candidata[k]!=null;
 const conteudo={};
 for(const k of campos){
  const origem=substituido(k)?candidata:anterior;
  if(origem[k]!=null)conteudo[k]=origem[k];
 }
 const originais=anterior.conferencia||[],atuais=candidata.conferencia||[];
 const protegidos=new Set([...originais,...atuais].map(c=>c.field).filter(k=>!substituido(k)));
 const checks=[],reconferencias=[];
 for(const k of protegidos){
  const antes=originais.filter(c=>c.field===k),depois=atuais.filter(c=>c.field===k);
  // Exige cobertura do texto inteiro antes de substituir o histórico, inclusive para peças antigas sem parecer.
  const identico=typeof anterior[k]==='string'&&anterior[k]===candidata[k];
  const frases=identico?require('./work/multicliente/afirmacoes.cjs').units(anterior[k]):[];
  if(!frases.length||frases.length!==depois.length||!frases.every((f,i)=>f===depois[i].claim)){checks.push(...antes);continue}
  checks.push(...depois);
  const historico=[...antes];
  for(const c of depois){
   const indice=historico.findIndex(x=>x.claim===c.claim);
   const antigo=indice>=0?historico.splice(indice,1)[0]:null;
   if(!antigo||antigo.status!==c.status||antigo.id!==c.id||antigo.quote!==c.quote)
    reconferencias.push({campo:k,passagem:c.claim,antes:antigo,depois:c});
  }
 }
 checks.push(...atuais.filter(c=>substituido(c.field)));
 const faltas=[...editaveis].filter(k=>!substituido(k)).map(k=>'A proposta de edição não entregou o campo solicitado: '+k+'.');
 return {...conteudo,...(anterior.formato==='email'?{formato:'email',pendencias:anterior.pendencias}:{}),conferencia:checks,fontes:[...new Set(checks.filter(c=>c.status==='sustentada').map(c=>c.id))],...(reconferencias.length?{reconferenciasDosCamposMantidos:reconferencias}:{}),...(faltas.length?{falhasDeFormato:faltas}:{})};
}
function trechoDoPercurso(corpo,trecho,etapa){
 const passagem=trecho?.trim();
 if(!passagem||!corpo.includes(passagem))return false;
 if(!/^pavimentos?$/iu.test(etapa))return true;
 const movimentoVertical=/\b(?:içamento|içad[ao]s?|içar|elevação|elevad[ao]s?|erguid[oa]s?)\b/iu;
 const local=/\b(?:andar(?:es)?|pavimentos?|pisos?)\b/iu;
 const operacao=/\b(?:chega\p{L}*|subir|sobe\p{L}*|sobem|levad\p{L}*|levar|receb\p{L}*|transport\p{L}*|posicion\p{L}*|movimenta\p{L}*|montagem|instala\p{L}*)/iu;
 const frases=passagem.split(/[.!?;\n]+/u);
 return frases.some(f=>movimentoVertical.test(f)||(local.test(f)&&operacao.test(f)));
}
function redigirCampos(anterior,alvos,contexto,regras,infer){
 const selecionados=[alvos].flat();
 const camposOriginais=Object.fromEntries(['titulo','abertura','corpo','final'].map(k=>[k,anterior[k]||'']));
 const paraRedacao={...camposOriginais};
 const {ajustes=[],...dados}=contexto;
 for(const ajuste of ajustes){
  if(selecionados.includes(ajuste.campo)&&ajuste.passagem)paraRedacao[ajuste.campo]=paraRedacao[ajuste.campo].replaceAll(ajuste.passagem,'').trim();
 }
 const percurso=require('./work/multicliente/fases-do-pedido.cjs').percursoPedido(contexto.pedido);
 const camposDeResposta=percurso.length&&selecionados.includes('corpo')?[...selecionados,'perguntaParaEquipe']:selecionados;
 const conferirPercurso=camposDeResposta.includes('perguntaParaEquipe')&&contexto.transicoesParaConferir?.some(t=>t.fonte&&t.paragrafo?.trim());
 if(conferirPercurso){
  camposDeResposta.push('trechoDaOrigem','trechoDoDestino');
  dados.conferenciaDoPercurso='Em trechoDaOrigem e trechoDoDestino, transcreva do corpo a passagem que explica a operação em cada ponta do percurso. Deixe ambos vazios se precisar perguntar à equipe.';
 }
 const schema={type:'object',properties:Object.fromEntries(camposDeResposta.map(k=>[k,{type:'string'}])),required:camposDeResposta,additionalProperties:false};
 const instrucao='A equipe pediu uma alteração localizada na peça. Redija somente os campos indicados. Leia os demais para garantir a continuidade do texto. A versão anterior informa o que estava escrito; fatos precisam de apoio nas referências. Se a equipe pediu retirar uma afirmação, não a recoloque como exemplo ou negação. Responda à abertura e respeite os trechos a manter. Deixe um campo vazio apenas se o pedido solicitar sua retirada. Use os trechos documentais para explicar as ações na ordem registrada e com o responsável correto. Escreva para o público. Títulos de arquivos, identificadores e explicações da revisão ficam fora da peça.';
 const pedido=contexto.pedido.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const manterCampanha=/\b(?:mantem|mantenha|preserv[ae]|conserv[ae])\s+(?:(?:a mesma|a atual|a)\s+)?campanha\b/u.test(pedido);
 const nomesDeCampanha=texto=>[...texto.matchAll(/\bcampanha\s+[“"'‘]([^”"'’\n]{2,140})[”"'’]/giu)].map(m=>m[1].trim());
 const nomesOriginais=manterCampanha?[...new Set(nomesDeCampanha(Object.values(camposOriginais).join('\n')))]:[];
 const permiteVazio=k=>{
  const campo=k==='final'?'(?:final|fechamento|encerramento)':k;
  const remover=new RegExp('^(?:(?:por favor|pode|so|apenas|somente)[, ]+)*(?:remov[ae]r?|retir[ae]r?|exclu(?:a|i|ir)|apag(?:a|ar|ue)|elimin[ae]r?|tir[ae]r?) (?:so |apenas |somente )?(?:o |a )?'+campo+'(?: (?:da (?:legenda|peca|copy)|do (?:texto|email)))?(?: (?:inteir[oa]|por completo))?$','u');
  return pedido.split(/[.;!\n]+|\s+e\s+(?=(?:preserv|mantenh|conserv))/u).some(s=>remover.test(s.trim()));
 };
 let motivo='';
 let percursoDaTentativa;
 for(let i=0;i<2;i++){
  const sobrePergunta=camposDeResposta.includes('perguntaParaEquipe')?' Verifique se as referências explicam as duas pontas do percurso solicitado e a passagem entre elas, no alcance do pedido. Uma descrição geral pode bastar para explicar um processo geral. Se faltar uma informação indispensável para responder, escreva em perguntaParaEquipe uma pergunta específica sobre essa lacuna e deixe os campos públicos vazios. Se as fontes bastarem, entregue a redação e deixe a pergunta vazia.':'';
  const resposta=infer(regras+' '+instrucao+sobrePergunta+' '+JSON.stringify({...dados,...(nomesOriginais.length===1&&{campanhaQueAEquipePediuParaManter:nomesOriginais[0]}),anterior:paraRedacao,camposAEditar:selecionados,revisao:ajustes.map(a=>({campo:a.campo,motivo:a.motivo||'Faltou apoio documental. Reconstrua a passagem com as fontes disponíveis.'})),ajuste:motivo,tentativaDePercursoParaRevisar:percursoDaTentativa}),schema,{effort:'medium'});
  if(sobrePergunta&&resposta?.perguntaParaEquipe?.trim())return {semEdicao:resposta.perguntaParaEquipe.trim(),pergunta:resposta.perguntaParaEquipe.trim()};
  if(selecionados.some(k=>typeof resposta?.[k]!=='string'||(!resposta[k].trim()&&!permiteVazio(k)))){
   motivo='Faltou o texto de um campo solicitado. Entregue a redação de cada campo a editar.';continue;
  }
  if(selecionados.every(k=>resposta[k].trim()===camposOriginais[k].trim())){
   motivo='Os campos voltaram iguais à versão anterior. Aplique a alteração solicitada.';continue;
  }
  const revisados={...camposOriginais,...Object.fromEntries(selecionados.map(k=>[k,resposta[k]]))};
  if(conferirPercurso){
   const faltante=['trechoDaOrigem','trechoDoDestino'].findIndex((k,i)=>!trechoDoPercurso(revisados.corpo,resposta[k],percurso[i]));
   if(faltante>=0){
    percursoDaTentativa={corpo:revisados.corpo,extremidade:percurso[faltante],trechoIndicado:resposta[['trechoDaOrigem','trechoDoDestino'][faltante]],orientacao:'Releia a tentativa e o parágrafo da fonte. Se a ação já estiver clara, copie literalmente do corpo o trecho correspondente. Caso contrário, refaça a explicação com o que está documentado.'};
    motivo='O corpo precisa explicar a operação em '+percurso[faltante]+'. Confira o parágrafo do documento sobre a transição e localize a ação no próprio texto.';continue;
   }
  }
  if(nomesOriginais.length===1){
   const nome=nomesOriginais[0].toLocaleLowerCase('pt-BR'),texto=Object.values(revisados).join('\n').toLocaleLowerCase('pt-BR');
   if(!texto.includes(nome)||nomesDeCampanha(texto).some(n=>n!==nome)){
    motivo='A equipe pediu para manter a campanha. Confira o nome na versão original e preserve a identidade da campanha ao alterar o campo.';continue;
   }
  }
  return {...revisados,pendencias:'',stories:[]};
 }
 return {semEdicao:motivo};
}
function conferirRepeticao(peca,pedido,protegidas){
 const {expressoesRepetidas,frasesPedidasEmTodosOsBlocos,descreverRepeticao}=require('./parecer-da-versao.cjs');
 const pedidas=frasesPedidasEmTodosOsBlocos(pedido);
 const preservados={...peca};
 for(const campo of [peca.campoEditado].flat())delete preservados[campo];
 const fixos=expressoesRepetidas(preservados,protegidas,pedidas);
 return expressoesRepetidas(peca,protegidas,pedidas).map(item=>{
  const foraDoPedido=fixos.some(f=>f.vezes===item.vezes&&f.trecho===item.trecho);
  return descreverRepeticao(item)+(foraDoPedido?' A repetição está nos campos preservados. Ampliar a edição exige um novo pedido.':' Conferir o campo editado e conservar o sentido de cada etapa.');
 });
}
function reconferirLiterais(checks,anteriores,campos,refs,infer){
 const {acceptable,condicaoDocumentada}=require('./work/multicliente/afirmacoes.cjs');
 return checks.map(c=>{
  if(c.status!=='pendente'||condicaoDocumentada(c.claim,refs))return c;
  const anterior=anteriores.find(a=>a.field===c.field&&a.claim===c.claim&&a.status==='sustentada'&&a.quote===c.claim);
  if(!anterior)return c;
  const fonte=refs.find(f=>f.id===anterior.id&&f.type!=='instrução da equipe'&&f.type!=='cadastro de tarefa'&&acceptable(c.claim,f,anterior.quote));
  if(!fonte)return c;
  const i=fonte.text.indexOf(anterior.quote);
  const origem=fonte.text.slice(Math.max(0,i-420),i+anterior.quote.length+420);
  const resposta=infer('Uma leitura aceitou esta passagem literal e outra pediu conferência. Leia a passagem no documento e no novo parágrafo. A frase continua se referindo ao mesmo sujeito, situação e período? Se o documento apresenta hipótese, exemplo fictício ou situação histórica e a peça os trata como fato atual, marque falso. Decida apenas sobre a frase indicada e explique a decisão.'+JSON.stringify({frase:c.claim,documento:fonte.title,origem,paragrafo:campos[c.field]}),{type:'object',properties:{mesmoContexto:{type:'boolean'},motivo:{type:'string'}},required:['mesmoContexto','motivo'],additionalProperties:false});
  const motivo=resposta?.motivo?.trim();
  if(!motivo)return c;
  return resposta.mesmoContexto===true?{...anterior,reconferencia:motivo}:{...c,motivo};
 });
}
function divergenciaNoParecer(parecer,peca,percurso=[]){
 const alterados=[peca.campoEditado].flat().map(k=>String(peca[k]||''));
 if(!alterados.some(s=>s.trim()))return percurso.length&&parecer.decisao==='seguir para revisão humana'?'Os campos editados estão vazios. Falta explicar o percurso solicitado.':'';
 const trecho=parecer.trechoDaEdicao?.trim();
 if(!trecho||!alterados.some(s=>s.includes(trecho)))return 'O trecho citado precisa aparecer em um dos campos alterados nesta versão.';
 if(percurso.length&&parecer.decisao==='seguir para revisão humana'){
  for(const [i,chave] of ['trechoDaOrigem','trechoDoDestino'].entries()){
   const passagem=parecer[chave]?.trim();
   if(!alterados.some(s=>trechoDoPercurso(s,passagem,percurso[i])))return 'O parecer encaminhou a edição sem localizar nos campos alterados uma passagem que explique a operação em '+percurso[i]+'.';
  }
 }
 const publico=campos.map(k=>peca[k]||'').join('\n');
 for(const m of parecer.parecer.matchAll(/(?:cont[eé]m|mant[eé]m|ainda (?:traz|menciona)|inclui|repete)\s+(?:(?:a |o |uma |um )?(?:referência|menção|expressão|frase|termo|nome)\s*(?:a[oà]?|à|de)?\s*)?[“"'‘]([^“”"'‘’\n]+)[”"'’]/giu)){
  if(/\b(?:não|nem)\s+(?:mais\s+)?$/iu.test(parecer.parecer.slice(0,m.index)))continue;
  if(!publico.toLocaleLowerCase('pt-BR').includes(m[1].toLocaleLowerCase('pt-BR')))return 'O parecer atribuiu à versão final a expressão “'+m[1]+'”. Ela não foi localizada no texto entregue.';
 }
 return '';
}
module.exports={alvo,preservar,conferirRepeticao,redigirCampos,reconferirLiterais,divergenciaNoParecer};
