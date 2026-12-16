const {object}=require('../consulta-editorial.cjs');
const {fontesParaComparacao}=require('./afirmacoes.cjs');
const trilha=require('./trilha-pedido.cjs');

function historicoEmTabela(historico){
 if(!Array.isArray(historico)||historico.length<2)return historico;
 const campos=r=>Object.keys(r).filter(k=>r[k]!==undefined);
 const colunas=campos(historico[0]);
 if(!colunas.length||!historico.every(r=>campos(r).length===colunas.length&&colunas.every(k=>Object.hasOwn(r,k)&&r[k]!==undefined)))return historico;
 const tabela={colunas,linhas:historico.map(r=>colunas.map(k=>r[k]))};
 return JSON.stringify(tabela).length<JSON.stringify(historico).length*0.9?tabela:historico;
}

function compararMes(instrucoes,dados,schema,documentos,consultar){
 const extenso=JSON.stringify(dados).length>36000;
 if(Array.isArray(dados.historico))dados={...dados,historico:historicoEmTabela(dados.historico)};
 const chamar=(orientacao,entrada,formato)=>consultar(orientacao+' Dados: '+JSON.stringify(entrada),formato);
 if(!extenso){
  const escopo={'Pautas em revisão':dados.avaliar.join(', '),'Documentos recebidos':documentos.length,'Registros históricos recebidos':dados.mesesAnteriores.length};
  trilha.registrar('Auditoria editorial automática','Comparando as pautas entre si e com as referências disponíveis',escopo);
  const resposta=chamar(instrucoes,dados,schema);
  trilha.registrar('Auditoria editorial automática','Terminou a leitura comparativa do calendário',{
   ...escopo,'Grupos propostos para conferência':resposta.grupos.length,
   'Comparações propostas para conferência':Object.values(resposta.comparacoes).reduce((n,itens)=>n+itens.length,0)
  });
  return resposta;
 }

 const {chamadasParaConferir,mesesAnteriores,historico,briefing,regras,avaliar,plano}=dados;
 const mes={historico,briefing,regras,avaliar,plano};
 const {grupos,comparacoes,limites}=schema.properties;
 const doMes=mes.plano.pecas.map(p=>'P'+p.numero);
 function formatoDasComparacoes(numeros,ids){
  return object(Object.fromEntries(numeros.map(n=>{
   const chave='pauta'+n,lista=comparacoes.properties[chave],campos=lista.items.properties;
   const permitidos=ids.filter(id=>id!=='P'+n);
   return [chave,{...lista,maxItems:permitidos.length?lista.maxItems:0,items:object({...campos,fonte:permitidos.length?{type:'string',enum:permitidos}:{type:'string'}})}];
  })));
 }
 trilha.registrar('Auditoria editorial automática','Comparando a repetição dentro do mês',{'Pautas no calendário':doMes.length,'Pautas em revisão':avaliar.join(', ')});
 const resultado=chamar(instrucoes+' Nesta etapa examine as relações entre as pautas do próprio mês. As fontes externas serão confrontadas nas próximas etapas.',
  mes,object({grupos,comparacoes:formatoDasComparacoes(mes.avaliar,doMes),limites}));
 const ressalvas=new Set([resultado.limites].filter(Boolean));
 // Cada documento fica inteiro no seu lote. Compactar só depois da divisão
 // mantém as remissões a passagens compartilhadas dentro da própria chamada.
 const lotes=[];
 for(const item of [...documentos,...mesesAnteriores]){
  const tamanho=JSON.stringify(item).length;
  let lote=lotes.at(-1);
  if(!lote||lote.tamanho+tamanho>12000){lote={itens:[],tamanho:0};lotes.push(lote)}
  lote.itens.push(item);lote.tamanho+=tamanho;
 }
 const historicos=new Set(mesesAnteriores.map(m=>m.id));
 for(const lote of lotes){
  const ids=lote.itens.map(i=>i.id);
  const externas=fontesParaComparacao(lote.itens.filter(i=>!historicos.has(i.id)));
  const anteriores=lote.itens.filter(i=>historicos.has(i.id));
  const pares=chamadasParaConferir?.pares.filter(p=>ids.includes(p.fonte));
  for(let i=0;i<mes.avaliar.length;i+=4){
   const numeros=mes.avaliar.slice(i,i+4);
   const plano={...mes.plano,pecas:mes.plano.pecas.filter(p=>numeros.includes(p.numero))};
   const entrada={...mes,plano,avaliar:numeros,...externas,mesesAnteriores:anteriores};
   if(pares?.length)entrada.chamadasParaConferir={...chamadasParaConferir,pares:pares.filter(p=>numeros.includes(p.numero))};
   const escopo={'Pautas':numeros.join(', '),'Fontes':ids.join(', ')};
   trilha.registrar('Auditoria editorial automática','Comparando as pautas com as fontes e o histórico',escopo);
   const parte=chamar(instrucoes+' Nesta etapa compare as pautas indicadas exclusivamente com as fontes externas fornecidas. Os grupos internos já foram avaliados com o mês inteiro. Se houver passagensCompartilhadas, cada número em linhas ou partes corresponde ao trecho literal de mesmo índice.',
    entrada,object({comparacoes:formatoDasComparacoes(numeros,ids),limites}));
   for(const n of numeros)resultado.comparacoes['pauta'+n].push(...parte.comparacoes['pauta'+n]);
   trilha.registrar('Auditoria editorial automática','Concluiu esta parte da comparação com o histórico',escopo);
   if(parte.limites)ressalvas.add(parte.limites);
  }
 }
 resultado.limites=[...ressalvas].join('\n');
 return resultado;
}
module.exports={compararMes,historicoEmTabela};
