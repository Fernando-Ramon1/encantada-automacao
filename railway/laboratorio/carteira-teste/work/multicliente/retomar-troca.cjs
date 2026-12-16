const {createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
function iniciarTroca(parecer,original){
 const r=parecer.resultado;
 if(!parecer.citacao||r.operacao!=='trocar foto'||r.proximoPasso!=='pedir novo arquivo'||!r.pergunta.trim())return {estado:'precisa de direção'};
 return {estado:'aguardando foto',original:sha(original),pergunta:r.pergunta,operacao:r.operacao};
}
function receberFoto(estado,arquivos){
 if(estado.estado!=='aguardando foto'||arquivos.length!==1)return {estado:'precisa de direção',motivo:'A entrega não identifica uma substituição única.'};
 const b=arquivos[0];if(!Buffer.isBuffer(b)||b.length<12)return {estado:'precisa de direção',motivo:'Arquivo ilegível.'};
 const png=b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),jpeg=b[0]===255&&b[1]===216&&b[2]===255;
 if(!png&&!jpeg)return {estado:'precisa de direção',motivo:'Formato da imagem não reconhecido.'};
 const nova=sha(b);if(nova===estado.original)return {estado:'aguardando foto',motivo:'O arquivo recebido repete a arte de origem.'};
 return {...estado,estado:'preparar edição',nova,formato:png?'PNG':'JPEG'};
}
module.exports={iniciarTroca,receberFoto};
