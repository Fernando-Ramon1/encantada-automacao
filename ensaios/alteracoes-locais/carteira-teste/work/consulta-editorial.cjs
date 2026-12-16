const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const cacheDeAuditoria=require('./cache-auditoria.cjs');
function prepararPrompt(prompt,options){
 if(process.env.DELEGACAO_EDITORIAL&&!options.somenteConteudoPublico)prompt='Orientação do maestro para o funcionário e a conferência: '+process.env.DELEGACAO_EDITORIAL+'\n'+prompt;
 if(process.env.RESERVA_EDITORIAL){
  const r=require('../reserva-editorial.cjs');
  const reserva=r.obter(process.env.RESERVA_EDITORIAL,process.env.CICLO_CLIENTE,'Operador · perfil de ensaio');
  if(r.coincide(prompt,reserva))throw Error('Ensaio retido: coincidência literal com a referência reservada antes da inferência.');
 }
 return prompt;
}
function executar(input,papel){
 return spawnSync(process.execPath,[path.join(__dirname,'../infer.mjs')],{input,env:{...process.env,RESPONSAVEL_DA_CHAMADA:papel||''},encoding:'utf8',maxBuffer:16e6,timeout:7200000});
}
function executarComRetomada(input,papel,run=executar,dir=process.env.TRILHA_DO_PEDIDO){
 const primeira=run(input,papel);
 if(primeira.signal!=='SIGKILL'||!primeira.pid||!dir)return primeira;
 let atividade;
 try{atividade=JSON.parse(fs.readFileSync(path.join(dir,'atividade-modelo.json'),'utf8'))}catch{return primeira}
 if(atividade.pid!==primeira.pid||atividade.fase!=='preparando contexto')return primeira;
 require('./multicliente/trilha-pedido.cjs').registrar('Executor','Retomando a preparação do contexto após interrupção do processo',{
  'Processo interrompido':primeira.pid,'Lote de tokens anterior':128,'Lote da nova tentativa':32
 });
 return run(JSON.stringify({...JSON.parse(input),retomarAlocacao:true}),papel);
}
function ask(prompt,schema,options={}){
 if(options.etapaDaAuditoria&&!options.papel)options={...options,papel:'Auditoria editorial automática'};
 const original=prompt;
 const chaves=Object.keys(schema?.properties||{});
 const auditoria=chaves.length>0&&chaves.every(k=>/^u\d+$/.test(k));
 if(auditoria&&chaves.length>5){
  const dir=process.env.TRILHA_DO_PEDIDO;
  const usarPar=dir&&path.basename(dir)===process.env.CICLO_PEDIDO_ID&&Number.isInteger(options.numeroDaPauta)&&['Leitura das fontes','Revisão das passagens em dúvida'].includes(options.etapaDaAuditoria);
  return repartirAuditoria(prompt,schema,options,ask,5,usarPar?executarPar:undefined);
 }
 prompt=prepararPrompt(prompt,options);
 const input=JSON.stringify({prompt,schema});
 const conferenciaDeAfirmacoes=chaves.length>0&&chaves.every(k=>/^f\d+$/.test(k));
 const pautasComparadas=Object.keys(schema.properties?.comparacoes?.properties||{});
 const comparacaoMensal=chaves.includes('limites')&&pautasComparadas.length>0&&pautasComparadas.every(k=>/^pauta\d+$/.test(k));
 const leituraDeFrase=options.leituraDeFrase===true&&chaves.length===1&&['natureza','adicional','trecho'].includes(chaves[0]);
 const dir=(auditoria||conferenciaDeAfirmacoes||comparacaoMensal||leituraDeFrase)&&process.env.TRILHA_DO_PEDIDO;
 const cache=cacheDeAuditoria.arquivo(dir,input,options.papel);
 const anterior=cacheDeAuditoria.ler(cache,chaves);
 const campo=chaves[0];
 const leituraValida=!leituraDeFrase||typeof anterior?.[campo]==='string'&&(!schema.properties[campo].enum||schema.properties[campo].enum.includes(anterior[campo]));
 if(anterior&&leituraValida&&(!comparacaoMensal||(pautasComparadas.every(k=>Array.isArray(anterior.comparacoes?.[k]))&&(!chaves.includes('grupos')||Array.isArray(anterior.grupos))))){
  if(leituraDeFrase)require('./multicliente/trilha-pedido.cjs').registrar(options.papel||'Conferência editorial automática','Consultou a leitura anterior da mesma frase deste pedido',{'Recibo da leitura':path.basename(cache)});
  if(comparacaoMensal)require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática','Retomou a comparação já concluída destas pautas',{'Pautas':pautasComparadas.join(', '),'Recibo':path.basename(cache)});
  if(conferenciaDeAfirmacoes){
   require('./multicliente/trilha-pedido.cjs').registrar(options.papel||'Conferência editorial automática','Reutilizou a conferência das mesmas afirmações deste pedido',{'Quantidade de passagens':chaves.length,'Recibo da leitura':path.basename(cache)});
  }
  if(auditoria&&options.aoRecuperarGrupo&&Number.isInteger(options.numeroDaPauta)&&options.etapaDaAuditoria){
   require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática','Recuperou a conferência salva · '+options.etapaDaAuditoria+' da pauta '+options.numeroDaPauta,{'Passagens da ficha':chaves.map(k=>Number(k.slice(1))+1).join(', '),'Recibo do mesmo pedido':path.basename(cache)});
  }
  options.aoRecuperarGrupo?.(chaves);
  return anterior;
 }
 const divisao=cache&&auditoria&&chaves.length>1?cache+'.grupos':null;
 const retomar=divisao&&fs.existsSync(divisao);
 if(!retomar&&auditoria&&Number.isInteger(options.numeroDaPauta)&&options.etapaDaAuditoria){
  require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática','Encaminhou ao executor · '+options.etapaDaAuditoria+' da pauta '+options.numeroDaPauta,{
   'Passagens da ficha':chaves.map(k=>Number(k.slice(1))+1).join(', ')
  });
 }
 const result=retomar?null:executarComRetomada(input,options.papel);
 let resposta;
 if(retomar||result.status!==0&&/RESPOSTA_ESTRUTURADA_(?:INVALIDA|TRUNCADA)/.test(String(result.stderr))&&chaves.length>1&&auditoria){
  if(!retomar){
   if(divisao)fs.writeFileSync(divisao,'');
   const pauta=Number.isInteger(options.numeroDaPauta)?' da pauta '+options.numeroDaPauta:'';
   require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática','Retomou a conferência'+pauta+' em grupos menores',{
    'Motivo':'O modelo devolveu uma resposta que não pôde ser lida por inteiro.',
    'Passagens a reconferir':chaves.length,
    'Forma de retomada':'Uma passagem por chamada, com seu contexto e fontes.'
   });
  }
  resposta=repartirAuditoria(original,schema,options,ask,1);
 }else if(result.status!==0){console.error('Inferência falhou',result.status,result.signal||result.error?.code||'',String(result.stderr).slice(-1200));const erro=Error(result.signal==='SIGKILL'?'O ambiente interrompeu o executor durante esta etapa. Consulte os rascunhos e retome o pedido.':'Executor Railway: falha na inferência; versão anterior preservada.');
  if(/RESPOSTA_ESTRUTURADA_(?:INVALIDA|TRUNCADA)/.test(String(result.stderr)))erro.code='RESPOSTA_ESTRUTURADA_INVALIDA';
  throw erro}
 else resposta=JSON.parse(result.stdout.slice(result.stdout.indexOf('{')));
 cacheDeAuditoria.gravar(cache,resposta,chaves);
 return resposta;
}
function executarPar(par,options,total){
 const grupos=par.map(c=>({...c,prompt:prepararPrompt(c.prompt,options)}));
 const destinos=grupos.map(g=>cacheDeAuditoria.arquivo(process.env.TRILHA_DO_PEDIDO,JSON.stringify({prompt:g.prompt,schema:g.schema}),options.papel));
 if(destinos.some(d=>fs.existsSync(d)||fs.existsSync(d+'.grupos')))return;
 const r=executar(JSON.stringify({grupos,pauta:options.numeroDaPauta,etapa:options.etapaDaAuditoria,total}),options.papel);
 if(r.status!==0){
  const primeira=cacheDeAuditoria.ler(destinos[0],Object.keys(grupos[0].schema.properties));
  const faltante=primeira?1:0;
  if(/RESPOSTA_ESTRUTURADA_(?:INVALIDA|TRUNCADA)/u.test(String(r.stderr))&&Object.keys(grupos[faltante].schema.properties).length>1)fs.writeFileSync(destinos[faltante]+'.grupos','');
  require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática','Retomou os grupos da pauta '+options.numeroDaPauta+' individualmente',{'Motivo':'A execução conjunta não terminou. As conferências já salvas serão recuperadas.'});
  return primeira?[primeira]:undefined;
 }
 const saida=JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))),resposta=saida.grupos;
 if(!Array.isArray(resposta)||resposta.length!==(saida.retomadaNaFila?1:2))throw Error('Faltou um dos resultados do par.');
 return resposta;
}
function repartirAuditoria(prompt,schema,options,infer,limitePorGrupo=5,inferirPar){
 const chaves=Object.keys(schema.properties),resultado={};
 const quantidade=Math.min(chaves.length,Math.max(2,Math.ceil(chaves.length/limitePorGrupo)));
 const montar=i=>{
  const grupo=chaves.slice(Math.ceil(i*chaves.length/quantidade),Math.ceil((i+1)*chaves.length/quantidade));
  const campos=Object.fromEntries(grupo.map(k=>[k,schema.properties[k]]));
  const recorte=options.contextoDoGrupo?options.contextoDoGrupo(grupo):prompt;
  return {numero:i+1,prompt:recorte+'\nEsta resposta atende somente às unidades '+grupo.join(', ')+'. Use as demais frases como contexto.',schema:object(campos)};
 };
 function incorporar(c,parte,registrar){
  const grupo=Object.keys(c.schema.properties);
  for(const k of grupo){
   if(!Object.hasOwn(parte,k))throw Error('Auditoria incompleta na unidade '+k);
   resultado[k]=parte[k];
  }
  if(registrar&&Number.isInteger(options.numeroDaPauta)&&options.etapaDaAuditoria){
   const numeros=grupo.map(k=>Number(k.slice(1))+1);
   require('./multicliente/trilha-pedido.cjs').registrar('Auditoria editorial automática',options.etapaDaAuditoria+' da pauta '+options.numeroDaPauta+' · grupo '+c.numero+' de '+quantidade+' conferido',{'Passagens da ficha':numeros.join(', ')});
  }
 }
 for(let i=0;i<quantidade;){
  const c=montar(i++);
  if(inferirPar&&i<quantidade){
   const proxima=montar(i);
   const resultados=inferirPar([c,proxima],options,quantidade);
   if(resultados){
    incorporar(c,resultados[0],false);
    if(resultados.length===2){incorporar(proxima,resultados[1],false);i++}
    continue;
   }
  }
  let recuperado=false;
  const parte=infer(c.prompt,c.schema,{...options,aoRecuperarGrupo:ks=>{
   if(ks.length===Object.keys(c.schema.properties).length&&ks.every(k=>Object.hasOwn(c.schema.properties,k)))recuperado=true;
   options.aoRecuperarGrupo?.(ks);
  }});
  incorporar(c,parte,!recuperado);
 }
 return resultado;
}
const string={type:'string'};
const array=items=>({type:'array',items});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
function escrever(prompt,schema,opcoes){
 return require('./retomada-redacao.cjs').retomar(()=>gerarTexto(prompt,schema,opcoes),prompt,schema,opcoes);
}
function gerarTexto(prompt,schema,opcoes){
 opcoes={...opcoes,papel:process.env.FUNCIONARIO_EDITORIAL};
 const orientacoes=require('../orientacoes-redacao.cjs');
 if(!process.env.RESERVA_EDITORIAL)return orientacoes.escrever(ask,prompt,schema,opcoes);
 const {obter,redigirComReserva}=require('../reserva-editorial.cjs');
 const reserva=obter(process.env.RESERVA_EDITORIAL,process.env.CICLO_CLIENTE,'Operador · perfil de ensaio');
 const registrar=(mensagem,campos)=>require('./multicliente/trilha-pedido.cjs').registrar('Conferência editorial automática',mensagem,campos);
 return orientacoes.escrever((p,s,o)=>redigirComReserva(ask,p,s,o,reserva,registrar),prompt,schema,opcoes);
}
module.exports={escrever,ask,string,array,object,repartirAuditoria};
module.exports.executarComRetomada=executarComRetomada;
