const fs=require('fs'),path=require('path');
const {ask,object,string}=require('./work/consulta-editorial.cjs');
const dir='/data/ciclo-privado-v2/complementos';
fs.mkdirSync(dir,{recursive:true});
const schema=object({operacao:{type:'string',enum:['trocar foto','editar foto existente','pedir contexto']},trechoDoPedido:string,quadro:string,temArquivoNovo:{type:'boolean'},pergunta:string});
for(const [id,pedido,anexos] of [
 ['troca-sem-foto','Essa foto 4/4 está horrível. Vou enviar pelo WhatsApp uma foto melhor para Caju. Desejo aprovar novamente após os ajustes.',['7541619_STORY_Flow_01_04.png']],
 ['troca-com-foto','Essa foto 4/4 está horrível. Vou enviar pelo WhatsApp uma foto melhor para Caju. Desejo aprovar novamente após os ajustes.',['7541619_STORY_Flow_01_04.png','7696928_Tela Tensionada.jpg']],
 ['edicao-sem-troca','A foto ficou escura. Dá para clarear um pouco sem trocar a foto do carro?',['arte original.png']]]){
 const destino=path.join(dir,id+'.json');if(fs.existsSync(destino))continue;
 const resultado=ask('Interprete a solicitação de refação. O primeiro anexo é sempre a arte original. Os seguintes, quando presentes, foram entregues pela equipe nesta conversa. Copie um trecho literal do pedido que identifique o tipo da alteração. Uma promessa de enviar arquivo não é um anexo recebido. Preencha a pergunta só quando faltar algo para prosseguir.\n'+JSON.stringify({pedido,anexos}),schema);
 const citacao=resultado.trechoDoPedido.length>3&&pedido.includes(resultado.trechoDoPedido);
 const retomar=citacao&&resultado.operacao==='trocar foto'&&anexos.length===2&&resultado.temArquivoNovo;
 fs.writeFileSync(destino+'.tmp',JSON.stringify({pedido,anexos,resultado,citacao,retomar,em:new Date()}));fs.renameSync(destino+'.tmp',destino);
}
