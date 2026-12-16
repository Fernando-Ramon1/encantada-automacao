const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
import cortes from './carteira-teste/work/multicliente/cortes-do-video.cjs';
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
export function criteriosParaPedido(politica,area,pedido,briefing){
 const cells=politica[area];
 const refs=Object.keys(cells).filter(k=>/^B\d+$/.test(k)&&cells['C'+k.slice(1)]&&cells['D'+k.slice(1)]&&cells[k]!=='Critério');
 const instrucao=pedido.split(/\n(?:trecho transcrito|transcri[çc][ãa]o)\s*:/iu)[0];
 const contexto=normal([instrucao,briefing].join('\n')).replace(/\bsem (?:anuncios?|impulsionamento|midia paga|trafego pago)\b/gu,'');
 const story=area==='Marketing'&&/\bstor(?:y|ies)\b/u.test(normal(instrucao));
 const pedeAnuncio=/\b(?:anuncios?|ads|advertising|publicidade|remarketing|prospectar|patrocinad[oa]s?|impulsion\w*|midia paga|trafego pago)\b/u.test(contexto);
 const aplicaveisAoPedido=story&&!pedeAnuncio?refs.filter(k=>cells[k]!=='Copy de anúncio'):refs;
 const {ordem,vinculoForte}=candidatos(cells,aplicaveisAoPedido,instrucao,briefing);
 const criterios=ordem.map(k=>({celula:k,criterio:cells[k],conferir:cells['C'+k.slice(1)],fontePrevista:cells['D'+k.slice(1)]}));
 if(area!=='Marketing'||!cortes.pedidoDeCortes(instrucao))return {criterios,vinculoForte};
 const pedidoDeDados=normal(instrucao).replace(/\b(?:sem|dispense|ignore|nao (?:use|precis[oa] (?:de |do )?|considere|avalie))\s*(?:(?:o|a|as|os) )?(?:reportei|engajamento|salvamentos?|alcance|retencao|desempenho|leads?)\b/gu,'');
 const analisaResultado=/\b(?:reportei|engajamento|salvamentos?|alcance|retencao|desempenho|leads?)\b/u.test(pedidoDeDados);
 const aplicaveis=criterios.filter(c=>analisaResultado||!c.criterio.includes('Resultado do conteúdo'));
 const material={celula:'Geral B14',criterio:politica.Geral.B14,conferir:'Conferir na mídia ou na transcrição as falas e os tempos de cada corte pedido.',fontePrevista:'Gravação ou transcrição com minutagem vinculada ao vídeo do pedido'};
 return {criterios:[material,...aplicaveis],vinculoForte:analisaResultado&&aplicaveis.some(c=>c.celula===vinculoForte)?vinculoForte:material.celula};
}

export function entradaDeDelegacao(politica,area,pedido,trechos,escolha){
 const regras=politica[area];
 const ordem=escolha.criterios.map(c=>{
  const linha=/^B(\d+)$/u.exec(c.celula)?.[1];
  if(linha&&regras[c.celula]===c.criterio&&regras['C'+linha]===c.conferir)return c.celula;
  return [c.celula,c.criterio,c.conferir];
 });
 return JSON.stringify({acaoPedida:pedido,trechosDeFonte:trechos,melhorCorrespondenciaTextual:escolha.vinculoForte,criteriosEmOrdemDeCorrespondencia:ordem});
}
