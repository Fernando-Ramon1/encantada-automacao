const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function preservar(j,campos,parecer){
 const preenchidos=Object.fromEntries(Object.entries(campos).filter(([,v])=>typeof v==='string'&&v.trim()));
 if(!Object.keys(preenchidos).length)return null;
 const conteudo={cliente:j.client,pedido:j.id,autor:'IA',estado:'Rascunho incompleto; aguardando informação',campos:preenchidos,parecer:structuredClone(parecer)};
 if(!conteudo.cliente||!conteudo.pedido)throw Error('Rascunho sem vínculo de cliente e pedido');
 return {...conteudo,versao:'rascunho:'+hash(conteudo)};
}
function conferir(r,cliente){
 const {versao,...conteudo}=r;
 if(cliente!==r.cliente||versao!=='rascunho:'+hash(conteudo))throw Error('Rascunho de outro cliente ou alterado');
 return r;
}
function contexto(r,cliente){
 conferir(r,cliente);
 return 'Rascunho anterior da IA, incompleto e não aprovado. Use a resposta da equipe para completar e revisar; não trate afirmações deste rascunho como evidência. Versão: '+r.versao+'\n'+JSON.stringify(r.campos)+'\nParecer anterior: '+JSON.stringify(r.parecer);
}
module.exports={preservar,conferir,contexto};
