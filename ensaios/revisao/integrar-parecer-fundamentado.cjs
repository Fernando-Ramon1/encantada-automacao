const fs=require('node:fs'),path=require('node:path');
function aplicar(codigo){
 const raiz=path.join(codigo,'carteira-teste'),arquivo=path.join(raiz,'pedido-trabalho.cjs');
 let s=fs.readFileSync(arquivo,'utf8');
 const chamada='const leitura=ask(p,s,{papel:gerente});',registro='pareceres.push({ajuste,motivo});';
 if(s.split(chamada).length!==2||s.split(registro).length!==2)throw Error('Integração gerencial ambígua');
 fs.copyFileSync(path.join(__dirname,'parecer-fundamentado.cjs'),path.join(raiz,'parecer-fundamentado.cjs'));
 s=s.replace(chamada,"const leitura=process.env.ENCANTADA_PARECER_FUNDAMENTADO==='1'?require('./parecer-fundamentado.cjs').revisarNoWorker(p,s,insumos,(prompt,schema)=>ask(prompt,schema,{papel:gerente}),r=>fs.appendFileSync(path.join(dir,'tentativas-parecer-fundamentado.jsonl'),JSON.stringify({em:new Date().toISOString(),versao:v.id,ficha:item.numero||null,...r})+'\\n')):ask(p,s,{papel:gerente});");
 s=s.replace(registro,'pareceres.push({ajuste,motivo,...(parecer.analise?{analise:parecer.analise,estadoFundamentado:parecer.estadoFundamentado}:{})});');
 fs.writeFileSync(arquivo,s);
}
function aplicarPergunta(codigo){
 const raiz=path.join(codigo,'carteira-teste'),arquivo=path.join(raiz,'pedido-trabalho.cjs'),rota=path.join(codigo,'pedidos-trabalho.mjs'),midia=path.join(raiz,'midia-do-pedido.cjs'),ui=path.join(codigo,'apresentacao/trabalho.html');
 let w=fs.readFileSync(arquivo,'utf8'),r=fs.readFileSync(rota,'utf8'),m=fs.readFileSync(midia,'utf8'),u=fs.readFileSync(ui,'utf8');
 const ponto=' let estruturado=meta.tipo==="roteiro"',reserva='  reserva??=anterior?.reserva||revisada?.reserva;',pergunta="if(resultado.tipoPendencia==='contexto'&&resultado.etapasConferidas?.faltantes?.length&&resultado.texto){",tela='mostrarDirecaoDeArte(div,saida.direcaoDeArte);';
 for(const [s,alvo] of [[w,ponto],[r,reserva],[m,pergunta],[u,tela]])if(s.split(alvo).length!==2)throw Error('Integração de pergunta ambígua: '+alvo);
 const inicioConsultas='const itens=mensal?v.plan.pecas:[v],pareceres=[];',registrarConsulta='  const revisarFicha=(p,s)=>{';
 if(w.split(inicioConsultas).length!==2||w.split(registrarConsulta).length!==2)throw Error('Registro de fontes da gerência ambíguo');
 w=w.replace(inicioConsultas,inicioConsultas+'const consultasGerenciais=[];').replace(registrarConsulta,"  consultasGerenciais.push(require('./fontes-da-pergunta.cjs').registrarRecortes(insumos.fontes,refs,v.packet,meta.cliente));\n"+registrarConsulta);
 w=w.replace(ponto,` const esperaGerencial=require('./pergunta-gerencial.cjs').aguardar({fim:new Date(),titulo:v.titulo||meta.nome,versao:v.id,texto,calendario,fontes:rotulos,detalhesDasFontes:documentosUtilizados(rotulos),consultaDaPergunta:require('./fontes-da-pergunta.cjs').reunir(consultasGerenciais,meta.cliente)},pareceres);
 if(esperaGerencial){escrever('parecer-gerencial.json',pareceres);escrever('resultado.json',esperaGerencial);trilha.registrar(gerente,'Aguardando informação; versão preservada',{'Perguntas':esperaGerencial.perguntaGerencial.perguntas.join('\\n')});return;}
`+ponto);
 r="import perguntaGerencial from './carteira-teste/pergunta-gerencial.cjs';\n"+r.replace(reserva,"  if(anterior?.resultado?.perguntaGerencial){try{revisada=perguntaGerencial.baseDaResposta(anterior,{...v,ator})}catch(e){return send(409,{erro:e.message})}}\n"+reserva);
 m=m.replace(pergunta,"if(resultado.tipoPendencia==='contexto'&&resultado.perguntaGerencial?.perguntas?.length){\n   partes.unshift('Pergunta da gerência: '+resultado.perguntaGerencial.perguntas.join('\\n')+'\\n'+resposta);\n  }else "+pergunta);
 u=u.replace(tela,"if(saida.perguntaGerencial?.perguntas?.length){const sec=document.createElement('section');sec.setAttribute('aria-label','Informação necessária');const h=document.createElement('h4');h.textContent='Para continuar esta versão';sec.append(h);for(const pergunta of saida.perguntaGerencial.perguntas)sec.append(par(pergunta));div.append(sec)}"+tela);
 fs.copyFileSync(path.join(__dirname,'pergunta-gerencial.cjs'),path.join(raiz,'pergunta-gerencial.cjs'));
 fs.copyFileSync(path.join(__dirname,'fontes-da-pergunta.cjs'),path.join(raiz,'fontes-da-pergunta.cjs'));
 for(const [f,s] of [[arquivo,w],[rota,r],[midia,m],[ui,u]])fs.writeFileSync(f,s);
}
function aplicarVazio(codigo){
 const raiz=path.join(codigo,'carteira-teste'),arquivo=path.join(raiz,'work/multicliente/formatos.cjs');let s=fs.readFileSync(arquivo,'utf8');
 const alvo="  if(!Object.entries(entries).some(([campo,t])=>campo!=='titulo'&&compact(t))){";
 // Normalização exclusiva da cópia, sem alterar o conteúdo das instruções.
 s=s.replace(/\r\n/g,'\n');if(s.split(alvo).length!==2)throw Error('Ponto de entrega vazia ambíguo');
 fs.copyFileSync(path.join(__dirname,'conferir-entrega-vazia.cjs'),path.join(raiz,'conferir-entrega-vazia.cjs'));
 fs.copyFileSync(path.join(__dirname,'fontes-da-pergunta.cjs'),path.join(raiz,'fontes-da-pergunta.cjs'));
 s=s.replace(alvo,`  const propostaSemTextoGerencial=!Object.entries(entries).some(([campo,t])=>campo!=='titulo'&&compact(t));
   if(process.env.ENCANTADA_PARECER_FUNDAMENTADO==='1'&&(propostaSemTextoGerencial||issues.length)){
    const dados={briefing:j.request,criterio:'',verificar:'',campos:entries,fontes:refsEscrita.map(s=>[s.title,s.text]),entregaVazia:propostaSemTextoGerencial,apontamentosEstruturais:issues,pendenciasDoRedator:draft.pendencias};
    const parecerVazio=require('../../conferir-entrega-vazia.cjs').executar(dados,(p,s)=>redacao.writeWithAccount(p,s,{papel:'Gerência de Marketing'}));
    trilha.registrar('Gerência de Marketing','Conferiu a completude da entrega',{parecer:parecerVazio});
    if(parecerVazio.decisao==='perguntar'){checked=null;pergunta=parecerVazio.parecer.perguntasEssenciais.join('\\n');j.consultaDaPergunta=require('../../fontes-da-pergunta.cjs').registrar(refsEscrita,packet,p.id);break;}
    if(parecerVazio.decisao==='conferir parecer')throw Error('A gerência não fundamentou como continuar a entrega vazia.');
    if(parecerVazio.decisao==='pedir ajuste')issues.push(parecerVazio.resumo);
   }
`+alvo);
 const antesDeRefazer='  if(!issues.length)break;';
 if(s.split(antesDeRefazer).length!==2)throw Error('Saída da auditoria ambígua');
 s=s.replace(antesDeRefazer,`  if(process.env.ENCANTADA_PARECER_FUNDAMENTADO==='1'&&issues.length){
   const dados={briefing:j.request,criterio:'',verificar:'',campos:entries,fontes:refsEscrita.map(s=>[s.title,s.text]),entregaVazia:false,apontamentosEstruturais:issues,pendenciasDoRedator:draft.pendencias,pendenciasDaConferencia};
   const completude=require('../../conferir-entrega-vazia.cjs').executar(dados,(p,s)=>redacao.writeWithAccount(p,s,{papel:'Gerência de Marketing'}));
   trilha.registrar('Gerência de Marketing','Conferiu as condições para refazer',{parecer:completude});
   if(completude.decisao==='perguntar'){checked=null;pergunta=completude.parecer.perguntasEssenciais.join('\\n');j.consultaDaPergunta=require('../../fontes-da-pergunta.cjs').registrar(refsEscrita,packet,p.id);break;}
   if(completude.decisao==='conferir parecer')throw Error('A gerência não fundamentou as condições para refazer.');
   if(completude.decisao==='pedir ajuste')issues.push(completude.resumo);
  }
`+antesDeRefazer);
 fs.writeFileSync(arquivo,s);
 const worker=path.join(raiz,'pedido-trabalho.cjs'),w=fs.readFileSync(worker,'utf8'),antes='fontes:j.fonteDaPergunta?[j.fonteDaPergunta]:[]';
 if(w.split(antes).length!==2)throw Error('Resultado da pergunta ambíguo');fs.writeFileSync(worker,w.replace(antes,antes+',consultaDaPergunta:j.consultaDaPergunta'));
 const ui=path.join(codigo,'apresentacao/trabalho.html'),u=fs.readFileSync(ui,'utf8'),ponto='async function acompanharPedido(id)',chamada='mostrarDirecaoDeArte(div,saida.direcaoDeArte);';
 if(u.split(ponto).length!==2||u.split(chamada).length!==2)throw Error('Interface da consulta ambígua');
 const componente=fs.readFileSync(path.join(__dirname,'mostrar-fontes-pergunta.cjs'),'utf8');fs.writeFileSync(ui,u.replace(ponto,()=>componente+'\n'+ponto).replace(chamada,'mostrarFontesDaPergunta(div,saida.consultaDaPergunta);'+chamada));
}
module.exports={aplicar,aplicarPergunta,aplicarVazio};
