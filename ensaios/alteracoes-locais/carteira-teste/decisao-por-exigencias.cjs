// Ensaio privado da Gerência. Cada cobrança precisa apontar para o pedido em análise.
function decidirPorExigencias(parecer, material) {
 const normalizar = texto => texto.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
 const contem = (texto, trecho) => trecho.trim().length > 0 && normalizar(texto).includes(normalizar(trecho));
 if (!parecer.exigencias?.length) return 'Reexaminar parecer';
 const origem = material.pedido;
 for (const item of parecer.exigencias) {
  if (!contem(origem,item.trechoDoPedido)) return 'Reexaminar parecer';
  if (item.estado==='atendida' && !contem(material.entrega,item.trechoDaEntrega)) return 'Reexaminar parecer';
  if (item.estado==='faltante' && !item.descricao.trim()) return 'Reexaminar parecer';
 }
 return parecer.exigencias.some(item=>item.estado==='faltante') ? 'Devolver para refação' : 'Encaminhar';
}
function encaminharParecer(parecer, pedido) {
 const normalizar = s => s.normalize('NFC').toLocaleLowerCase('pt-BR');
 if (parecer.faltas.some(f => !f.trechoDoPedido.trim() || !normalizar(pedido).includes(normalizar(f.trechoDoPedido)))) return 'Reexaminar parecer';
 if (parecer.faltas.length) return 'Devolver para refação';
 return parecer.conclusao==='encaminhar' ? 'Encaminhar' : 'Reexaminar parecer';
}
function decidirPeloParecer(texto) {
 const blocos=texto.replace(/[*#]/gu,'').split(/\n+/u);
 const falta=blocos.find(bloco=>
  /\b(?:não (?:menciona|inclui|atende|apresenta|cobre)|falt(?:a|am))\b/iu.test(bloco)&&
  /\b(?:conforme (?:exigido|solicitado) no pedido|exigência do pedido|obrigatóri[oa]s?|exigid[oa]s? (?:no|pelo) (?:briefing|pedido))\b/iu.test(bloco)&&
  !/\b(?:opcional|facultativ[oa]|não (?:é|são|foi|foram) exigid[oa]s?)\b/iu.test(bloco));
 if(falta)return {decisao:'Devolver para refação',fundamento:falta.trim()};
 const conclusao=blocos.findLast(b=>/^\s*(?:decisão|conclusão)\s*:/iu.test(b));
 if(conclusao&&/:\s*devolver\b/iu.test(conclusao))return {decisao:'Devolver para refação',fundamento:conclusao};
 if(conclusao&&/:\s*encaminhar(?:[.!]|\s*$)/iu.test(conclusao)&&!blocos.some(b=>/^\s*(?:problema\s+\d|ajuste\s*:)/iu.test(b)))return {decisao:'Encaminhar',fundamento:conclusao};
 return {decisao:'Reexaminar parecer',fundamento:conclusao||'Decisão inconclusiva'};
}
module.exports={decidirPorExigencias,encaminharParecer,decidirPeloParecer};
