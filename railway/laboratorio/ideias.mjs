import {chamar,obj,string} from './motor.mjs';

const termos=s=>s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'').match(/[a-z0-9-]+/g)||[];
const equivalencias=[['luz','luzes','iluminacao','iluminado','iluminada','iluminam','ilumina','iluminadas','luminoso','luminosos','luminaria','luminarias','claridade'],['carros','veiculos','automoveis']];
const conceito=p=>equivalencias.find(grupo=>grupo.includes(p))?.[0]||p;
export function focoFinal(pedido){
 const m=pedido.match(/\b(?:termine|encerre|finalize)\s+(?:mencionando|citando)\s+(?:[oa]s?\s+)?([\p{L}-]+)\s+(?:no|na|nos|nas)\s+([\p{L}-]+)/iu);
 return m?termos(m.slice(1).join(' ')).map(conceito):[];
}
export function conceitosEm(frase,foco){
 const tokens=termos(frase).map(conceito);
 return foco.filter(p=>tokens.includes(p));
}
export async function revisarIdeias(d,pedido,linhas){
 const faltas=[],pares=[],foco=focoFinal(pedido);
 for(let i=0;i<linhas.length;i++)for(let j=i+1;j<linhas.length;j++){
  const primeira=linhas[i],segunda=linhas[j],fecho=j===linhas.length-1&&foco.length>0;
  const focoRepetido=fecho&&[primeira,segunda].every(l=>conceitosEm(l,foco).length===foco.length);
  const parecer=await chamar(d,'Marketing','Revisão da progressão','Compare o significado de duas legendas. Repetição de ideia inclui paráfrases e uma abertura genérica que antecipa o mesmo tema e lugar do fechamento. Cada tela deve acrescentar uma ação, observação ou detalhe concreto. Só compartilhar nome, cenário ou vocabulário não basta. Se ambas acrescentam informações específicas diferentes, escolha avanço. Cite literalmente de cada legenda o trecho que sustenta o diagnóstico. Em caso de dúvida indique dúvida.',JSON.stringify({pedido,primeira,segunda}),obj({decisao:{type:'string',enum:['avanço','mesma ideia','dúvida']},trecho1:string,trecho2:string,motivo:string}));
  const citado=parecer.trecho1.trim().length>=4&&primeira.includes(parecer.trecho1)&&parecer.trecho2.trim().length>=4&&segunda.includes(parecer.trecho2);
  // A generic invitation to see the closing theme in the same place uses up
  // the opening without describing its own scene.
  const conviteGenerico=focoRepetido&&/\b(?:veja|observe|confira|descubra|conheça)\b/iu.test(primeira)&&/\b(?:cada (?:passo|momento|detalhe)|todo o percurso|ao longo do percurso)\b/iu.test(primeira);
  let equivalencia;
  if(!focoRepetido){
   equivalencia=await chamar(d,'Marketing','Conferência da equivalência','Compare a contribuição editorial. Reduza cada frase à observação que o visitante leva consigo, em palavras simples. Considere inferências comuns sobre posição, visão e deslocamento. Se a segunda apenas torna explícito algo já implícito na primeira ou troca substantivos, escolha paráfrase. Para fatos distintos, identifique qual descoberta adicional só pode ser conhecida lendo a segunda. Uma mudança de palavras ou de perspectiva gramatical não é descoberta.',JSON.stringify({texto1:primeira,texto2:segunda}),obj({resultado:{type:'string',enum:['fatos distintos','paráfrase','incerto']},descoberta1:string,descoberta2:string,justificativa:string}));
  }
  const duplicada=focoRepetido||Boolean(equivalencia&&equivalencia.resultado!=='fatos distintos');
  pares.push({telas:[i+1,j+1],primeira,segunda,focoRepetido,conviteGenerico,parecer,equivalencia,citado,duplicada});
  if(duplicada){
   const alvo=fecho?i:j;
   faltas.push({tipo:'ideia repetida',tela:alvo+1,outraTela:(fecho?j:i)+1,requisito:'Cada tela deve acrescentar uma informação',situacao:'pendente',trecho:linhas[alvo],reservar:fecho?foco:[],motivo:focoRepetido?'A abertura antecipa o tema e o lugar do encerramento sem desenvolver a cena de entrada.':equivalencia?.justificativa||parecer.motivo});
  }
 }
 return {pares,faltas};
}
