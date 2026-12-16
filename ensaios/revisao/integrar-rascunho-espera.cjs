const fs=require('node:fs'),path=require('node:path');
function aplicar(app){
 const raiz=path.join(app,'carteira-teste');
 const mudar=(arquivo,antes,depois)=>{const f=path.join(app,arquivo),s=fs.readFileSync(f,'utf8');if(s.split(antes).length!==2)throw Error('Ponto ambíguo: '+arquivo+' '+antes);fs.writeFileSync(f,s.replace(antes,depois))};
 fs.copyFileSync(path.join(__dirname,'rascunho-em-espera.cjs'),path.join(raiz,'rascunho-em-espera.cjs'));
 for(const nome of ['parecerVazio','completude'])mudar('carteira-teste/work/multicliente/formatos.cjs',`if(${nome}.decisao==='perguntar'){checked=null;`,`if(${nome}.decisao==='perguntar'){j.rascunhoEmEspera=require('../../rascunho-em-espera.cjs').preservar(j,entries,${nome});checked=null;`);
 mudar('carteira-teste/pedido-trabalho.cjs','consultaDaPergunta:j.consultaDaPergunta','consultaDaPergunta:j.consultaDaPergunta,rascunhoEmEspera:j.rascunhoEmEspera');
 mudar('carteira-teste/midia-do-pedido.cjs','  if(complemento)complementos.unshift(item.pedido);',"  if(complemento)complementos.unshift(item.pedido);\n  if(resultado.rascunhoEmEspera)partes.unshift(require('./rascunho-em-espera.cjs').contexto(resultado.rascunhoEmEspera,atual.cliente));");
 const componente=fs.readFileSync(path.join(__dirname,'mostrar-rascunho-espera.cjs'),'utf8');
 mudar('apresentacao/trabalho.html','async function acompanharPedido(id)',componente+'\nasync function acompanharPedido(id)');
 mudar('apresentacao/trabalho.html','mostrarFontesDaPergunta(div,saida.consultaDaPergunta);','mostrarRascunhoEmEspera(div,saida.rascunhoEmEspera);mostrarFontesDaPergunta(div,saida.consultaDaPergunta);');
}
module.exports={aplicar};
