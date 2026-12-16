import {motivoParaReverCoordenacao,pendenciaDaCoordenacao} from './coordenacao-do-video.mjs';
import {projetos,projetoParaMontagem} from './projetos.mjs';
import {reescrever} from './reescrita.mjs';
import {repeticoes} from './repeticao.mjs';
import {revisarIdeias,focoFinal,conceitosEm} from './ideias.mjs';
import {conferirInformacao,redigirCena,fotosObservadas,avaliarCena} from './cenas.mjs';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {chamar,delegar,obj,string,funcoes} from './motor.mjs';
import {montar} from './montagem.mjs';
import {ausenciaContradita,conferirPedido,conferirIdentificacao,leituraDoArquivo,requisitosDoPedido,alegacaoDeContagemRefutada} from './conferencia.mjs';
import {dados} from './dados.mjs';
const db=new DatabaseSync(dados+'/passagens.sqlite');
db.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS demandas(id TEXT PRIMARY KEY, chave TEXT UNIQUE, corpo TEXT NOT NULL)');
const save=d=>db.prepare('UPDATE demandas SET corpo=? WHERE id=?').run(JSON.stringify(d),d.id);
const all=()=>db.prepare('SELECT corpo FROM demandas ORDER BY rowid DESC').all().map(r=>JSON.parse(r.corpo));
const get=id=>JSON.parse(db.prepare('SELECT corpo FROM demandas WHERE id=?').get(id)?.corpo||'null');
function explicacaoOriginal(parecer,fontes){
 const normal=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const nota=normal(parecer);
 return nota.split(' ').length>=5 && !fontes.some(s=>normal(s).includes(nota));
}
function evento(d,estado,dono,autor,acao,extra={}){
 Object.assign(d,{estado,dono});d.historico.push({n:d.historico.length+1,em:new Date().toISOString(),autor,acao,estado,dono,...extra,versaoDoFluxo:process.env.RAILWAY_DEPLOYMENT_ID||null});save(d);
}
let busy=false;
async function work(d){
 const v=d.versoes.at(-1);
 if(d.estado==='montagem'){
  const inicioRender=Date.now();
  const video=await montar(d,v);
  video.renderMs=Date.now()-inicioRender;
  (d.videos??=[]).push(video);
 if(!leituraDoArquivo(video)){
  evento(d,'precisa de direção','Audiovisual','Conferência do MP4','Leitura do arquivo inconclusiva',{versao:v.n,hash:video.hash,motivo:'A leitura das legendas nos quadros divergiu da copy. Confira o arquivo.'});return;
 }
  evento(d,'revisão do MP4','Audiovisual',funcoes.Audiovisual,'Entregou o MP4 à Gerência de Audiovisual',{versao:v.n,hash:video.hash});
  return;
 }
 if(['revisão do MP4','revisão das legendas'].includes(d.estado)){
  const video=d.videos?.at(-1);
  if(!video||video.versao!==v.n||video.rodada!==d.pedidoAtual)throw Error('O arquivo exportado precisa corresponder à versão e ao pedido em revisão.');
  const textoExportado=leituraDoArquivo(video);
  if(!textoExportado)throw Error('A leitura do MP4 está incompleta. Confira o texto de cada tela desta versão.');
  if(d.estado==='revisão do MP4'){
  const requisitos=Object.fromEntries(requisitosDoPedido(d.ajuste||d.pedido).map((texto,i)=>['item'+(i+1),texto]));
  const item=obj({trecho:string,situacao:{type:'string',enum:['demonstrado','pendente']}});
  const esquema=obj(Object.fromEntries(Object.keys(requisitos).map(k=>[k,item])));
  const revisao=await chamar(d,'Audiovisual','Revisão do arquivo','Revise cada cláusula do pedido. Use trechos literais da copy extraída do arquivo. Quando o texto não demonstrar o requisito inteiro, indique pendência. A imagem e o número de fotos têm conferência própria.',JSON.stringify({requisitos,textoExportado}),esquema);
  video.requisitos=Object.entries(requisitos).map(([k,requisito])=>{
   const x=revisao[k];
   const trecho=x.trecho.trim()&&textoExportado.includes(x.trecho)?x.trecho:'';
   return {requisito,trecho,situacao:x.situacao==='demonstrado'&&trecho?'demonstrado':'pendente'};
  });
   if(d.modo==='A'){
    evento(d,'revisão das legendas','Marketing','Revisão do arquivo · Audiovisual','Conferiu os requisitos do MP4 e encaminhou as legendas à Edição de texto',{versao:v.n,hash:video.hash});
    return;
   }
  }
 if(d.modo==='A'){
  const pedido=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
  const provas=conferirPedido(pedido,{...video,copy:video.leitura.map(l=>l.texto).join('\n')});
  const faltas=provas.filter(x=>x.situacao==='pendente');
  faltas.push(...conferirIdentificacao(pedido,projetos.get(d.cliente),video.leitura.map(l=>l.texto).join('\n')));
  faltas.push(...repeticoes(video.leitura.map(l=>l.texto)));
  video.revisaoDasCenas=await conferirInformacao(d,video,chamar,(parecer,pendencias)=>{
   evento(d,'revisão das legendas','Marketing','Edição de texto','Revisou a tela '+parecer.tela+' de '+video.leitura.length,{
    versao:v.n,hash:video.hash,tela:parecer.tela,trecho:parecer.citacaoValida?parecer.trecho:video.leitura[parecer.tela-1].texto,
    motivo:pendencias.length?pendencias.map(p=>p.motivo).join('\n'):parecer.justificativa
   });
  });
  faltas.push(...video.revisaoDasCenas.faltas);
  if(faltas.some(f=>f.tipo==='parecer da cena inconclusivo')){
   video.pendenciasDetectadas=faltas;
   const telas=faltas.filter(f=>f.tipo==='parecer da cena inconclusivo').map(f=>f.tela);
   evento(d,'precisa de direção','Audiovisual','Conferência do MP4','Solicitou conferência do parecer da cena',{versao:v.n,hash:video.hash,faltas,motivo:'Confira a legenda no MP4 e o parecer das telas '+telas.join(', ')+'. O gerente tentou duas vezes citar o trecho em que baseou a avaliação.'});return;
  }
  if(faltas.some(f=>f.tipo==='referência visual ausente')){
   video.pendenciasDetectadas=faltas;
   evento(d,'precisa de direção','Audiovisual','Conferência do MP4','Pediu a conferência da imagem da cena',{versao:v.n,hash:video.hash,faltas,motivo:faltas.map(f=>f.requisito+' · '+f.motivo).join('\n')});return;
  }
  for(const item of video.requisitos){
   if(item.situacao!=='pendente'||!item.requisito?.trim()||!pedido.includes(item.requisito))continue;
   const prova=provas.find(x=>x.requisito===item.requisito);
   if(prova?.situacao==='conferência humana'&&!item.trecho?.trim()&&/\b(frase|texto|mencione|cite|escreva)\b/i.test(item.requisito)){
    faltas.push({...prova,motivo:'Revisor não encontrou o conteúdo explícito na legenda.'});
   }
  }
  if(video.leitura.length>1){
   video.progressao=await revisarIdeias(d,pedido,video.leitura.map(l=>l.texto));
   faltas.push(...video.progressao.faltas);
  }
  video.pendenciasDetectadas=faltas;
  if(faltas.length){
   const tentativas=d.videos.filter(x=>x.rodada===d.pedidoAtual&&x.pendenciasDetectadas?.length).length;
   const limite=faltas.every(f=>f.tipo==='ideia repetida')?3:2;
   evento(d,tentativas<=limite?'correção do texto':'precisa de direção','Marketing','Conferência do MP4','Identificou pendência no arquivo',{versao:v.n,hash:video.hash,faltas,motivo:faltas.map(x=>x.requisito+' — '+x.motivo).join('\n')});return;
  }
 }
  evento(d,d.modo==='B'?'consolidação':'conferência interna',d.modo==='B'?'Marketing':'Audiovisual','Gerência de Audiovisual','Conferiu o arquivo exportado',{hash:video.hash,versao:v.n,motivo:video.checagem});
  return;
 }
 if(d.estado==='correção do texto'){
  const video=d.videos.at(-1);
  const pedido=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
  const linhas=await reescrever(d,pedido,video);
  if(!linhas.length)throw Error('Redação não retornou uma correção.');
  if(linhas.join('\n').trim()===v.texto.trim()){
   evento(d,'precisa de direção','Marketing','Redação','A refação manteve o texto do MP4',{versao:v.n,hash:video.hash,motivo:'A Redação devolveu a mesma legenda após a conferência. Confira a pendência na versão preservada.'});return;
  }
  const nova={n:d.versoes.length+1,texto:linhas.join('\n'),autor:funcoes.Marketing,anterior:v.n,aprovacaoCliente:'Não registrada'};
  d.versoes.push(nova);evento(d,'montagem','Audiovisual','Redação','Reescreveu após conferência do MP4',{versao:nova.n,anterior:v.n,hashAnterior:video.hash});return;
 }
 if(d.estado==='consolidação'){
  const video=d.videos.at(-1);
  const copy=leituraDoArquivo(video);
  if(!copy||video.versao!==v.n||video.rodada!==d.pedidoAtual)throw Error('Falta conferir o texto do MP4 correspondente à versão e ao pedido atuais.');
  const pedido=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
  const projeto=projetos.get(d.cliente);
  const conferidos=conferirPedido(pedido,{...video,copy},projeto);
  const faltas=conferidos.filter(i=>i.situacao==='pendente');
  faltas.push(...conferirIdentificacao(pedido,projeto,copy));
  const requisitos=requisitosDoPedido(pedido);
  const linhas=video.leitura.map(l=>l.texto);
  const esquema=obj({decisao:{type:'string',enum:['encaminhar','refazer']},parecer:string,expressaoAusente:string,requisito:{type:'string',enum:['',...requisitos]},trechoDoMP4:string});
  const revisar=entrada=>chamar(d,'Marketing','Gerência coordenadora','Consolide a entrega para revisão humana. Verifique cada condição do pedido nas palavras extraídas do MP4 e nos dados da montagem. Ao pedir um ajuste, selecione uma exigência específica e cite o trecho exato do MP4 a corrigir. Explique o que esse trecho deixa de atender. Use a contagem e as fontes conferidas na montagem. Conferência humana pendente significa que a equipe ainda precisa avaliar. Somente agentes participaram da conferência aqui descrita. Preencha expressaoAusente apenas se disser que falta uma expressão na legenda. Não afirme ter visto imagens.',JSON.stringify(entrada),esquema);
  const fontesDaObra=new Set((projeto?.fotos||[]).map(f=>f.sha));
  const leituras=video.leitura.map((l,i)=>({tela:i+1,texto:l.texto,notasDasFotosUsadas:(video.cenas?.[i]||[]).filter(h=>fontesDaObra.has(h)&&video.hashesDasFotos?.includes(h)&&fotosObservadas[h]).map(h=>({hash:h,observacao:fotosObservadas[h].dados}))}));
  const conferenciaDoPedido=conferidos.map(p=>p.situacao==='conferência humana'?{...p,situacao:'Pendente de avaliação humana'}:p);
  const entrada={pedido,copy,faltas,leituras,conferenciaDoPedido,controleTecnico:video.checagem};
  let parecer=await revisar(entrada);
  const localizada=ausenciaContradita(parecer,copy);
  const motivo=motivoParaReverCoordenacao(parecer,requisitos,linhas,faltas,conferenciaDoPedido);
  if(localizada||motivo){
   evento(d,'consolidação','Marketing','Gerência de Marketing',localizada?'Reabriu o parecer para conferir a alegação de ausência':'Solicitou o fundamento da devolução',{versao:v.n,hash:video.hash,trecho:localizada,motivo,parecer:parecer.parecer});
   const telasConferidas=leituras.map(l=>({tela:l.tela,legenda:l.texto,observacoes:l.notasDasFotosUsadas.map(n=>n.observacao)}));
   parecer=await chamar(d,'Marketing','Gerência','Faça uma segunda leitura independente do vídeo. Você tem a legenda realmente lida em cada tela e, quando disponíveis, notas sobre a foto correspondente. Confronte cada tela com o pedido. Confira a quantidade pelo número de telas, e os detalhes visuais pelas notas da foto daquela tela. Na devolução por conteúdo, copie em trechoDoMP4 as palavras de uma tela e explique a divergência em parecer. Para texto obrigatório ausente, preencha expressaoAusente somente com as palavras que o cliente pediu literalmente para aparecer no vídeo. Para avaliação visual que as fontes não permitem, explicite o que a equipe precisa conferir. Uma instrução sobre como preparar o material descreve seu objetivo. Encaminhar significa apresentar o material à equipe para revisão humana.',JSON.stringify({pedido,telasConferidas,conferenciaDoPedido,faltas}),esquema);
   const pendencia=motivoParaReverCoordenacao(parecer,requisitos,linhas,faltas,conferenciaDoPedido);
   if(ausenciaContradita(parecer,copy)||pendencia){
    evento(d,'precisa de direção','Marketing','Gerência de Marketing','Solicitou conferência do parecer sobre o arquivo',{versao:v.n,hash:video.hash,parecer:parecer.parecer,motivo:pendencia||'A segunda revisão alegou ausência de uma passagem que consta na leitura do MP4.'});return;
   }
  }
  if(faltas.length||parecer.decisao==='refazer'){
   video.pendenciasDetectadas=faltas.length?faltas:[pendenciaDaCoordenacao(parecer,linhas)];
   const tentativas=d.videos.filter(x=>x.rodada===d.pedidoAtual&&x.pendenciasDetectadas?.length).length;
   evento(d,tentativas<=2?'correção do texto':'precisa de direção','Marketing','Gerência de Marketing','Devolveu a montagem após conferir o MP4',{versao:v.n,hash:video.hash,faltas:video.pendenciasDetectadas,...parecer});return;
  }
  evento(d,'conferência interna','Marketing','Gerência de Marketing','Apresentou o conjunto após conferência técnica',{versao:v.n,hash:video.hash,...parecer});return;
 }
 if(d.estado==='redação'){
 const anterior=d.historico.at(-1);
 if(anterior?.acao!=='Delegou a revisão')evento(d,'redação','Marketing','Maestro de Marketing','Delegou a revisão',await delegar(d,'Marketing'));
 const instrucao=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
 const qtd=instrucao.match(/\b(duas|dois|três|[2-6])\s+(?:frases|textos|telas)/i)?.[1];
 const quantidade=({duas:2,dois:2,três:3})[qtd]||Number(qtd)||null;
 const formato=quantidade?Object.fromEntries(Array.from({length:quantidade},(_,i)=>['texto'+(i+1),string])):{texto:string};
 const pedidoEquipe=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo;
 const fotos=d.videos?.at(-1)?.cenas?.flat()||[];
 const podeReaproveitar=d.modo==='A'&&pedidoEquipe&&/\b(encurte|reduza|resuma)\b/iu.test(pedidoEquipe)&&quantidade===2&&fotos.length===3&&fotos.every(h=>fotosObservadas[h]);
 let linhas=[];
 const evidencias=projetos.get(d.cliente)?.fotos.filter(f=>f.observacao);
 if(evidencias?.length && quantidade && quantidade<=evidencias.length){
  const cenas=Array.from({length:quantidade},(_,i)=>evidencias.slice(Math.floor(i*evidencias.length/quantidade),Math.floor((i+1)*evidencias.length/quantidade)).map(f=>f.sha));
  for(let i=0;i<cenas.length;i++)linhas.push(await redigirCena(d,instrucao,{cenas,leitura:Array(quantidade)},i,linhas));
 }else if(podeReaproveitar){
  const sequencia={cenas:[[fotos[0]],fotos.slice(1)],leitura:Array(2)};
  const anterior=d.videos.at(-1),abertura=anterior.copy.split('\n')[0];
  const podePreservar=anterior.leitura.length>quantidade&&anterior.leitura[0].confere&&avaliarCena(abertura,sequencia.cenas[0])&&!conceitosEm(abertura,focoFinal(pedidoEquipe)).length&&anterior.revisaoDasCenas?.pareceres.some(p=>p.tela===1&&p.decisao==='específica'&&p.citacaoValida);
  if(podePreservar)linhas.push(abertura);
  for(let i=linhas.length;i<2;i++)linhas.push(await redigirCena(d,pedidoEquipe,sequencia,i,linhas));
 }else{
 const partes=await chamar(d,'Marketing',funcoes.Marketing,'Escreva as palavras finais que o público vai ler. Uma frase breve e natural por campo, sem rótulos nem descrições de como filmar. Use apenas fatos do briefing. Detalhes de cor, intensidade, acabamento e modelos de carros requerem evidência e devem ser omitidos quando ausentes. O ajuste mais recente tem precedência sobre a quantidade original. Em refação, escreva uma versão diferente.',JSON.stringify({briefing:d.briefing,pedido:d.pedido,anterior:v?.texto,ajuste:d.ajuste}),obj(formato));
 linhas=Object.values(partes).map(s=>s.trim());
 if(linhas.some(s=>!s)||linhas.join('\n')===v?.texto){
  const tentativa=await chamar(d,'Marketing',funcoes.Marketing,'Você é redator. Responda exclusivamente com as frases finais da peça, uma por linha, em português. Produza uma nova redação completa que execute o ajuste. Sem JSON, título, rótulos nem comentário.',[d.briefing,'Versão anterior:',v?.texto||'','Pedido vigente:',instrucao].join('\n'));
  linhas=tentativa.split(/\n+/).map(s=>s.replace(/^\s*(?:[-•]|\d+[.)])\s*/,'').trim()).filter(Boolean);
  if(quantidade && linhas.length===1)linhas=linhas[0].split(/(?<=[.!?])\s+/u);
 }
 if(quantidade && (linhas.length!==quantidade || linhas.some(s=>!s) || linhas.join('\n')===v?.texto)){
  linhas=[];
  for(let i=0;i<quantidade;i++){
   const anteriores=v?.texto.split(/\n+/)||[];
   const referencia=anteriores[Math.round(i*(anteriores.length-1)/Math.max(1,quantidade-1))]||d.pedido;
   const trecho=await chamar(d,'Marketing',funcoes.Marketing,'Você edita uma linha de texto por vez em português do Brasil. Devolva somente a linha reescrita. Use linguagem simples, sem adjetivos promocionais.', 'Pedido de revisão: '+instrucao+'\nPosição desta linha: '+(i+1)+' de '+quantidade+'\nTexto de partida desta linha: '+referencia+'\nReescreva essa linha de forma mais curta.' );
   const frase=trecho.trim().replace(/^[“"]|[”"]$/g,'').split(/\n|(?<=[.!?])\s+/u).map(s=>s.trim()).find(s=>s.length>3&&!linhas.includes(s));
   if(!frase||linhas.includes(frase))throw Error('O texto individual exige revisão');
   linhas.push(frase);
  }
 }
 }
 const p={texto:linhas.join('\n')};
 if(!p.texto||p.texto===v?.texto||(quantidade&&linhas.length!==quantidade))throw Error('Redação precisa de direção após duas tentativas de formato');
 const nova={n:d.versoes.length+1,texto:p.texto.trim(),autor:funcoes.Marketing,anterior:v?.n??null,aprovacaoCliente:'Não registrada'};
 d.versoes.push(nova);evento(d,'revisão','Marketing','Redação','Entregou copy', {versao:nova.n});return;
 }
 if(d.estado==='revisão'){
 const pedidoVigente=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
 const parecer=await chamar(d,'Marketing','Gerência','Avalie se estas frases podem seguir para preparação de montagem. A copy é texto para o público. Não é a lista de fotos, a descrição da edição nem o vídeo pronto. O briefing histórico pode descrever outro formato. Julgue a adaptação pelo pedido vigente e pelos fatos das imagens. Uma preferência editorial pode constar no parecer. Para bloquear, transcreva literalmente o requisito descumprido do pedido vigente e as palavras específicas da copy em conflito. Quando não houver conflito verificável envie para montagem. Em encaminhar deixe os dois trechos vazios.',JSON.stringify({briefingDeOrigem:d.briefing,fatosDasImagens:projetos.get(d.cliente)?.fotos.map(f=>f.observacao?.dados).filter(Boolean),pedidoVigente,copy:v.texto,criterio:d.historico.findLast(e=>e.acao==='Delegou a revisão')?.criterio}),obj({decisao:{type:'string',enum:['encaminhar','devolver']},parecer:string,requisito:string,trechoCopy:string}));
 if(!parecer.parecer.trim())throw Error('Parecer vazio');
 if(parecer.decisao==='devolver'&&alegacaoDeContagemRefutada(parecer.parecer,pedidoVigente,v.texto)){
  evento(d,'revisão','Marketing','Conferência de evidências','Conferiu a quantidade solicitada',{versao:v.n,...parecer,medicao:conferirPedido(pedidoVigente,{copy:v.texto})});
  parecer.decisao='encaminhar';parecer.parecer='Contagem de frases confirmada na copy.';
 }
 const citouTudo=parecer.requisito.trim()===pedidoVigente.trim() && parecer.trechoCopy.trim()===v.texto.trim() && v.texto.split('\n').length>1 && /[.!?]\s+\S/u.test(pedidoVigente);
 if(parecer.decisao==='devolver' && (citouTudo||!(explicacaoOriginal(parecer.parecer,[pedidoVigente,v.texto,d.briefing]) && parecer.requisito.trim().length>=10 && pedidoVigente.includes(parecer.requisito) && parecer.trechoCopy.trim().length>=4 && v.texto.includes(parecer.trechoCopy)))){
  evento(d,'revisão','Marketing','Conferência de evidências','Ressalva editorial sem citação verificável',{versao:v.n,...parecer});
  parecer.decisao='encaminhar';parecer.parecer='Seguir para preparação com ressalva registrada, pendente de conferência humana.';
 }
 if(parecer.decisao==='devolver'){d.ajuste=[d.ajuste,parecer.parecer].filter(Boolean).join('\n');d.voltas++;evento(d,d.voltas>1?'precisa de direção':'redação','Marketing','Gerência de Marketing','Devolveu para redação',{versao:v.n,...parecer});return}
 evento(d,'aguardando aceite','Marketing','Gerência de Marketing','Ofereceu versão a Audiovisual',{versao:v.n,...parecer});return;
 }
 const m=await delegar(d,'Audiovisual');
 const entrega=d.historico.findLast(e=>e.acao==='Ofereceu versão a Audiovisual'&&e.versao===v.n);
 if(!entrega)throw Error('Versão sem encaminhamento');
 const pacote={versao:v.n,copy:v.texto,briefing:d.briefing,parecer:entrega.parecer,aprovacaoCliente:v.aprovacaoCliente};
 const resp=await chamar(d,'Audiovisual','Gerência','Você recebe o trabalho para INICIAR a preparação da montagem. A seleção das fotos e a conferência do vídeo são responsabilidades futuras da sua própria área. Confira versão, texto curto e ordem narrativa. Devolva a Marketing somente se identificar um impedimento no texto, citando literalmente o trecho e o requisito descumprido. Aceitar transferência é assumir a tarefa. Em aceitar deixe os dois trechos vazios.',JSON.stringify({delegacao:m,pacote,ultimoPedido:d.ajuste||d.pedido}),obj({decisao:{type:'string',enum:['aceitar','devolver']},motivo:string,requisito:string,trechoCopy:string}));
 const pedidoVigente=d.historico.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido;
 if(resp.decisao==='devolver'&&alegacaoDeContagemRefutada(resp.motivo,pedidoVigente,v.texto)){
  evento(d,'aguardando aceite','Marketing','Conferência de evidências','Conferiu a quantidade solicitada',{versao:v.n,...resp,medicao:conferirPedido(pedidoVigente,{copy:v.texto})});
  resp.decisao='aceitar';resp.motivo='Quantidade conferida na versão recebida. Segue para montagem e leitura dos quadros.';
 }
 if(resp.decisao==='devolver' && !(explicacaoOriginal(resp.motivo,[d.pedido,d.ajuste||'',d.briefing,v.texto]) && resp.requisito.trim().length>=10 && [d.pedido,d.ajuste||'',d.briefing].some(s=>s.includes(resp.requisito)) && resp.trechoCopy.trim().length>=4 && v.texto.includes(resp.trechoCopy))){
  evento(d,'aguardando aceite','Marketing','Conferência de evidências','Ressalva de montagem sem citação verificável',{versao:v.n,...resp});
  resp.decisao='aceitar';resp.motivo='Preparação de montagem com ressalva registrada. Revisão humana pendente.';
 }
 if(resp.decisao==='devolver'){d.ajuste=[d.ajuste,resp.motivo].filter(Boolean).join('\n');d.voltas++;evento(d,d.voltas>1?'precisa de direção':'redação','Marketing','Gerência de Audiovisual','Devolveu o encaminhamento',{...pacote,...resp,delegacao:m});return}
 evento(d,d.modo?'montagem':'recebida para montagem',d.modo==='B'?'Marketing':'Audiovisual','Gerência de Audiovisual','Aceitou a versão e atribuiu a preparação de montagem',{...pacote,...resp,funcionario:funcoes.Audiovisual,delegacao:m});
}
const pendentes=['redação','revisão','aguardando aceite','montagem','revisão do MP4','revisão das legendas','consolidação','correção do texto'];
export async function retomar(){
 if(busy)return;busy=true;
 try{for(;;){const d=all().reverse().find(x=>pendentes.includes(x.estado));if(!d)break;
 try{await work(d)}catch(e){evento(d,'precisa de direção',d.dono,'Sistema','Execução interrompida',{motivo:e.message})}
 }}finally{busy=false}
}
export function consulta(id){
 if(!id)return all().map(d=>({id:d.id,pedido:d.pedido,estado:d.estado,dono:d.dono,modo:d.modo,cliente:d.cliente,solicitante:d.historico[0]?.autor,versaoCadastro:d.historico[0]?.versaoDoFluxo||null,em:d.historico.at(-1)?.em,ultima:d.historico.at(-1)?.acao,motivo:d.historico.at(-1)?.motivo}));
 const d=get(id);
 if(d)for(const video of d.videos||[]){
  const ajustes=d.historico.filter(e=>e.acao==='Solicitou ajuste');
  const pedido=video.rodada===1?d.pedido:ajustes[video.rodada-2]?.motivo||d.pedido;
  video.conferenciaAtual=conferirPedido(pedido,video,projetos.get(d.cliente));
 }
 return d;
}
export {all as demandasDeVideo};
export function solicitar(x,autor='Fernando · ensaio da equipe'){
 if(!x||typeof x.pedido!=='string'||!x.pedido.trim()||x.pedido.length>2500||!/^[-0-9a-f]{36}$/.test(x.chave))throw Error('Pedido inválido');
 const projeto=projetoParaMontagem(x.cliente,autor);
 if(!projeto)throw Error('Material de montagem indisponível para este pedido.');
 if(x.projeto!==undefined&&String(x.projeto)!==String(projeto.projeto))throw Error('Confira o projeto e as imagens disponíveis para este cliente.');
 const prev=db.prepare('SELECT corpo FROM demandas WHERE chave=?').get(x.chave);
 if(prev){const antiga=JSON.parse(prev.corpo);if(antiga.historico[0]?.autor!==autor||antiga.pedido!==x.pedido.trim()||(antiga.modo||'A')!==(x.modo||'A')||antiga.cliente!==x.cliente)throw Error('Chave já usada por outro pedido');return antiga}
 const d={id:randomUUID(),cliente:projeto.id,projeto:projeto.projeto,pedido:x.pedido.trim(),briefing:projeto.briefing,pedidoAtual:1,voltas:0,versoes:[],historico:[]};
 if(x.modo!==undefined&&!['A','B'].includes(x.modo))throw Error('Modo inválido');
 d.modo=x.modo||'A';
 db.exec('BEGIN IMMEDIATE');
 try{db.prepare('INSERT INTO demandas VALUES(?,?,?)').run(d.id,x.chave,JSON.stringify(d));
 evento(d,'redação','Marketing',autor,'Criou a demanda');db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 setImmediate(retomar);return d;
}
export function devolver(id,x,autor='Fernando · ensaio da equipe'){
 const d=get(id);if(!d||!['recebida para montagem','precisa de direção','conferência interna','revisado internamente'].includes(d.estado)||x.evento!==d.historico.length||typeof x.motivo!=='string'||!x.motivo.trim()||x.motivo.length>2500)throw Error('Confira a versão e informe a alteração');
 d.ajuste=x.motivo.trim();d.voltas=0;d.pedidoAtual++;
 evento(d,'redação','Marketing',autor,'Solicitou ajuste',{motivo:d.ajuste,versao:d.versoes.at(-1)?.n});setImmediate(retomar);return d;
}
export function aprovar(id,x){
 const d=get(id),video=d?.videos?.at(-1);
 if(!video||d.estado!=='conferência interna'||video.rodada!==d.pedidoAtual||video.versao!==d.versoes.at(-1)?.n||video.hash!==x.hash||video.versao!==x.versao||d.historico.length!==x.evento||x.conferido!==true||!['ensaio','editorial'].includes(x.finalidade))throw Error('A versão mudou ou a conferência está pendente.');
 video.aprovacao={autor:'Fernando',em:new Date().toISOString(),hash:video.hash,versao:video.versao,finalidade:x.finalidade};
 evento(d,'revisado internamente',d.dono,'Fernando','Registrou conferência interna por versão',{versao:video.versao,hash:video.hash,finalidade:x.finalidade});return d;
}
