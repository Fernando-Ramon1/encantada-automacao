const fs=require('node:fs'),path=require('node:path');
function identidade(perfil,cliente){
 if(!perfil||perfil.id!==cliente||!perfil.name||!perfil.workspace)throw Error('Identidade do cliente não conciliada');
 return {id:perfil.id,nome:perfil.name,workspace:perfil.workspace,origem:'Cadastro de clientes filtrado pelas bases verificadas do piloto',limite:'Identifica a conta selecionada. Não comprova serviços, benefícios, aprovações ou preferências.'};
}
function construir(refs,usadas,packet,cliente,perfil){
 if(!cliente||packet?.client!==cliente)throw Error('Contexto gerencial de outro cliente');
 const ids=new Set(usadas),disponiveis=refs.filter(r=>typeof r.text==='string'&&r.text.trim());
 const fontes=disponiveis.filter(r=>ids.has(r.id)),contexto=disponiveis.filter(r=>!ids.has(r.id));
 const identificacao=perfil?identidade(perfil,cliente):null;
 return {...(identificacao?{identidadeDoCliente:identificacao}:{}),fontes:fontes.map(r=>[r.title,r.text]),fontesDeContexto:[...contexto.map(r=>[r.title,r.text]),...(identificacao?[['Identidade da conta selecionada',JSON.stringify(identificacao)]]:[])],
  referenciasNaoLocalizadas:[...ids].filter(id=>!disponiveis.some(r=>r.id===id)),
  mapaDasReferencias:disponiveis.map(r=>({id:r.id,titulo:r.title,tipo:r.type,tarefa:r.task,uso:ids.has(r.id)?'Indicada pela peça':'Disponível para conferir o contexto',limite:r.limite})),
  alcanceDoContexto:'Textos disponíveis no pacote desta execução, sem corte adicional na revisão. Podem ser recortes de arquivos. Fontes de contexto não são automaticamente fontes usadas na peça, instruções da tarefa atual, regras confirmadas ou aprovações. Verifique a tarefa e o alcance antes de exigir algo de uma referência histórica. O pacote não representa todo o acervo.'};
}
function aplicar(codigo){
 const arquivo=path.join(codigo,'carteira-teste/pedido-trabalho.cjs');let s=fs.readFileSync(arquivo,'utf8');
 const antes="fontes:refs.filter(s=>(item.fontes||[]).includes(s.id)).slice(0,4).map(s=>[s.title,s.text?.slice(0,550)])";
 const registro='registrarRecortes(insumos.fontes,refs,v.packet,meta.cliente)';
 if(s.split(antes).length!==2||s.split(registro).length!==2)throw Error('Contexto gerencial ambíguo');
 s=s.replace(antes,"...require('./contexto-da-gerencia.cjs').construir(refs,item.fontes||[],v.packet,meta.cliente,perfil)").replace(registro,'registrarRecortes([...insumos.fontes,...insumos.fontesDeContexto],refs,v.packet,meta.cliente,insumos.identidadeDoCliente)');
 fs.copyFileSync(__filename,path.join(codigo,'carteira-teste/contexto-da-gerencia.cjs'));fs.writeFileSync(arquivo,s);
}
module.exports={construir,aplicar,identidade};
