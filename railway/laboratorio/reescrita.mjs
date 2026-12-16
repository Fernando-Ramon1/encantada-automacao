import {chamar,funcoes} from './motor.mjs';
import {repeticoes} from './repeticao.mjs';
import {conceitosEm} from './ideias.mjs';
import {redigirCena} from './cenas.mjs';
const numeros={uma:1,duas:2,dois:2,'três':3,quatro:4,cinco:5,seis:6};
async function reformularConvite(d,falta,frase){
 // Preserve the subject and its original locative complement. Ask the writer
 // for the missing predicate only when the existing phrase has this shape.
 const chamada=new RegExp('^(?:[^:;.!?]{1,30}:\\s*)?'+falta.verbo+'\\s+((?:a|as|o|os)\\s+.+?)\\s+((?:sob|sobre|entre|diante de|ao lado de)\\s+.+?)[.!?]?$','iu');
 const partes=frase.match(chamada);
 if(!partes)return null;
 const [,sujeito,local]=partes;
 const tarefa='Escolha um predicado curto, completo e intransitivo. Ele deve fazer sentido mesmo se a frase terminar nele. Se o verbo exigir pronome, inclua o pronome. Se exigir objeto direto, inclua o objeto na lacuna. Conjugue no presente para o sujeito informado. Preserve o sentido da legenda. Escolha uma ação que a imagem sustente. Responda somente com as palavras da lacuna, sem pontuação.\nSujeito: '+sujeito+'\nFrase com lacuna: '+sujeito+' ____ '+local+'.';
 const resposta=(await chamar(d,'Marketing',funcoes.Marketing,'Você é revisor de legendas. Faça uma edição mínima de concordância e fluidez.',tarefa)).trim().replace(/[.!?]$/,'');
 if(!/^[\p{L}-]+(?: [\p{L}-]+){0,2}$/u.test(resposta)||resposta.toLowerCase().includes(falta.verbo))return null;
 return sujeito[0].toLocaleUpperCase('pt-BR')+sujeito.slice(1)+' '+resposta+' '+local+'.';
}
export async function reescrever(d,pedido,video){
 const qtd=pedido.match(/\b(uma|duas|dois|três|quatro|cinco|seis|[1-6])\s+(?:frases|textos|telas)\b/i)?.[1]?.toLowerCase();
 const total=numeros[qtd]||Number(qtd)||video.leitura.length;
 const fim=pedido.match(/\b(?:termine|encerre|finalize)\s+(?:mencionando|citando)\s+(?:(?:o|a|os|as)\s+)?([\p{L}\d-]+)(?:\s+(?:no|na|nos|nas)\s+([\p{L}\d-]+))?/iu);
 const inicio=pedido.match(/\bpercurso\s+d[oa]\s+([\p{L}-]+)\s+(?:ao|à|até)\b/iu);
 const linhas=[];
 const soRepeticao=video.pendenciasDetectadas.length>0&&video.pendenciasDetectadas.every(f=>f.tipo==='chamada repetida')&&video.leitura.length===total;
 const material=d.briefing.split(/\r?\n/).filter(l=>/^(Tema|Abordagem):/i.test(l)).join('\n')||d.briefing;
 const pontuais=video.leitura.length===total&&video.pendenciasDetectadas.length>0&&video.pendenciasDetectadas.every(f=>f.tipo==='parecer da coordenação'&&Number.isInteger(f.tela)&&f.tela>=1&&f.tela<=total);
 for(let i=0;i<total;i++){
  if(pontuais&&!video.pendenciasDetectadas.some(f=>f.tela===i+1)){linhas.push(video.copy.split('\n')[i]);continue}

  if(video.pendenciasDetectadas.some(f=>['sem observação concreta','ideia repetida','identificação da obra'].includes(f.tipo))&&video.cenas?.length===total){
   const pendente=video.pendenciasDetectadas.some(f=>f.tela===i+1||!f.tela);
   linhas.push(pendente?await redigirCena(d,pedido,video,i,linhas):video.copy.split('\n')[i]);continue;
  }
  const semanticas=video.pendenciasDetectadas.filter(f=>f.tipo==='ideia repetida');
  const ideia=semanticas.find(f=>f.tela===i+1);
  if(semanticas.length&&!ideia){linhas.push(video.copy.split('\n')[i]);continue}
  const faltas=video.pendenciasDetectadas.filter(f=>f.tipo==='chamada repetida'&&f.tela===i+1);
  if(soRepeticao&&!faltas.length){linhas.push(video.copy.split('\n')[i]);continue}
  const termos=i===total-1&&fim?fim.slice(1).filter(Boolean):i===0&&inicio?[inicio[1]]:[];
  const prompt='Escreva uma legenda curta em português brasileiro para a tela '+(i+1)+' de '+total+'. '+(i===0?'Apresente a primeira cena de acordo com o briefing e com a imagem correspondente.':'Acrescente um detalhe desta cena que a fonte sustenta. Confira a continuidade com as telas anteriores.')+' Parecer sobre esta tela: '+JSON.stringify(video.pendenciasDetectadas.filter(f=>!f.tela||f.tela===i+1).map(f=>f.motivo))+' Inclua as palavras '+termos.join(', ')+'. Use um verbo no presente. Responda só com uma frase de até 14 palavras.\nBriefing: '+material+'\nPedido: '+pedido+(linhas.length?'\nA tela anterior diz: '+linhas.at(-1):'');
  let erros=[],escolhida;
  for(let t=0;t<3;t++){
   const orientacao=faltas.length?'\nA legenda anterior já fez um convite. Agora descreva a cena diretamente com sujeito e verbo, sem dar outra ordem ao leitor. Preserve o sentido desta tela: '+video.leitura[i].texto+'\nEvite repetir: '+faltas.map(f=>f.verbo).join(', ')+'.':'';
   const revisaoMinima='Revise apenas a frase desta tela para que continue a frase anterior sem repetir a chamada ao leitor. Converta a ação em uma oração declarativa, com sujeito e verbo. Preserve as relações entre os elementos da cena, os artigos e as preposições. Escreva português brasileiro corrente, sem estilo telegráfico. Devolva apenas a frase revisada.\nTela anterior: '+linhas.at(-1)+'\nFrase a revisar: '+video.leitura[i]?.texto+'\nPedido da equipe: '+pedido+'\nFonte: '+material;
   const localizada=soRepeticao&&t===0?await reformularConvite(d,faltas[0],video.leitura[i].texto):null;
   const referencia=material.match(/^Tema:\s*([^—\r\n]+)/mi)?.[1].trim();
   const fontesDaCena=material.split(/(?<=[.;])\s+|\r?\n/).filter(s=>!conceitosEm(s,ideia?.reservar||[]).length);
   const novaIdeia=ideia&&i>0?'Escreva uma legenda breve para a próxima cena, acrescentando uma observação concreta do briefing. Evite apenas reformular a tela preservada. '+JSON.stringify({material,pedido,telaAnterior:video.leitura[ideia.outraTela-1].texto}):ideia?'Escreva uma frase de abertura para um passeio, em linguagem natural para o visitante. Mostre por onde o percurso começa, usando o nome do local quando disponível. Foco exclusivo desta tela: '+termos.join(', ')+'. Referência: '+(referencia||'')+'. Informação disponível: '+fontesDaCena.join(' ')+'. Responda só com uma frase breve, com verbo, sem adjetivos promocionais nem rótulo.':'';
   let frase=localizada||(await chamar(d,'Marketing',funcoes.Marketing,'Você escreve legendas de vídeo para uma agência brasileira. Descreva o lugar e o que acontece sem inventar efeitos, materiais ou qualidades. Produza texto simples, sem comentários.',(novaIdeia||(soRepeticao?revisaoMinima:prompt+orientacao))+(erros.length?'\nAo reescrever: '+erros.join(' '):''))).trim().replace(/^[“"]|[”"]$/g,'');
   if(ideia){
    const temporal=frase.match(/^Ao ([\p{L}-]+)ar,\s+(.+)$/iu);
    if(temporal&&temporal[2].toLowerCase().split(/[^\p{L}]+/u).includes(temporal[1].toLowerCase()+'ada')){
     frase=temporal[2][0].toLocaleUpperCase('pt-BR')+temporal[2].slice(1);
    }
   }
   const palavras=frase.toLowerCase().match(/[\p{L}\d-]+/gu)||[];
   erros=[];
   if(ideia&&termos.some(s=>s.endsWith('ada')&&palavras.includes(s.slice(0,-3)+'ar')&&palavras.includes(s)))erros.push('A ação aparece duas vezes, como verbo e como nome. Use apenas o nome pedido e faça a frase avançar.');
   if(ideia&&conceitosEm(frase,ideia.reservar).length)erros.push('Escolha outra observação do briefing. Evite também sinônimos dos conceitos reservados para a outra tela.');
   if(faltas.length&&repeticoes([...linhas,frase]).some(f=>f.tela===i+1))erros.push('Retire a chamada repetida. Use uma frase declarativa sobre o que aparece na cena.');
   if(palavras.length>14||palavras.length<3||frase.split(/(?<=[.!?])\s+|\n+/).length>1)erros.push('Entregue uma única frase breve.');
   const ausentes=termos.filter(t=>!palavras.includes(t.toLowerCase()));
   if(soRepeticao&&termos.length===2&&palavras.some((p,j)=>p===termos[0].toLowerCase()&&palavras[j+1]===termos[1].toLowerCase()))erros.push('Os dois substantivos ficaram justapostos. Expresse em português corrente a relação entre o tema e o lugar.');
   if(ausentes.length)erros.push('Use estes termos na frase: '+ausentes.join(', ')+'.');
   const semFonte=palavras.filter(p=>/^(natural|intens[ao]|luxuos[oa]s?|deslumbrante|perfeit[oa]|brilhantes?|sofisticad[oa]|modern[oa])$/.test(p)&&!material.toLowerCase().includes(p));
   if(semFonte.length)erros.push('Retire os qualificativos sem fonte: '+semFonte.join(', ')+'.');
   if(linhas.some(l=>l.toLowerCase().startsWith(palavras.slice(0,2).join(' ')+' ')))erros.push('Mude a abertura para dar continuidade.');
   if(/\bluz(?:es)?\s+ilumina\w*\b/i.test(frase))erros.push('Evite usar sujeito e verbo com o mesmo sentido. Relacione o tema a um elemento da cena.');
   if(linhas.some(l=>palavras.some((_,j)=>j+3<=palavras.length&&l.toLowerCase().includes(palavras.slice(j,j+3).join(' ')))))erros.push('A tela anterior já comunica essa ideia. Avance para outro elemento do briefing; evite repetir três palavras seguidas.');
   if(!erros.length){escolhida=frase;break}
  }
  if(!escolhida)throw Error('A redação precisa de direção: '+erros.join(' '));
  linhas.push(escolhida);
 }
 return linhas;
}
