export function trechosDoPedido(briefing, pedido) {
 return briefing.split(/\n+/).concat(pedido).map(s=>s.trim()).filter(s=>{
  const descricao=s.replace(/https?:\/\/\S+/gi,'').trim();
  return descricao.length>=10;
 });
}
