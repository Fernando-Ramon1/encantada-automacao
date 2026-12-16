function tarefasCitadas(pedido){
 const ids=new Set();
 for(const m of String(pedido||'').matchAll(/(?<![\p{L}\p{N}_#])(?:T|#)?(\d+)(?:#\d+)?(?![\p{L}\p{N}_#])/giu))ids.add(m[1]);
 return ids;
}
module.exports={tarefasCitadas};
