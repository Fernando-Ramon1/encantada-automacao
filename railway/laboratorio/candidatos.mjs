const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const termos=s=>new Set((normal(s).match(/[a-z]{3,}/g)||[]).filter(x=>!['como','com','para','que','sobre','uma','desta','confira','conferencia','oriente','pedido','tarefa','cada','quando','esta','deste','sao','qual','sem','pelo','pela'].includes(x)));
const grupos=[
 ['narrativa','sequencia','historia','progressao'],['dono','responsavel','assumir','assumiu','atribuicao'],['prazo','data','datas'],['gancho','retencao'],['redacao','copy','texto'],['duplicata','duplicatas','retrabalho','reenvio'],['alcance','interacoes','resultado','desempenho'],['alinhamento','aderencia','alinhado'],['planejado','planejamento'],['legenda','legendas'],['correcao','ajuste','refacao']
];
function expandir(xs){const out=new Set(xs);for(const g of grupos)if(g.some(x=>xs.has(x)))g.forEach(x=>out.add(x));return out}
export function candidatos(celulas,refs,pedido,briefing){
 const literal=termos(pedido),pedidoAmpliado=expandir(literal),historico=termos(briefing);
 const tabela=refs.map(celula=>{const n=celula.slice(1);return {celula,titulo:termos(celulas[celula]),regra:termos(celulas['C'+n]),texto:celulas['C'+n]}});
 function peso(t){return Math.log(1+(tabela.length+1)/(1+tabela.filter(x=>x.titulo.has(t)||x.regra.has(t)).length))}
 function pontos(xs,ys){return [...xs].filter(t=>ys.has(t)).reduce((a,t)=>a+peso(t),0)}
 const relato=normal(briefing+'\n'+pedido).split(/[.!?\n]+/).some(frase=>
  /\bcliente (?:apontou|pediu|criticou|disse|comentou|solicitou)\b/.test(frase)
  && /gancho|abertura|ordem|sequencia|cta|chamada para acao/.test(frase)
  && !/\b(?:se|talvez|supor|simular|inventar|duvida)\b/.test(frase));
 const ranking=tabela.filter(r=>! /s[oó] quando o cliente apontou/i.test(r.texto)||relato)
 .map(r=>({celula:r.celula,pontos:3*pontos(r.titulo,literal)+1.7*pontos(r.titulo,pedidoAmpliado)+pontos(r.regra,literal)+0.3*pontos(r.regra,historico)})).sort((a,b)=>b.pontos-a.pontos);
 return {ordem:ranking.map(x=>x.celula),vinculoForte:ranking[0].pontos>=4&&ranking[0].pontos-ranking[1].pontos>=2.8?ranking[0].celula:null};
}
