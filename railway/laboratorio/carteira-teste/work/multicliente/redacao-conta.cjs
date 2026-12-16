const {ask}=require('../consulta-editorial.cjs');
function writeWithAccount(prompt,schema,options){
 if(process.env.CICLO_POR_ETAPAS!=='0' && schema?.properties?.pecas && (schema.properties.pecas.minItems??4)>=4)
  return require('./calendario-etapas.cjs').porEtapas(prompt,schema);
 return schema?.properties?.pecas?require("../consulta-editorial.cjs").escrever(prompt,schema,options):ask(prompt,schema,options);
}
module.exports={writeWithAccount};
