const fs=require('fs'),path=require('path');
const {interpretarRefacao}=require('./work/multicliente/interpretar-refacao.cjs');
const dir='/data/ciclo-privado-v2/complementos';
fs.mkdirSync(dir,{recursive:true});
for(const [id,pedido,anexos] of [
 ['troca-sem-foto','Essa foto 4/4 está horrível. Vou enviar pelo WhatsApp uma foto melhor para Caju. Desejo aprovar novamente após os ajustes.',['7541619_STORY_Flow_01_04.png']],
 ['troca-com-foto','Essa foto 4/4 está horrível. Vou enviar pelo WhatsApp uma foto melhor para Caju. Desejo aprovar novamente após os ajustes.',['7541619_STORY_Flow_01_04.png','7696928_Tela Tensionada.jpg']],
 ['edicao-sem-troca','A foto ficou escura. Dá para clarear um pouco sem trocar a foto do carro?',['arte original.png']]]){
 const destino=path.join(dir,id+'-r2.json');if(fs.existsSync(destino))continue;
 const parecer=interpretarRefacao(pedido,anexos);
 fs.writeFileSync(destino+'.tmp',JSON.stringify({pedido,anexos,...parecer,em:new Date()}));fs.renameSync(destino+'.tmp',destino);
}
