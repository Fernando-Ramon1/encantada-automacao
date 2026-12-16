import {focoFinal,conceitosEm} from './ideias.mjs';
import {chamar,obj,string} from './motor.mjs';

// Notas descritivas da inspeção visual das fontes. Os hashes identificam
// exatamente as fotos. Não contêm legendas nem intenções do cliente.
import {projetos} from './projetos.mjs';
import {concordarSiglasDaObra,identificacaoPedida} from './conferencia.mjs';
export const fotosObservadas={
 ...Object.fromEntries([...projetos.values()].flatMap(p=>p.fotos.filter(f=>f.observacao).map(f=>[f.sha,f.observacao]))),
 e426ca128dc7b14a9f940088213b49b9f9ba9e6234b3d17e1a65f57c1361cc44:{
  dados:{local:'Jetour Palmas',pontoDeVista:'calçada',objetoVisível:'carros em exposição',posiçãoDosCarros:'interior do edifício',elementoEntreACâmeraEOsCarros:'fachada de vidro'},
  aspectos:[['calçada','rua','fora','exterior','antes de entrar'],['carro','veículo','automóv'],['vidr','vidra','fachada','vitrine','visíve','enxerg','ver','veem','avist']]},
 '1b0f3a51c5fc99f07d522b3d923eb20e9ccc00d10d0ab732c1e8def74bd1d21b':{
  dados:{pontoDeVista:'interior',primeiroPlano:'veículo cinza',segundoPlano:'veículo branco',parede:'marca Jetour'},
  aspectos:[['cinza','prata','branco','marca','jetour'],['carro','veículo','parede','lado','frente']]},
 '21710a4c54b86a06f6466dd9eb5645032b9c3233f5dbfe99c2332705b22636b2':{
  dados:{local:'showroom',elementosVisíveis:'pontos de luz',disposiçãoDosPontos:'fileiras paralelas',posiçãoDasFileiras:'no teto'},
  aspectos:[['teto','acima','sobre','luz','iluminação','luminária'],['faixa','fileira','paralel','linha','sequência','alinha']]},
};
const normal=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
function contem(s,opcoes){const palavras=normal(s).match(/[a-z0-9]+/g)||[];return opcoes.some(o=>o.includes(' ')?palavras.join(' ').includes(normal(o)):palavras.some(p=>p.startsWith(normal(o))))}
export function atribuiuEtapasAoGrupo(texto,fonte){
 if(!fonte?.etapas||!fonte.participantes||fonte.responsabilidadesPorParticipante)return false;
 const nomes=normal(fonte.participantes).split(/\s+e\s+|,\s*/).filter(Boolean);
 if(nomes.length<2)return false;
 const frase=normal(texto);
 if(!nomes.every(n=>frase.includes(n)))return false;
 const fim=Math.max(...nomes.map(n=>frase.indexOf(n)+n.length));
 const verbos=frase.slice(fim).match(/\b[a-z]{4,}(?:am|em)\b/g)||[];
 const etapas=normal(fonte.etapas).split(/\s+e\s+|,\s*/).map(e=>e.trim().replace(/(?:acao|icao|agem)$/,'')).filter(e=>e.length>=4);
 return etapas.length>0&&etapas.every(e=>verbos.some(v=>v.startsWith(e)));
}
export function repetiuInstrucaoDeProcesso(texto,fonte){
 if(!fonte?.etapas)return false;
 const linha=normal(texto).trim();
 return /^(?:ligue|conecte|relacione|mencione|cite|explique|mostre|finalize|termine)\s+(?!para\b)/.test(linha)&&normal(fonte.etapas).split(/\s+e\s+|,\s*/).every(etapa=>linha.includes(etapa.trim()));
}
export function inferiuOrdem(texto,fonte){
 return !!(fonte?.etapas&&!fonte.cronologia&&/\b(?:preced\w*|suced\w*|posterior\w*|anterior(?:mente)?|primeiramente|seguid[ao]s?|antes|depois|concluid[ao]s?|finalizad[ao]s?)\b/.test(normal(texto)));
}
export function avaliarCena(frase,fotos){
 if(fotos.some(hash=>{const dados=fotosObservadas[hash]?.dados;return atribuiuEtapasAoGrupo(frase,dados)||repetiuInstrucaoDeProcesso(frase,dados)||inferiuOrdem(frase,dados)}))return false;
 return fotos.some(hash=>{const f=fotosObservadas[hash];return f&&f.aspectos.every(grupo=>contem(frase,grupo))});
}
function faltaFonteDaCena(video,i){
 const fotos=video.cenas?.[i]||[];
 const semNota=fotos.filter(hash=>!fotosObservadas[hash]?.dados);
 if(fotos.length&&!semNota.length)return null;
 return {tipo:'referência visual ausente',tela:i+1,requisito:'Conferir a imagem usada na cena '+(i+1),trecho:video.leitura[i].texto,fotos:semNota,situacao:'pendente',motivo:fotos.length?'Falta uma descrição visual conferida para a foto usada nesta cena.':'Falta identificar a foto usada nesta cena.'};
}
export function revisarCenas(video){
 return video.leitura.flatMap((l,i)=>{
  const faltante=faltaFonteDaCena(video,i);
  if(faltante)return [faltante];
  const fotos=video.cenas[i];
  if(avaliarCena(l.texto,fotos))return [];
  return [{tipo:'sem observação concreta',tela:i+1,requisito:'Oferecer um detalhe verificável da cena',trecho:l.texto,fotos,situacao:'pendente',motivo:'A legenda não conecta um detalhe reconhecível a outro elemento da foto. Só nomear o local, anunciar o percurso ou dizer que há luz não explica o que observar.'}];
 });
}
function revisarFluidez(texto){
 if(/(?:^|[^\p{L}])(?:vê|veem|avista|observa|percebe|nota|encontra)-se\b/iu.test(texto))return 'Troque a construção impessoal por fala direta, com ação e sujeito claros.';
 if(/(?:^|,\s*)(?:vê|aviste|veja)(?=\s)/iu.test(texto.trim()))return 'Explicite quem vê ou faça do objeto visível o sujeito da frase.';
 if(/\b(?:estão|está|são)\s+(?:alinhad[ao]s?|distribuíd[ao]s?|organizad[ao]s?|posicionad[ao]s?)\b/iu.test(texto))return 'Dê a informação com um verbo simples e elimine a locução passiva.';
 if(texto.trim().split(/\s+/).length>14)return 'Condense a legenda sem perder a relação entre os elementos da cena.';
 return null;
}
export async function conferirInformacao(d,video,consultar=chamar,registrarCena){
 const pareceres=[],faltas=[];
 for(const [i,l] of video.leitura.entries()){
  const faltante=faltaFonteDaCena(video,i);
  if(faltante){faltas.push(faltante);continue}
  const fontes=video.cenas[i].map(hash=>({hash,dados:fotosObservadas[hash].dados}));
  const formato=(trecho=string)=>obj({decisao:{type:'string',enum:['específica','óbvia ou genérica','sem apoio visual','redação truncada']},trecho,justificativa:string});
  const entrada={legenda:l.texto,notas:fontes.map(f=>f.dados)};
  const examinar=(regra,payload,esquema=formato())=>consultar(d,'Marketing','Edição de texto',regra,JSON.stringify(payload),esquema);
  let parecer=await examinar('Você é editor independente. Leia a legenda extraída do vídeo. Se apagarmos da frase o nome do local e as palavras do briefing, que observação concreta sobra? Uma frase pode ser curta e boa se explica o que observar, de onde, ou a relação entre elementos. Reprove elogio genérico, tautologia, rótulo, gramática truncada e afirmação incompatível com as notas (veja quem observa, posição e movimento). Verifique o sentido da frase inteira, não só a coincidência de palavras. Não exija que todo elemento da foto seja mencionado. Escolha específica somente quando as notas sustentarem a observação. Cite literalmente o trecho decisivo da legenda e explique a relação que o sustenta.',entrada);
  function citacao(p){
   const termo=p.trecho.trim();
   const indice=l.texto.toLocaleLowerCase('pt-BR').indexOf(termo.toLocaleLowerCase('pt-BR'));
   return termo&&indice>=0&&p.justificativa.trim()?l.texto.slice(indice,indice+termo.length):'';
  }
  let trecho=citacao(parecer),anterior;
  if(!trecho){
   anterior=parecer;
   const passagens=[...new Set([l.texto,...l.texto.split(/[,;.!?—]+/u).map(s=>s.trim()).filter(s=>s&&s!==l.texto.replace(/[.!?]+$/u,''))])];
   const selecao=formato({type:'string',enum:[...passagens,'']});
   parecer=await examinar('Reavalie a legenda e as notas da foto. Escolha a passagem da legenda à qual seu parecer se aplica. Deixe o trecho vazio se não puder vincular o parecer. Explique como a passagem se relaciona com a foto e dê sua decisão editorial. Selecionar o texto lido no MP4 identifica a passagem que você avaliou; a decisão depende do que a foto sustenta.',{...entrada,passagens,parecerAnterior:anterior},selecao);
   trecho=citacao(parecer);
  }
  const valido=!!trecho;
  pareceres.push({tela:i+1,fotos:fontes.map(f=>f.hash),...parecer,...(anterior?{parecerAnterior:anterior}:{}),...(valido?{trecho}:{}),citacaoValida:valido});
  const fluidez=revisarFluidez(l.texto);
  if(fluidez)faltas.push({tipo:'sem observação concreta',tela:i+1,requisito:'Usar linguagem direta na tela',trecho:l.texto,situacao:'pendente',motivo:fluidez});
  const ancora=avaliarCena(l.texto,video.cenas[i]);
  if(!valido||parecer.decisao!=='específica'||!ancora)faltas.push({tipo:!valido&&ancora?'parecer da cena inconclusivo':'sem observação concreta',tela:i+1,requisito:'Sustentar uma observação útil e correta na foto',trecho:l.texto,fotos:fontes.map(f=>f.hash),situacao:'pendente',motivo:!ancora?'A legenda não identifica a relação visual documentada para esta cena.':valido?parecer.justificativa:'Após duas leituras, o gerente ainda não vinculou o parecer à legenda do MP4.'});
  registrarCena?.(pareceres.at(-1),faltas.filter(f=>f.tela===i+1));
 }
 return {pareceres,faltas};
}
export async function redigirCena(d,pedido,video,i,anteriores=[]){
 const fotos=video.cenas[i],ultima=i===video.leitura.length-1;
 const escolhida=fotos.at(-1),f=fotosObservadas[escolhida];
 if(!f)throw Error('Falta observação da foto usada nesta tela.');
 const foco=ultima?pedido.match(/(?:termine|encerre|finalize)\s+(?:mencionando|citando)\s+([^.!?]+)/iu)?.[1]:null;
 const reservados=ultima?[]:focoFinal(pedido);
 const requisitos=(normal(foco||'').match(/[a-z]+/g)||[]).filter(p=>p.length>2);
 const fonte={...f.dados};
 if(i===0){
  const nomes=identificacaoPedida(pedido,projetos.get(d.cliente));
  if(nomes.length){fonte.identificacaoDoProjeto=nomes;requisitos.push(...nomes)}
 }
  if(i===0 && fonte.nome && /(?:nome|apresente|identifiqu|obra)/iu.test(pedido))requisitos.push(normal(fonte.nome));
 if(fonte.objetoVisível&&!requisitos.includes(normal(fonte.local)))delete fonte.local;
 const fimPedido=ultima?pedido.match(/(?:termine|encerre|finalize|conclua)\s+[^.!?]+/iu)?.[0]:null;
 if(fimPedido&&fonte.participantes&&!/(?:quem|participantes|empresas|envolvidos|responsáveis)/iu.test(fimPedido)&&!normal(fonte.participantes).split(' e ').some(n=>normal(fimPedido).includes(n))){
  delete fonte.participantes;
  fonte.pergunta='Que relação entre as etapas está documentada nesta obra?';
 }
 const pergunta=fonte.pergunta|| (fonte.pontoDeVista==='calçada'?'O que quem passa na calçada consegue ver lá dentro?':fonte.disposiçãoDosPontos?'Como estão distribuídas as luzes no espaço?':'Qual elemento da cena está mais perto e qual está ao fundo?');
 const itens=fonte.etapas&&fonte.itensDoEscopo?fonte.itensDoEscopo.split(/,\s*|\s+e\s+/).map(s=>s.trim()).filter(Boolean):[];
 let retorno;
 for(let t=0;t<4;t++){
  const orientacao=fonte.pergunta?'Escreva uma frase de até doze palavras para acompanhar a imagem. Responda à pergunta usando só os fatos da cena. Use linguagem natural e preserve os termos técnicos.':fonte.objetoVisível?'Escreva uma frase curta para um Reel em português brasileiro. Use você como sujeito explícito ou faça dos carros o sujeito. Mostre o que a pessoa consegue enxergar da calçada. Prefira a palavra calçada ao par fora e dentro.':fonte.disposiçãoDosPontos?'Conte como as luzes se distribuem no espaço em uma frase curta de português brasileiro. Use voz ativa e um único verbo. Qual desenho os pontos de luz formam no teto? Responda diretamente a essa pergunta. Use o verbo da pergunta conjugado no presente. Até dez palavras. Inclua o local se exigido.':fonte.primeiroPlano?'Descreva a posição relativa dos dois veículos em português brasileiro. Forme uma oração com verbo conjugado. Use os nomes e as cores, sem títulos nem enumerações.': 'Você edita textos curtos para tela em português do Brasil. Fale com quem assiste ao Reel, em português brasileiro de conversa. Responda com até 12 palavras. Escolha um sujeito concreto e um verbo simples. Elimine construções impessoais e palavras que a imagem já explica. Use ordem natural, sujeito e verbo. Evite lista, metáfora, adjetivos promocionais, movimento inventado e qualquer comentário. Para dizer de onde se vê algo, prefira abrir a frase com o lugar de observação. Escreva para quem verá a foto.';
  const objetivo=fimPedido||pergunta;
  const orientacaoFinal=fonte.pergunta?orientacao+' A orientação da equipe prevalece sobre a pergunta auxiliar da foto. Expresse a relação entre as ações pedidas. Se faltar espaço, selecione um único exemplo documentado em lugar de enumerar vários. Use um verbo para explicar o que acontece.':orientacao;
  const delegacao=d.historico?.findLast(h=>['Devolveu para redação','Devolveu o encaminhamento','Solicitou ajuste'].includes(h.acao));
  const parecer=delegacao&&delegacao.acao!=='Solicitou ajuste'?{observacao:delegacao.parecer||delegacao.motivo,trecho:delegacao.trechoCopy,versaoAnterior:d.versoes.at(-1)?.texto}:null;
  const criterio=fonte.etapas&&fonte.participantes&&!fonte.responsabilidadesPorParticipante?' A fonte identifica participantes e etapas no conjunto da obra. Descreva o processo do projeto sem atribuir individualmente atividades que a fonte não distribui.':'';
  const compromisso=itens.length?' Escolha um dos itens do escopo no primeiro campo. Escreva para quem vê o vídeo. Use o projeto ou o item como sujeito. O vínculo documentado é que as duas atividades fazem parte da mesma entrega. Preserve essa relação sem descrever sequência, causa, conclusão ou divisão das empresas. Inclua o item na frase.':'';
  const estrutura=itens.length?obj({itemDoEscopo:{type:'string',enum:itens},legenda:string}):obj({legenda:string});
  const r=await chamar(d,'Marketing','Redação da cena',orientacaoFinal+criterio+compromisso,JSON.stringify({objetivoDaTela:objetivo,pergunta,fatos:fonte,termosObrigatorios:requisitos,assuntoReservadoParaOutraTela:reservados,telasAnteriores:anteriores,parecerDaGerencia:parecer,revisao:retorno}),estrutura);
  const linha=concordarSiglasDaObra(r.legenda.trim(),pedido,projetos.get(d.cliente));const problemas=[];
  if(r.itemDoEscopo&&!normal(linha).includes(normal(r.itemDoEscopo.replace(/s$/i,''))))problemas.push('Seu item selecionado foi '+r.itemDoEscopo+'. Inclua esse elemento na própria legenda.');
  if(inferiuOrdem(linha,fonte))problemas.push('A fonte relata o escopo, sem confirmar conclusão nem ordem temporal. Restrinja a frase à relação documentada.');
  const fluidez=revisarFluidez(linha);if(fluidez)problemas.push(fluidez);
  if(atribuiuEtapasAoGrupo(linha,f.dados))problemas.push('As etapas são da entrega conjunta. A fonte não identifica qual empresa executou cada etapa.');
  if(repetiuInstrucaoDeProcesso(linha,f.dados))problemas.push('Você repetiu uma instrução de produção como se fosse uma ordem para o público. Escreva uma afirmação sobre o que a obra reúne.');
  const ausentes=f.aspectos.filter(g=>!contem(linha,g));
  if(ausentes.length)problemas.push('Situe a relação visual. Consulte estes aspectos: '+JSON.stringify(ausentes));
  if(requisitos.some(x=>!contem(linha,[x])))problemas.push('Inclua na mesma frase todos os termos obrigatórios: '+requisitos.join(', '));
  if(conceitosEm(linha,reservados).length)problemas.push('Deixe o tema do encerramento para a tela seguinte.');
  if(linha.split(/\s+/).length>16||linha.length>95||linha.includes(':')||linha.split(/(?<=[.!?])\s+|\n/).length>1)problemas.push('Reduza para uma frase curta com verbo.');
  if(!problemas.length&&itens.length){
   const parecer=await chamar(d,'Marketing','Conferência da equivalência','Compare a legenda com os dados da tarefa. Classifique a relação que a frase afirma, mesmo indiretamente. Uma lista de atividades e de participantes sustenta somente o escopo conjunto. Para dizer qual etapa antecede a outra, como elas causam um resultado ou quem executa cada atividade, a fonte precisa ser explícita. Copie o trecho da legenda que expressa a relação e explique a classificação.',JSON.stringify({legenda:linha,dados:f.dados}),obj({relacao:{type:'string',enum:['escopo conjunto','ordem temporal','responsabilidade individual','causa ou resultado','relação indefinida']},trecho:string,motivo:string}));
   if(parecer.relacao!=='escopo conjunto'||!parecer.trecho.trim()||!linha.includes(parecer.trecho.trim()))problemas.push('Conferência do vínculo entre as atividades · '+parecer.relacao+' · '+parecer.motivo);
  }
  if(!problemas.length)return linha;
  retorno={rascunho:linha,ajustes:problemas};
 }
 throw Error('Sem legenda verificável para esta cena: '+JSON.stringify(retorno));
}
