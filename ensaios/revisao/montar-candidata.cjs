// Montagem explícita sobre a base integrada identificada pelo chamador.
// Não copia dados de pedidos nem implanta o resultado.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function montar(origem,destino,{catalogoClientes}={}){
 if(fs.existsSync(destino))throw Error('Use um destino novo para preservar a candidata anterior');
 const worker=fs.readFileSync(path.join(origem,'carteira-teste/pedido-trabalho.cjs'),'utf8');
 if(!worker.includes('revisarNoWorker')||!worker.includes('encaminhamento-maestro.cjs'))throw Error('Base sem revisão estruturada e encaminhamento geral identificados');
 fs.cpSync(origem,destino,{recursive:true});
 const catalogo=path.join(destino,'carteira-teste/casos.json');
 if(!fs.existsSync(catalogo)){if(!catalogoClientes)throw Error('Catálogo de clientes da interface ausente; informe a fonte real');fs.copyFileSync(catalogoClientes,catalogo)}
 const clientes=JSON.parse(fs.readFileSync(catalogo)),permitidos=require(path.resolve(destino,'carteira-teste/work/multicliente/clientes.cjs')).map(c=>c.id).sort();
 if(JSON.stringify(clientes.map(c=>c.id).sort())!==JSON.stringify(permitidos))throw Error('Catálogo da interface diverge dos clientes com base verificada');
 fs.copyFileSync(path.join(__dirname,'parecer-fundamentado.cjs'),path.join(destino,'carteira-teste/parecer-fundamentado.cjs'));
 const etapas=[];const integrar=require('./integrar-parecer-fundamentado.cjs');
 require('./integrar-medicao.cjs').aplicar(destino);etapas.push('Medição relativa à instalação, independente do diretório de trabalho');
 require('./integrar-motor-opcional.cjs').aplicar(destino);etapas.push('Biblioteca do modelo local carregada somente na modalidade local');
 require('./integrar-caminhos.cjs').aplicar(destino);etapas.push('Executável e modelo configuráveis por caminhos absolutos verificados');
 integrar.aplicarPergunta(destino);etapas.push('Espera por informação, vínculo da versão e recortes principais da gerência');
 integrar.aplicarVazio(destino);etapas.push('Triagem antecipada de completude e recibo das fontes consultadas');
 require('./integrar-stories.cjs').aplicar(destino);etapas.push('Stories encaminhados à produção estruturada e à montagem da entrega');
 require('./contexto-da-gerencia.cjs').aplicar(destino);etapas.push('Fontes e contexto disponíveis sem corte adicional de 550 caracteres ou quatro referências');
 require('./integrar-rascunho-espera.cjs').aplicar(destino);etapas.push('Rascunho incompleto preservado e retomado com a resposta, sem aprovação');
 const verificacoes=[['carteira-teste/work/multicliente/avulsa.cjs',"['copy','stories'].includes(j.pieceKind)"],['carteira-teste/pedido-trabalho.cjs',"['copy','stories'].includes(meta.tipo)"],['carteira-teste/work/multicliente/formatos.cjs','propostaSemTextoGerencial||issues.length'],['carteira-teste/pedido-trabalho.cjs','consultaDaPergunta:j.consultaDaPergunta'],['pedidos-trabalho.mjs','perguntaGerencial.baseDaResposta'],['apresentacao/trabalho.html','mostrarFontesDaPergunta(div,saida.consultaDaPergunta)']];
 for(const [arquivo,trecho] of verificacoes)if(!fs.readFileSync(path.join(destino,arquivo),'utf8').includes(trecho))throw Error('Capacidade ausente: '+arquivo+' · '+trecho);
 for(const arquivo of [...new Set(verificacoes.map(([f])=>f))].filter(f=>!f.endsWith('.html'))){const r=cp.spawnSync(process.execPath,['--check',path.join(destino,arquivo)],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('Sintaxe inválida em '+arquivo+': '+r.stderr)}
 const politica='regras.json';if(sha(fs.readFileSync(path.join(origem,politica)))!==sha(fs.readFileSync(path.join(destino,politica))))throw Error('Política fixa mudou');
 return {origem:path.resolve(origem),destino:path.resolve(destino),em:new Date().toISOString(),etapas,verificacoes,catalogoClientes:catalogoClientes?path.resolve(catalogoClientes):'Catálogo da própria base',shaCatalogo:sha(fs.readFileSync(catalogo)),clientes:permitidos,shaPolitica:sha(fs.readFileSync(path.join(destino,politica))),limite:'Montagem e sintaxe verificadas; qualidade e comportamento exigem execução real. Não é uma migração de produção nem pacote de instalação independente.'};
}
module.exports={montar};
