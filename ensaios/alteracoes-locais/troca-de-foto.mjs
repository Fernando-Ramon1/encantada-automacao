import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const executar=promisify(execFile);
const editor=fileURLToPath(new URL('./edicao/substituir_foto.py',import.meta.url));
const editorMargem=fileURLToPath(new URL('./edicao/margem_texto.py',import.meta.url));
const editorLinha=fileURLToPath(new URL('./edicao/mesma_linha.py',import.meta.url));
const ativos=new Set();
const nomes={original:'original.imagem',nova:'substituta.imagem',indicacao:'indicacao.imagem',integra:'fotografia-integra.imagem',previa:'previa.png',carrossel:'carrossel-revisado.pdf'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function tipo(bytes){
 if(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
}
function salvar(dir,arquivo,dados){
 const tmp=path.join(dir,randomUUID()+'.tmp');
 fs.writeFileSync(tmp,dados);fs.renameSync(tmp,path.join(dir,arquivo));
}
export async function salvarPrevia(dir,candidata){
 const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[editor,'--dimensoes',path.join(dir,nomes.original),candidata],{timeout:30000});
 const [original,previa]=JSON.parse(stdout);
 if(original[0]!==previa[0]||original[1]!==previa[1]){
  const mensagem='A prévia tem '+previa.join(' × ')+' px. A lâmina original tem '+original.join(' × ')+' px. Refaça a edição no tamanho da lâmina.';
  salvar(dir,'pendencia-dimensoes.json',JSON.stringify({original,previa,mensagem}));
  throw Object.assign(Error(mensagem),{code:'DIMENSOES_DIVERGENTES'});
 }
 const bytes=fs.readFileSync(candidata);
 salvar(dir,nomes.previa,bytes);
 fs.rmSync(path.join(dir,'pendencia-dimensoes.json'),{force:true});
 return bytes;
}
function expressaoNaLinha(pedido){
 const m=String(pedido||'').trim().match(/^(?:(?:conseguimos|pode(?:mos)?|quero|precisamos)\s+)?(?:colocar|coloque|deixar|deixe|manter|mantenha)\s+(.{2,150}?)\s+(?:na mesma|em uma única|numa única) linha\s*[?.!]?$/iu);
 return m?.[1].replace(/^["'“‘]|["'”’]$/gu,'').trim();
}
export function pedeUniformizarLuz(pedido,esclarecimento){
 const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const trechos=normal(esclarecimento).split(/[.!?;\n]+/u);
 const luz='(?:luz|iluminacao|luminosidade|exposicao|brilho)';
 const objeto='(?:a |o |essa |esse |esta |este |da |do )?'+luz+'\\b';
 const preservar=new RegExp('\\b(?:sem|nao)\\s+(?:(?:quero|queremos|precisa|deve|pode|e para)\\s+)?(?:alter\\w*|mud\\w*|mex\\w*|uniformiz\\w*|equaliz\\w*|ajust\\w*|reduz\\w*|diminu\\w*|escurec\\w*)\\b[^.!?;,]{0,32}\\b'+luz+'\\b|\\b(?:preserv\\w*|mantenha|manter)\\s+'+objeto,'u');
 if(preservar.test(normal(pedido))||trechos.some(t=>preservar.test(t)))return false;
 const verbo='(?:deix(?:ar|e)|torn(?:ar|e))';
 const acao=new RegExp('\\b(?:uniformiz(?:ar|e)|equaliz(?:ar|e)|'+verbo+'\\s+uniforme)\\s+'+objeto+'|\\b'+verbo+'\\s+'+objeto+'\\s+(?:mais |bem )?uniforme\\b','u');
 return trechos.some(t=>{
  const m=acao.exec(t);
  return m&&!/\b(?:nao|sem)\s+(?:(?:quero|queremos|precisa|deve|pode|e para)(?:\s+que|\s+de)?\s+)?$/u.test(t.slice(0,m.index));
 });
}
function ajusteNaArte(dir){
 const arquivo=path.join(dir,'pedido.json');
 if(!fs.existsSync(arquivo))return '';
 const pedido=JSON.parse(fs.readFileSync(arquivo,'utf8')).pedido;
 if(expressaoNaLinha(pedido))return 'linha';
 const texto=pedido?.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()||'';
 // A troca da foto pode trazer uma instrução para preservar a tipografia.
 // Só uma solicitação de mudança na composição deve abrir a etapa de texto.
 const instrucoes=texto.split(/[.!?;\n,]+|\s+(?:mas|e tambem)\s+/u);
 const ordenaTextoEFoto=instrucoes.some(t=>
  /\b(?:subir|suba|mover|mova|colocar|coloque|levar|leve|reposicionar|deixar|deixe)\s+(?:o |a )?(?:texto|titulo|chamada|legenda)\b.{0,35}\b(?:antes|depois|acima|abaixo)\s+d[ao]\s+(?:foto|imagem|fotografia)\b/u.test(t)&&
  !/\b(?:nao|sem)\s+(?:precisa\s+)?(?:subir|suba|mover|mova|colocar|coloque|levar|leve|reposicionar|deixar|deixe)\b/u.test(t));
 if(ordenaTextoEFoto&&!/\b(?:trocar?|troque|substituir|substitua)\s+(?:a |essa |esta )?(?:foto|imagem|fotografia)\b/u.test(texto)){
  const reorganizar=/\btexto (?:para )?(?:antes|acima) da (?:foto|imagem)\b/u.test(texto)&&
   /\b(?:apenas|somente)\b.{0,40}\b(?:depois|abaixo) da (?:foto|imagem)\b/u.test(texto)&&
   /centraliz/u.test(texto)&&/reduz\w* (?:o )?tamanho da (?:foto|imagem)/u.test(texto)&&
   /diminu\w* (?:um pouco )?[ao] logo/u.test(texto)&&/\blink\b/u.test(texto)&&!/(?:sem|nao) (?:reduz|diminu|centraliz)/u.test(texto);
  return reorganizar?'ordenar-story':'composicao';
 }
 const pedeAjusteDeLinha=instrucoes.some(t=>{
  const termo=t.match(/\b(?:(?:mesma|unica) linha|quebras? de linha|linha de baixo|linha de cima)\b/u);
  if(!termo)return false;
  const antes=t.slice(0,termo.index);
  return !/(?:sem (?:mexer|alterar|mudar)|nao (?:mexa|altere|mude)|preserv(?:ar|e))\s+(?:(?:n?[ao]s?|as?|os?)\s+)?$/u.test(antes);
 });
 if(pedeAjusteDeLinha)return 'direcao';
 const trechos=texto.split(/[.!?;\n]+/);
 const ajuste=trechos.some(t=>/\b(?:texto|letras?|fonte|tipografia)\b/.test(t)&&/(?:aument|diminu|ampli|reduz|espac|margem|respiro|tamanho|tipograf)/.test(t)
   && !/(?:preserv|mantenh|manter|sem (?:mexer|alterar)|nao (?:mexa|altere)).{0,18}\b(?:texto|letras?|fonte)\b/.test(t));
 if(!ajuste){
  const trocaExplicita=instrucoes.some(t=>/\b(?:trocar?|troque|substitu(?:ir|a)|usar?|use|utilizar?|utilize|colocar?|coloque)\b.{0,55}\b(?:fotos?|fotografias?|imagens|imagem)\b/u.test(t)&&!/\b(?:sem|nao)\b.{0,12}\b(?:troc|substitu|us|utiliz|coloc)/u.test(t));
  if(trocaExplicita)return '';
  const subirGrupo=instrucoes.some(t=>/^\s*(?:por favor\s+)?(?:sobe|suba|subam|subir|levante|levantar)\s+(?:tudo|(?:todos os )?elementos|o (?:grupo|conjunto))\b/u.test(t));
  if(subirGrupo&&/\blink\b/u.test(texto)&&/\b(?:espaco|respiro|margem)\b/u.test(texto)){
   const limitado=/\b(?:exceto|menos|apenas|somente|preservar a posicao|sem mover|sem mexer|sem deslocar|nao (?:mexa|mexe|mova|move|suba|desloque)|mantenha|deixe .{0,20}no lugar)\b|\d\s*(?:px|pixels?|cm|mm|%)/u.test(texto);
   return limitado?'composicao':'subir-grupo';
  }
  const mudaTom=instrucoes.some(t=>/\b(?:escurec(?:er|a)|clare(?:ar|ie))\s+(?:o |a )?(?:foto|imagem|fundo)\b|\b(?:foto|imagem|fundo)\b.{0,30}\bmais (?:escur[oa]|clar[oa])\b/u.test(t));
  const mudaCorDoTexto=instrucoes.some(t=>/\b(?:texto|titulo|letras?)\s+(?:em |na cor )?(?:branc[oa]s?|pret[oa]s?)\b/u.test(t));
  if(mudaTom&&mudaCorDoTexto)return 'composicao';
  const falaDaFoto=/\b(?:foto|fotografia|imagem)\b/u.test(texto);
  const relataDefeito=/\b(?:mancha|reflexo|granulacao|desfoque|sombra|brilho excessivo|efeito da (?:camera|maquina fotografica))\b/u.test(texto);
  const pedeCorrecao=instrucoes.some(t=>Array.from(t.matchAll(/\b(?:melhorar|melhore|corrigir|corrija|retocar|retoque|remover|remova|reduzir|reduza)\b/gu))
   .some(m=>!/\b(?:sem|nao)(?:\s+precisa(?:mos)?(?:\s+de)?|\s+e\s+para)?\s*$/u.test(t.slice(0,m.index))));
  const ofereceOutra=trechos.some(t=>/\b(?:enviarei|mandarei|vou (?:enviar|mandar))\b.{0,50}\b(?:outra (?:foto|imagem)|(?:foto|imagem) (?:nova|melhor))\b/u.test(t)&&!/\bnao\s+(?:vou|enviarei|mandarei)\b/u.test(t));
  if(falaDaFoto&&relataDefeito&&pedeCorrecao&&!ofereceOutra)return 'retoque';
  const ajusteVisual=instrucoes.some(t=>/\b(?:contraste|enquadramento|cortad[oa]s?|recorte)\b/u.test(t)&&!/\b(?:manter|mantenha|preservar|preserve|sem alterar)\b.{0,22}\b(?:contraste|enquadramento|recorte)\b/u.test(t));
  if(ajusteVisual&&/\bcontraste\b/u.test(texto)&&/\brosas?\b/u.test(texto)&&!/\b(?:preservar?|manter|mantenha|sem mudar|nao alterar|fundo mais|escurecer o fundo|clarear o fundo)\b/u.test(texto))return 'contraste-rosa';
  if(ajusteVisual&&/\bcortad[oa]s?\b/u.test(texto)&&/\bcontinua(?:cao|r|dade)\b/u.test(texto))return 'recorte-lateral';
  return ajusteVisual?'composicao':'';
 }
 const ultimos=/\bultim[oa]s?\b/.test(texto)&&(/penultim/.test(texto)||/\b(dois|duas|2) ultim/.test(texto));
 const formas=/\b(?:formas?|faixas?|caixas?|botoes|itens)\b/.test(texto);
 const ampliar=/pouc[oa]|apertad|mais|aument|ampli|abrir|dar/.test(texto)&&/respiro|margem/.test(texto);
 const restricao=/reduz.{0,25}margem|diminu.{0,25}margem|menos (?:margem|respiro)|aument.{0,18}(?:letra|texto|fonte)|(?:trocar|substituir).{0,20}foto|sem (?:reduz|diminu)|(?:preserv|manten|manter).{0,20}(?:tamanho|corpo)|\b(?:px|pixels|pontos)\b/.test(texto);
 return ultimos&&formas&&ampliar&&!restricao?'margem':'direcao';
}
export function estadoDaArte(dir){
 const pendencia=path.join(dir,'pendencia-dimensoes.json');
 if(fs.existsSync(pendencia))return {titulo:'Refação da arte',estado:'Aguardando correção das dimensões',proximoArquivo:'direcao',texto:JSON.parse(fs.readFileSync(pendencia,'utf8')).mensagem};
 const ajuste=ajusteNaArte(dir);
 if(ajuste==='subir-grupo'){
  const titulo='Abrir espaço para o link';
  if(!fs.existsSync(path.join(dir,nomes.original)))return {titulo,estado:'Aguardando arte original',proximoArquivo:'original',texto:'Anexe a lâmina em que o grupo precisa subir.'};
  const leitura=path.join(dir,'conferencia-posicao.json');
  return {titulo,estado:'Aguardando direção de arte',proximoArquivo:'direcao',indicacaoDisponivel:fs.existsSync(path.join(dir,nomes.indicacao)),texto:fs.existsSync(leitura)?JSON.parse(fs.readFileSync(leitura,'utf8')).pendencia:'A direção de arte precisa conferir a posição do grupo.'};
 }
 if(ajuste==='retoque'){
  const original=fs.existsSync(path.join(dir,nomes.original));
  const arquivo=path.join(dir,'esclarecimento-retoque.json');
  const esclarecimento=original&&fs.existsSync(arquivo)?JSON.parse(fs.readFileSync(arquivo,'utf8')):null;
  const arquivoLuz=path.join(dir,'localizacao-luz.json');
  const leitura=esclarecimento&&fs.existsSync(arquivoLuz)?JSON.parse(fs.readFileSync(arquivoLuz,'utf8')):null;
  return original
   ? {titulo:'Retoque da fotografia',estado:'Aguardando direção de arte',proximoArquivo:'direcao',indicacaoDisponivel:fs.existsSync(path.join(dir,nomes.indicacao)),...(!esclarecimento?{perguntaSobreRetoque:'Qual parte da foto precisa mudar e como ela deve ficar?'}:{esclarecimento}),...(leitura&&{leituraDeLuz:leitura}),texto:'A direção de arte precisa conferir a área do retoque na foto original.'}
   : {titulo:'Retoque da fotografia',estado:'Aguardando arte original',proximoArquivo:'original',texto:'Anexe a arte original em que aparece o defeito.'};
 }
 if(['composicao','ordenar-story','contraste-rosa','recorte-lateral'].includes(ajuste)){
  const original=fs.existsSync(path.join(dir,nomes.original));
  const indicacao=fs.existsSync(path.join(dir,nomes.indicacao));
  const titulo='Ajuste de composição';
  if(!original)return {titulo,estado:'Aguardando arte original',proximoArquivo:'original',texto:'Anexe a lâmina que recebeu o comentário.'};
  if(!indicacao)return {titulo,estado:'Aguardando indicação',proximoArquivo:'indicacao',texto:'Anexe a captura que acompanhou o comentário para identificar o ponto da composição.'};
  if(ajuste==='recorte-lateral'&&fs.existsSync(path.join(dir,nomes.integra)))return {titulo,estado:'Aguardando direção de arte',proximoArquivo:'direcao',fotoIntegra:true,texto:fs.existsSync(path.join(dir,'conferencia-foto-integra.json'))?JSON.parse(fs.readFileSync(path.join(dir,'conferencia-foto-integra.json'),'utf8')).pendencia:'A fotografia sem corte está anexada para recompor o enquadramento.'};
  if(ajuste==='recorte-lateral')return {titulo,estado:'Aguardando escolha de composição',proximoArquivo:'recorte-lateral',texto:'Quer manter o elemento e ajustar o enquadramento? Anexe a fotografia sem corte. Se a intenção for retirar o elemento, peça uma prévia dessa opção.'};
  return {titulo,estado:'Aguardando direção de arte',proximoArquivo:'direcao',texto:'A lâmina e a captura estão disponíveis para revisar a composição.'};
 }
 if(ajuste){
  const original=fs.existsSync(path.join(dir,nomes.original));
  if(!original&&fs.existsSync(path.join(dir,'pendencia-carrossel.json')))return {titulo:'Localização no carrossel',estado:'Aguardando arte original',proximoArquivo:'original',texto:JSON.parse(fs.readFileSync(path.join(dir,'pendencia-carrossel.json'))).motivo};
  if(!original)return {titulo:'Ajuste de texto na arte',estado:'Aguardando arte original',proximoArquivo:'original',aceitaCarrossel:ajuste==='linha',texto:ajuste==='linha'?'Anexe a lâmina original ou o PDF do carrossel para localizar a expressão.':'Anexe a lâmina original onde o texto precisa de ajuste.'};
  const linha=path.join(dir,'conferencia-linha.json');
  if(fs.existsSync(linha)&&!fs.existsSync(path.join(dir,nomes.indicacao)))return {titulo:'Ajuste de texto na arte',estado:'Aguardando indicação',proximoArquivo:'indicacao',texto:JSON.parse(fs.readFileSync(linha)).pendencia+' Anexe uma indicação do trecho para a direção de arte.'};
  const selecao=path.join(dir,'listas-texto.json');
  if(fs.existsSync(selecao))return {titulo:'Ajuste de texto na arte',estado:'Aguardando escolha da lista',proximoArquivo:'lista',texto:JSON.parse(fs.readFileSync(selecao,'utf8')).pendencia};
  if(fs.existsSync(path.join(dir,nomes.indicacao)))return {titulo:'Ajuste de texto na arte',estado:'Aguardando direção de arte',proximoArquivo:'direcao',texto:'A arte e a indicação estão disponíveis para a direção de arte conferir o ajuste.'};
  return {titulo:'Ajuste de texto na arte',estado:'Aguardando indicação',proximoArquivo:'indicacao',texto:'Anexe a captura que identifica o trecho a ajustar para a direção de arte.'};
 }
 const ficha=path.join(dir,'enquadramento.json');
 if(fs.existsSync(ficha)){
  const pendente=JSON.parse(fs.readFileSync(ficha,'utf8'));
  return {titulo:'Troca de fotografia',estado:'Aguardando enquadramento',proximoArquivo:'enquadramento',texto:pendente.pergunta,pendencia:pendente.pendencia};
 }
 const original=fs.existsSync(path.join(dir,nomes.original));
 return {titulo:'Troca de fotografia',estado:original?'Aguardando foto nova':'Aguardando arte original',proximoArquivo:original?'nova':'original',texto:original?'Anexe a fotografia que deve entrar na arte.':'Anexe a arte que contém a fotografia a substituir.'};
}
function registrar(dir,papel,responsavel,acao,bytes){
 const arquivo=path.join(dir,'etapas.jsonl');
 if(fs.existsSync(arquivo)&&fs.readFileSync(arquivo,'utf8').split('\n').some(l=>l&&JSON.parse(l).arquivo===papel))return;
 const sha256=createHash('sha256').update(bytes).digest('hex');
 fs.appendFileSync(arquivo,JSON.stringify({em:new Date().toISOString(),responsavel,acao,arquivo:papel,sha256})+'\n');
}
export function versaoDeArte(dir,resultado){
 if(!resultado)return estadoDaArte(dir);
 const versao=resultado.versao||hash(fs.readFileSync(path.join(dir,nomes.previa)));
 const registro=path.join(dir,'conferencia-humana.json');
 if(!fs.existsSync(registro))return {...resultado,versao};
 const conferencia=JSON.parse(fs.readFileSync(registro,'utf8'));
 if(conferencia.versao!==versao)throw Error('A conferência pertence a outra prévia.');
 return {...resultado,versao,estado:'Conferida internamente',conferencia};
}
export function confirmarArte(dir,pedido,autor,comentario){
 const previa=fs.readFileSync(path.join(dir,nomes.previa));
 if(hash(previa)!==pedido.versao)return false;
 const arquivo=path.join(dir,'conferencia-humana.json');
 if(fs.existsSync(arquivo)){
  const existente=JSON.parse(fs.readFileSync(arquivo,'utf8'));
  if(existente.autor!==autor||existente.versao!==pedido.versao||existente.comentario!==comentario)return false;
 }else salvar(dir,'conferencia-humana.json',JSON.stringify({autor,versao:pedido.versao,em:new Date().toISOString(),comentario}));
 registrar(dir,'conferencia',autor,'Conferiu a prévia no piloto.'+(comentario?' '+comentario:''),previa);
 return true;
}
async function reposicionarGrupo(dir){
 const previa=path.join(dir,randomUUID()+'.png');
 try{
  const script=fileURLToPath(new URL('./edicao/reposicionar_grupo.py',import.meta.url));
  const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,path.join(dir,nomes.original),previa],{timeout:90000});
  const medidas=JSON.parse(stdout);
  if(medidas.pendencia||!medidas.grupoPreservado||medidas.pixelsAlteradosFora!==0||!medidas.pixelsAlterados){
   salvar(dir,'conferencia-posicao.json',JSON.stringify({pendencia:medidas.pendencia||'Confira quais elementos devem subir juntos.'}));return;
  }
  const bytes=await salvarPrevia(dir,previa);
  registrar(dir,'previa','Composição de imagem','Deslocou o grupo e comparou a prévia com o original.',bytes);
  salvar(dir,'resultado.json',JSON.stringify({titulo:'Espaço para o link',estado:'Aguardando revisão humana',texto:'Confira a altura do grupo e o espaço abaixo da chamada para o link.',versao:hash(bytes),medidas,fim:new Date().toISOString()}));
 }finally{fs.rmSync(previa,{force:true})}
}
async function ordenarStory(dir){
 const previa=path.join(dir,randomUUID()+'.png');
 try{
  const script=fileURLToPath(new URL('./edicao/ordenar_story.py',import.meta.url));
  const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,path.join(dir,nomes.original),previa],{timeout:90000});
  const medidas=JSON.parse(stdout);
  if(medidas.pendencia){registrar(dir,'composicao','Composição de imagem',medidas.pendencia,Buffer.from(stdout));return}
  const bytes=await salvarPrevia(dir,previa);
  registrar(dir,'previa','Composição de imagem','Reordenou os elementos da lâmina e mediu o espaço abaixo da chamada.',bytes);
  salvar(dir,'resultado.json',JSON.stringify({titulo:'Prévia da composição',estado:'Aguardando revisão humana',texto:'Confira a pergunta acima da foto, a chamada centralizada e o espaço para inserir o link.',versao:hash(bytes),medidas,fim:new Date().toISOString()}));
 }finally{fs.rmSync(previa,{force:true})}
}
async function ajustarContraste(dir){
 const previa=path.join(dir,randomUUID()+'.png');
 try{
  const script=fileURLToPath(new URL('./edicao/contraste_texto.py',import.meta.url));
  const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,path.join(dir,nomes.original),previa],{timeout:90000});
  const medidas=JSON.parse(stdout);
  if(medidas.pendencia||medidas.pixelsAlteradosFora!==0||!medidas.pixelsAlterados)return;
  const bytes=await salvarPrevia(dir,previa);
  registrar(dir,'previa','Composição de imagem','Preparou uma prévia de contraste nas letras e mediu a diferença em relação ao original.',bytes);
  salvar(dir,'resultado.json',JSON.stringify({titulo:'Prévia de contraste',estado:'Aguardando revisão humana',texto:'Confira a leitura da chamada e o destaque das palavras em relação ao fundo.',versao:hash(bytes),medidas,fim:new Date().toISOString()}));
 }finally{fs.rmSync(previa,{force:true})}
}
async function ajustarMargens(dir,regiao=null,autor=null){
 const previa=path.join(dir,randomUUID()+'.png');
 try{
  const args=[editorMargem,path.join(dir,nomes.original),previa];
  if(regiao)args.push(JSON.stringify(regiao));
  const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',args,{timeout:90000});
  const medidas=JSON.parse(stdout);
  if(medidas.listas?.length===2)salvar(dir,'listas-texto.json',JSON.stringify(medidas));
  if(regiao&&medidas.pendencia)return medidas.pendencia;
  if(medidas.pendencia||medidas.areas?.length!==2||medidas.pixelsAlteradosFora!==0)return;
  const imagem=await salvarPrevia(dir,previa);
  if(regiao)registrar(dir,'lista',autor,'Indicou a lista '+(regiao[0]===0?'da esquerda.':'da direita.'),Buffer.from(JSON.stringify(regiao)));
  registrar(dir,'previa','Composição de imagem','Ajustou o texto das duas últimas formas e conferiu o restante da arte.',imagem);
  salvar(dir,'resultado.json',JSON.stringify({titulo:'Ajuste de margem do texto',estado:'Aguardando revisão humana',texto:'Confira a leitura e o espaço em torno do texto das duas últimas formas.',versao:hash(imagem),medidas,fim:new Date().toISOString()}));
 }finally{fs.rmSync(previa,{force:true})}
}
async function reagruparLinha(dir){
 const prev=path.join(dir,randomUUID()+'.png');
 try{
  const frase=expressaoNaLinha(JSON.parse(fs.readFileSync(path.join(dir,'pedido.json'),'utf8')).pedido);
  const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[editorLinha,path.join(dir,nomes.original),prev,frase],{timeout:100000});
  const medidas=JSON.parse(stdout);
  if(!medidas.mesmaLinhaConferida||medidas.pixelsAlteradosFora!==0){
   salvar(dir,'conferencia-linha.json',JSON.stringify({pendencia:medidas.pendencia||'A leitura da prévia precisa de conferência.'}));return;
  }
  const pdf=path.join(dir,'carrossel-original.pdf');
  if(fs.existsSync(pdf)){
   const {pagina}=JSON.parse(fs.readFileSync(path.join(dir,'lamina-localizada.json'),'utf8'));
   const montador=fileURLToPath(new URL('./edicao/remontar_carrossel.py',import.meta.url));
   const saida=prev+'.pdf';
   try{
    const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[montador,pdf,prev,saida,String(pagina),JSON.stringify(medidas.area)],{timeout:120000});
    medidas.carrossel=JSON.parse(stdout);
    medidas.carrossel.sha256=hash(fs.readFileSync(saida));
    fs.renameSync(saida,path.join(dir,nomes.carrossel));
   }finally{fs.rmSync(saida,{force:true})}
  }
  const bytes=await salvarPrevia(dir,prev);
  registrar(dir,'previa','Composição de imagem','Reagrupou a expressão, releu a chamada e comparou os pixels fora da área editada.',bytes);
  salvar(dir,'resultado.json',JSON.stringify({titulo:'Ajuste de quebra de linha',estado:'Aguardando revisão humana',texto:'Confira a leitura da chamada e o tamanho das letras na prévia.',versao:hash(bytes),medidas,fim:new Date().toISOString()}));
 }finally{fs.rmSync(prev,{force:true})}
}
async function prepararCarrossel(dir,tmp,bytes,autor,acao){
   const png=tmp+'.pagina.png';
   try{
    const script=fileURLToPath(new URL('./edicao/localizar_lamina.py',import.meta.url));
    const frase=expressaoNaLinha(JSON.parse(fs.readFileSync(path.join(dir,'pedido.json'),'utf8')).pedido);
    const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,tmp,png,frase],{timeout:180000});
    const leitura=JSON.parse(stdout);
    if(!leitura.pagina)return leitura.pendencia;
    const imagem=fs.readFileSync(png);
    salvar(dir,'carrossel-original.pdf',bytes);salvar(dir,'lamina-localizada.json',JSON.stringify(leitura));
    salvar(dir,nomes.original,imagem);
    registrar(dir,'original',autor,acao,bytes);
    registrar(dir,'localizacao','Composição de imagem','Localizou a expressão na lâmina '+leitura.pagina+' de '+leitura.total+'.',imagem);
    await reagruparLinha(dir);
    return null;
   }finally{fs.rmSync(png,{force:true})}
}
const retomadas=new Map();
export async function retomarArte(dir,pastaAnterior,versao,autor){
 if(retomadas.has(dir))return retomadas.get(dir);
 const execucao=retomarVersao(dir,pastaAnterior,versao,autor);
 retomadas.set(dir,execucao);
 try{return await execucao}finally{retomadas.delete(dir)}
}
async function retomarVersao(dir,pastaAnterior,versao,autor){
 const bytes=fs.readFileSync(path.join(pastaAnterior,nomes.previa));
 if(hash(bytes)!==versao)throw Error('A prévia anterior diverge da versão escolhida.');
 if(fs.existsSync(path.join(dir,'resultado.json')))return;
 const original=path.join(dir,nomes.original);
 if(ajusteNaArte(dir)==='linha'){
  const anterior=JSON.parse(fs.readFileSync(path.join(pastaAnterior,'resultado.json'),'utf8'));
  const c=anterior.medidas?.carrossel;
  if(c){
   const pdf=fs.readFileSync(path.join(pastaAnterior,nomes.carrossel));
   if(hash(pdf)!==c.sha256)throw Error('O carrossel anterior diverge da versão conferida.');
   const tmp=path.join(dir,randomUUID()+'.pdf');
   try{
    fs.writeFileSync(tmp,pdf);
    const motivo=await prepararCarrossel(dir,tmp,pdf,autor,'Retomou o carrossel revisado como origem.');
    if(motivo)salvar(dir,'pendencia-carrossel.json',JSON.stringify({motivo}));
   }finally{fs.rmSync(tmp,{force:true})}
   return;
  }
 }
 if(!fs.existsSync(original))salvar(dir,nomes.original,bytes);
 registrar(dir,'original',autor,'Retomou a prévia anterior como arte de origem.',bytes);
 if(ajusteNaArte(dir)==='subir-grupo')await reposicionarGrupo(dir);
 if(ajusteNaArte(dir)==='margem'&&!fs.existsSync(path.join(dir,'resultado.json')))await ajustarMargens(dir);
 if(ajusteNaArte(dir)==='linha'&&!fs.existsSync(path.join(dir,'resultado.json')))await reagruparLinha(dir);
}
export async function arquivoArte(req,res,dir,papel,autor,send){
 if(!Object.hasOwn(nomes,papel))return send(404,{});
 const destino=path.join(dir,nomes[papel]);
 if(req.method==='GET'){
  if(!fs.existsSync(destino))return send(404,{});
  const bytes=fs.readFileSync(destino);
  if(papel==='carrossel'){
   const recibo=path.join(dir,'resultado.json');
   if(!fs.existsSync(recibo)||JSON.parse(fs.readFileSync(recibo)).medidas?.carrossel?.sha256!==hash(bytes))return send(409,{erro:'O PDF aguarda conferência.'});
   res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="carrossel-revisado.pdf"','X-Content-Type-Options':'nosniff'});return res.end(bytes);
  }
  res.writeHead(200,{'Content-Type':tipo(bytes),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(bytes);
 }
 if(req.method!=='POST'||!autor||['previa','carrossel'].includes(papel)||!req.headers.origin||new URL(req.headers.origin).host!==req.headers.host)return send(403,{});
 if(ativos.has(dir))return send(409,{erro:'Já há um arquivo em processamento neste pedido.'});
 ativos.add(dir);
 const tmp=path.join(dir,randomUUID()+'.tmp');
 try{
  const ajuste=ajusteNaArte(dir);
  if(papel==='integra'&&(ajuste!=='recorte-lateral'||!fs.existsSync(path.join(dir,nomes.indicacao))||fs.existsSync(path.join(dir,'resultado.json'))))return send(409,{erro:'O pedido não está aguardando uma fotografia sem corte.'});
  if((ajuste&&papel==='nova')||(!ajuste&&papel==='indicacao'))return send(409,{erro:'O arquivo não corresponde à etapa deste pedido.'});
  if(papel==='indicacao'&&!fs.existsSync(path.join(dir,nomes.original)))return send(409,{erro:'Envie a arte original primeiro.'});
  const chunks=[];let total=0;
  for await(const b of req){total+=b.length;if(total>12*1024*1024)return send(413,{erro:'Use um arquivo de até 12 MB.'});chunks.push(b)}
  let bytes=Buffer.concat(chunks);
  const resposta={};
  const parametros=new URL(req.url,'http://localhost').searchParams;
  if(parametros.has('esclarecerRetoque')){
   if(ajuste!=='retoque'||papel!=='original'||!fs.existsSync(destino))return send(409,{erro:'Essa arte não aguarda esclarecimento de retoque.'});
   const arquivo=path.join(dir,'esclarecimento-retoque.json');
   const escolha=parametros.get('regiao');
   const salvo=fs.existsSync(arquivo)?JSON.parse(fs.readFileSync(arquivo,'utf8')):null;
   let opcao;
   if(escolha!==null){
    if(bytes.length||!salvo||!/^\d{1,4}$/u.test(escolha)||salvo.originalSha256!==hash(fs.readFileSync(destino)))return send(409,{erro:'Confira a região na fotografia do pedido.'});
    const arquivoLeitura=path.join(dir,'localizacao-luz.json');
    if(fs.existsSync(arquivoLeitura))opcao=JSON.parse(fs.readFileSync(arquivoLeitura,'utf8')).opcoes?.[Number(escolha)];
    if(!opcao)return send(409,{erro:'A região indicada não está disponível.'});
   }
   const texto=escolha===null?bytes.toString('utf8').trim():salvo.texto;
   if(!texto||texto.length>2000)return send(400,{erro:'Descreva o ajuste em até 2.000 caracteres.'});
   if(fs.existsSync(arquivo)&&JSON.parse(fs.readFileSync(arquivo,'utf8')).texto!==texto)return send(409,{erro:'Já existe um esclarecimento registrado neste pedido.'});
   if(fs.existsSync(path.join(dir,'resultado.json'))){
    const atual=JSON.parse(fs.readFileSync(path.join(dir,'resultado.json'),'utf8'));
    return send(salvo&&(escolha===null||atual.medidas?.escolhaDaEquipe===Number(escolha))?200:409,{});
   }
   if(!fs.existsSync(arquivo))salvar(dir,'esclarecimento-retoque.json',JSON.stringify({texto,autor,em:new Date().toISOString(),originalSha256:hash(fs.readFileSync(destino))}));
   registrar(dir,'esclarecimento-retoque',autor,'Respondeu à pergunta sobre o retoque na fotografia original.',Buffer.from(texto));
   const medirLuz=pedeUniformizarLuz(JSON.parse(fs.readFileSync(path.join(dir,'pedido.json'),'utf8')).pedido,texto);
   if(medirLuz){
    const script=fileURLToPath(new URL('./edicao/localizar_luz.py',import.meta.url));
    let leitura;
    try{
     const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,destino,tmp,...(opcao?[escolha]:[])],{timeout:45000});
     leitura=JSON.parse(stdout);
     if(opcao&&JSON.stringify(opcao)!==JSON.stringify(leitura.localizacao))return send(409,{erro:'A leitura da região mudou. Confira novamente as opções.'});
    }catch{leitura={pendencia:'A análise da iluminação ficou indisponível. O esclarecimento está registrado para a direção de arte.'}}
    salvar(dir,'localizacao-luz.json',JSON.stringify(leitura));
    if(opcao)registrar(dir,'escolha-regiao-luz-'+escolha,autor,'Indicou a região '+(Number(escolha)+1)+' para o retoque.',Buffer.from(JSON.stringify(opcao)));
    registrar(dir,'leitura-luz','Análise da fotografia',leitura.localizacao?'Localizou uma diferença de intensidade em uma superfície luminosa.':leitura.pendencia,Buffer.from(JSON.stringify(leitura)));
    if(!leitura.pendencia&&leitura.pixelsAlterados>0&&leitura.pixelsAlteradosFora===0&&fs.existsSync(tmp)){
     const imagem=await salvarPrevia(dir,tmp);
     registrar(dir,'previa','Composição de imagem','Atenuou a faixa de brilho e reconferiu a prévia.',imagem);
     salvar(dir,'resultado.json',JSON.stringify({titulo:'Prévia do retoque de luz',estado:'Aguardando revisão humana',texto:'Compare a distribuição de luz e a textura da superfície nas duas imagens.',esclarecimento:JSON.parse(fs.readFileSync(arquivo,'utf8')),medidas:leitura,versao:hash(imagem),fim:new Date().toISOString()}));
    }
   }
   return send(200,{});
  }
  if(parametros.has('recorteLateral')){
   if(ajuste!=='recorte-lateral'||fs.existsSync(path.join(dir,nomes.integra))||papel!=='original'||bytes.length||parametros.get('recorteLateral')!=='remover'||!fs.existsSync(path.join(dir,nomes.indicacao)))return send(409,{erro:'A opção precisa da arte e da captura do pedido de composição.'});
   if(fs.existsSync(path.join(dir,'resultado.json')))return send(200,{});
   const candidata=tmp+'.png';
   try{
    const script=fileURLToPath(new URL('./edicao/recorte_lateral.py',import.meta.url));
    const {stdout}=await executar(process.env.PILOTO_PYTHON||'python3',[script,path.join(dir,nomes.original),candidata],{timeout:90000});
    const medidas=JSON.parse(stdout);
    if(medidas.pendencia||medidas.pixelsAlteradosFora!==0||!medidas.pixelsAlterados)return send(422,{erro:medidas.pendencia||'A área precisa de conferência.'});
    const imagem=await salvarPrevia(dir,candidata);
    registrar(dir,'escolha',autor,'Pediu uma prévia sem o elemento lateral cortado.',Buffer.from('remover'));
    registrar(dir,'previa','Composição de imagem','Preparou a opção sem o elemento lateral e conferiu a área preservada.',imagem);
    salvar(dir,'resultado.json',JSON.stringify({titulo:'Prévia sem o elemento lateral',estado:'Aguardando revisão humana',texto:'Confira o espaço que ficou livre, os contornos e a leitura da lâmina.',medidas,versao:hash(imagem),fim:new Date().toISOString()}));
    return send(200,{});
   }finally{fs.rmSync(candidata,{force:true})}
  }
  if(parametros.has('lista')){
   const indice=parametros.get('lista');
   if(ajuste!=='margem'||papel!=='original'||bytes.length||!['0','1'].includes(indice))return send(400,{erro:'Escolha uma das listas disponíveis.'});
   const ficha=path.join(dir,'listas-texto.json');
   if(!fs.existsSync(ficha))return send(409,{erro:'A arte não tem uma escolha de lista pendente.'});
   const regiao=JSON.parse(fs.readFileSync(ficha,'utf8')).listas[Number(indice)];
   const resultado=path.join(dir,'resultado.json');
   if(fs.existsSync(resultado)){
    const anterior=JSON.parse(fs.readFileSync(resultado,'utf8')).medidas.listaIndicada;
    return JSON.stringify(anterior)===JSON.stringify(regiao)?send(200,{}):send(409,{erro:'Outra lista já tem uma prévia neste pedido.'});
   }
   const duvida=await ajustarMargens(dir,regiao,autor);
   return fs.existsSync(resultado)?send(200,{}):send(422,{erro:duvida||'Não foi possível conferir a edição nesta lista.'});
  }
  const responder=parametros.has('enquadrar');
  if(responder){
   const ficha=path.join(dir,'enquadramento.json');
   if(papel!=='nova'||bytes.length||!fs.existsSync(ficha)||!fs.existsSync(destino))return send(409,{erro:'Não há uma fotografia aguardando esse ajuste.'});
   const pendente=JSON.parse(fs.readFileSync(ficha,'utf8'));
   if(pendente.pendencia==='proporcao'&&['inteira','recortar'].includes(parametros.get('enquadrar'))){
    resposta[parametros.get('enquadrar')]=true;
    if(pendente.areaIndicada)resposta.area=pendente.caixa;
   }else if(pendente.pendencia==='area'&&parametros.get('enquadrar')==='area'){
    resposta.area=(parametros.get('area')||'').split(',').map(Number);
    if(resposta.area.length!==4||!resposta.area.every(Number.isSafeInteger)||resposta.area.some(n=>n<0)||resposta.area[0]>=resposta.area[2]||resposta.area[1]>=resposta.area[3])return send(400,{erro:'Indique dois cantos diferentes dentro da imagem.'});
   }else return send(409,{erro:'Confira a pergunta atual antes de responder.'});
   bytes=fs.readFileSync(destino);
  }
  if(ajuste==='linha'&&papel==='original'&&bytes.subarray(0,5).toString()==='%PDF-'){
   const pdf=path.join(dir,'carrossel-original.pdf'),selecao=path.join(dir,'lamina-localizada.json');
   if(fs.existsSync(destino)&&(!fs.existsSync(pdf)||!fs.readFileSync(pdf).equals(bytes)))return send(409,{erro:'Já existe outra arte neste pedido.'});
   if(fs.existsSync(pdf)&&fs.existsSync(selecao)&&fs.existsSync(destino)){
    if(!fs.existsSync(path.join(dir,'resultado.json')))await reagruparLinha(dir);
    return send(200,{});
   }
   fs.writeFileSync(tmp,bytes);
   const pendencia=await prepararCarrossel(dir,tmp,bytes,autor,'Anexou o carrossel original.');
   return pendencia?send(422,{erro:pendencia}):send(200,{});
  }
  if(!tipo(bytes))return send(415,{erro:'Envie uma imagem PNG ou JPEG.'});
  if(fs.existsSync(destino)&&!fs.readFileSync(destino).equals(bytes))return send(409,{erro:'Já existe outro arquivo nesta etapa.'});
  if(fs.existsSync(path.join(dir,'resultado.json')))return send(200,{});
  if(papel==='nova'&&!fs.existsSync(path.join(dir,nomes.original)))return send(409,{erro:'Envie a arte original primeiro.'});
  const original=path.join(dir,nomes.original);
  if(papel==='integra'&&[original,path.join(dir,nomes.indicacao)].some(arquivo=>fs.readFileSync(arquivo).equals(bytes))){
   return send(422,{erro:'Este arquivo já é a lâmina ou a captura do comentário. Anexe a fotografia de origem, sem o corte da montagem.'});
  }
  if(papel==='nova'&&fs.readFileSync(original).equals(bytes))return send(422,{erro:'Este arquivo é igual à arte original. Escolha a fotografia nova.'});
  fs.writeFileSync(tmp,bytes);
  const python=process.env.PILOTO_PYTHON||'python3';
  const limiteMP=papel==='integra'?24:papel==='indicacao'?12:6;
  try{await executar(python,[editor,'--verificar',tmp,String(limiteMP)],{timeout:30000})}catch{return send(422,{erro:'Não foi possível ler a imagem. Use um PNG ou JPEG de até '+limiteMP+' milhões de pixels.'})}
  if(papel==='original'){
   if(!fs.existsSync(original))salvar(dir,nomes.original,bytes);
   registrar(dir,papel,autor,'Anexou a arte original.',bytes);
   if(ajuste==='subir-grupo')await reposicionarGrupo(dir);
   if(ajuste==='margem')await ajustarMargens(dir);
   if(ajuste==='linha')await reagruparLinha(dir);
   return send(200,{});
  }
  if(papel==='integra'){
   const candidata=tmp+'.png';
   try{
    const script=fileURLToPath(new URL('./edicao/recorte_lateral.py',import.meta.url));
    const {stdout}=await executar(python,[script,original,candidata,tmp],{timeout:90000});
    const medidas=JSON.parse(stdout);
    salvar(dir,nomes.integra,bytes);
    registrar(dir,papel,autor,'Anexou a fotografia sem corte para reenquadrar o elemento.',bytes);
    if(medidas.pendencia){salvar(dir,'conferencia-foto-integra.json',JSON.stringify(medidas));return send(200,{})}
    if(!medidas.correspondenciaConferida||!medidas.pixelsAlterados||medidas.pixelsAlteradosFora!==0)throw Error('Prévia sem conferência da área editada.');
    const imagem=await salvarPrevia(dir,candidata);
    registrar(dir,'previa','Composição de imagem','Reenquadrou a fotografia inteira e conferiu os pixels externos.',imagem);
    salvar(dir,'resultado.json',JSON.stringify({titulo:'Reenquadramento da fotografia',estado:'Aguardando revisão humana',fotoIntegra:true,texto:'Confira o elemento inteiro na lâmina e compare o restante com o original.',medidas,versao:hash(imagem),fim:new Date().toISOString()}));
    return send(200,{});
   }finally{fs.rmSync(candidata,{force:true})}
  }
  if(papel==='indicacao'){
   salvar(dir,nomes.indicacao,bytes);
   registrar(dir,papel,autor,'Anexou a indicação para a direção de arte.',bytes);
   if(ajuste==='ordenar-story'&&!fs.existsSync(path.join(dir,'resultado.json')))await ordenarStory(dir);
   if(ajuste==='contraste-rosa'&&!fs.existsSync(path.join(dir,'resultado.json')))await ajustarContraste(dir);
   return send(200,{});
  }
  const previa=tmp+'.png';
  try{
   const {stdout}=await executar(python,[editor,original,tmp,previa,JSON.stringify(resposta)],{timeout:120000,encoding:'utf8'});
   const medidas=JSON.parse(stdout);
   const pronta=medidas.estado==='conferência interna'&&medidas.pixelsAlteradosFora===0&&fs.existsSync(previa);
   if(!pronta&&!medidas.pendencia)return send(422,{erro:'A área da foto precisa de conferência.'});
   salvar(dir,nomes.nova,bytes);
   registrar(dir,papel,autor,'Enviou a fotografia de substituição.',bytes);
   if(responder)registrar(dir,'resposta-'+parametros.get('enquadrar'),autor,resposta.inteira?'Solicitou manter toda a fotografia, com margens.':resposta.recortar?'Escolheu preencher o quadro com recorte central.':'Indicou a área da troca na arte original.',Buffer.from(JSON.stringify(resposta)));
   if(!pronta){
    salvar(dir,'enquadramento.json',JSON.stringify({...medidas,areaIndicada:!!resposta.area}));
    return send(200,{});
   }
   const imagem=await salvarPrevia(dir,previa);
   registrar(dir,'previa','Composição de imagem','Substituiu a fotografia e comparou os pixels fora da área editada.',imagem);
   const versao=hash(imagem);
   salvar(dir,'resultado.json',JSON.stringify({titulo:'Troca de fotografia',estado:'Aguardando revisão humana',texto:'Confira o enquadramento e os demais detalhes do pedido nas duas imagens.',versao,medidas,fim:new Date().toISOString()}));
   return send(200,{});
  }finally{fs.rmSync(previa,{force:true})}
 }catch(e){if(e.code==='DIMENSOES_DIVERGENTES')return send(422,{erro:e.message});throw e}
 finally{fs.rmSync(tmp,{force:true});ativos.delete(dir)}
}
