const fs=require('node:fs'),path=require('node:path');
const sha256=valor=>require('node:crypto').createHash('sha256').update(valor).digest('hex');
function identificarRevisaoLegenda(v){
 const arquivos=['parecer-da-versao.cjs','revisao-legenda.cjs','comparacao-do-formulario.cjs'];
 return {versao:v.id,deploy:process.env.RAILWAY_DEPLOYMENT_ID||null,
  textoSha256:sha256([v.abertura,v.corpo,v.final].filter(Boolean).join('\n\n')),
  arquivos:Object.fromEntries(arquivos.map(nome=>[nome,sha256(fs.readFileSync(path.join(__dirname,nome)))]))};
}
function registrar(dir,meta,deploy){
 const p=path.join(dir,'execucoes-do-pedido.jsonl');
 const entradas=fs.existsSync(p)?fs.readFileSync(p,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
 const versao=deploy||null;
 if(!entradas.length||entradas.at(-1).versao!==versao){
  const evento={versao,em:new Date().toISOString()};fs.appendFileSync(p,JSON.stringify(evento)+'\n');entradas.push(evento);
 }
 const versoes=[...new Set(entradas.map(x=>x.versao))];
 return {versaoCadastro:meta.versaoCadastro||null,versoesExecucao:versoes,versaoFluxo:versoes.length===1&&meta.versaoCadastro===versao?versao:null};
}
module.exports={registrar,identificarRevisaoLegenda};
