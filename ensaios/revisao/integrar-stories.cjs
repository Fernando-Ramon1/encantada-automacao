const fs=require('node:fs'),path=require('node:path');
function aplicar(codigo){
 const mudancas=[['carteira-teste/work/multicliente/avulsa.cjs',[["const wantsStories=/\\bstor(?:y|ies)\\b/i.test(formatoPedido);","const wantsStories=j.pieceKind==='stories'||/\\bstor(?:y|ies)\\b/i.test(formatoPedido);"],["if(!cut&&j.pieceKind==='copy'&&(carousel||wantsStories)){","if(!cut&&['copy','stories'].includes(j.pieceKind)&&(carousel||wantsStories)){" ]]],['carteira-teste/pedido-trabalho.cjs',[["if(meta.tipo==='copy'&&j.stories){","if(['copy','stories'].includes(meta.tipo)&&j.stories){"]]]];
 const preparados=mudancas.map(([arquivo,trocas])=>{let s=fs.readFileSync(path.join(codigo,arquivo),'utf8');for(const [antes,depois] of trocas){if(s.split(antes).length!==2)throw Error('Encaminhamento de Stories ambíguo: '+arquivo);s=s.replace(antes,depois)}return [arquivo,s]});
 for(const [arquivo,s] of preparados)fs.writeFileSync(path.join(codigo,arquivo),s);
 return preparados.map(([arquivo])=>arquivo);
}
module.exports={aplicar};
