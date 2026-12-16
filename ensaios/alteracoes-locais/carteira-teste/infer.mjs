import {getLlama,LlamaChatSession} from 'node-llama-cpp';
import {formato,limiteDeSaida} from './formato-inferencia.mjs';
import {reservarModelo} from '../reserva-modelo.mjs';
import cache from './work/cache-auditoria.cjs';
import trilha from './work/multicliente/trilha-pedido.cjs';
import fs from 'node:fs';
import path from 'node:path';

const dir='/data/ciclo-privado-v2/medicao';
fs.mkdirSync(dir,{recursive:true});
const sistema='Trabalhe em português brasileiro. Redija campos curtos e completos. Termine cada lista assim que tiver cumprido o pedido. Na redação, evite repetir a mesma ideia e preserve as repetições que a equipe pediu explicitamente. Na conferência, avalie cada passagem e cite a mesma fonte quando ela comprovar mais de uma passagem. Responda somente com o objeto JSON solicitado. Respeite o escopo e as evidências. Não atribua aprovações.';
function medicao(){
 const arquivo=path.join(dir,process.pid+'-'+Date.now()+'.json');
 const estado={fase:'em fila',inicio:new Date(),pid:process.pid,cliente:process.env.CICLO_CLIENTE||null,caso:process.env.CICLO_TIPO||null,job:process.env.CICLO_PEDIDO_ID||null,saida:0};
 if(process.env.RESPONSAVEL_DA_CHAMADA)estado.papel=process.env.RESPONSAVEL_DA_CHAMADA;
 function registrar(fase){
  Object.assign(estado,{fase,em:new Date()});fs.writeFileSync(arquivo+'.tmp',JSON.stringify(estado));fs.renameSync(arquivo+'.tmp',arquivo);
  const pedido=process.env.TRILHA_DO_PEDIDO;
  if(pedido&&path.basename(pedido)===estado.job){
   const destino=path.join(pedido,'atividade-modelo.json'),tmp=destino+'.'+process.pid+'.tmp';
   fs.writeFileSync(tmp,JSON.stringify({pid:process.pid,fase,em:estado.em,inicio:estado.inicio,papel:estado.papel,filaMs:estado.filaMs,chamadasAntes:fase==='em fila'?estado.chamadasAntes:undefined,tokensDeEntrada:fase==='lendo entrada'?estado.tokensDeEntrada:undefined,tokensDeSaida:fase==='gerando'?estado.saida:undefined}));fs.renameSync(tmp,destino);
  }
 }
 return {arquivo,estado,registrar};
}
async function responder(seq,llama,chamada,m){
 const {estado,registrar}=m;
 const grammar=await llama.createGrammarForJsonSchema(chamada.schema);
 const entradaAnterior=seq.tokenMeter.usedInputTokens,saidaAnterior=seq.tokenMeter.usedOutputTokens;
 const session=new LlamaChatSession({contextSequence:seq,systemPrompt:sistema});
 let ultimoSinal=Date.now();
 const controller=new AbortController();
 const vigiar=setInterval(()=>{
  const agora=Date.now(),lidos=seq.tokenMeter.usedInputTokens-entradaAnterior;
  if(estado.fase==='lendo entrada'&&lidos>(estado.tokensDeEntrada||0)){
   estado.tokensDeEntrada=lidos;ultimoSinal=agora;registrar('lendo entrada');
  }
  if(agora-ultimoSinal>12*60000)controller.abort(Error('Modelo sem avanço nos tokens de entrada ou saída por doze minutos'));
 },20000);
 vigiar.unref();
 const inicioLeitura=performance.now();
 registrar('lendo entrada');
 try{
  const onToken=t=>{
   if(!t.length)return;
   const primeiro=estado.saida===0;estado.saida+=t.length;ultimoSinal=Date.now();
   if(primeiro)estado.atePrimeiroTokenMs=Math.round(performance.now()-inicioLeitura);
   if(primeiro||ultimoSinal-Date.parse(estado.em)>15000)registrar('gerando');
  };
  const answer=await session.prompt(chamada.instrucao,{grammar,signal:controller.signal,onToken,maxTokens:chamada.limite,temperature:0.12,repeatPenalty:{lastTokens:256,penalty:1.13}});
  if(Number.isFinite(estado.atePrimeiroTokenMs))estado.gerarRestanteMs=Math.max(0,Math.round(performance.now()-inicioLeitura)-estado.atePrimeiroTokenMs);
  try{return JSON.parse(answer)}catch(e){
   fs.writeFileSync(m.arquivo+'.truncado',answer);estado.respostaIncompleta=true;
   process.stderr.write('RESPOSTA_ESTRUTURADA_INVALIDA\n');throw e;
  }
 }finally{
  clearInterval(vigiar);
  estado.entradaMedida=seq.tokenMeter.usedInputTokens-entradaAnterior;
  estado.saidaMedida=seq.tokenMeter.usedOutputTokens-saidaAnterior;
  session.dispose({disposeSequence:false});
 }
}
let atual=medicao();
atual.registrar('em fila');
let input='';for await(const part of process.stdin)input+=part;
const entrada=JSON.parse(input),lote=Array.isArray(entrada.grupos);
const chamadas=lote?entrada.grupos:[entrada];
if(lote&&(chamadas.length!==2||!Number.isInteger(entrada.pauta)||typeof entrada.etapa!=='string'||chamadas.some(c=>{
 const ks=Object.keys(c.schema?.properties||{});return !ks.length||ks.length>5||!ks.every(k=>/^u\d+$/.test(k));
})))throw Error('Grupo de auditoria inválido.');
const liberar=await reservarModelo(undefined,n=>{atual.estado.chamadasAntes=n;atual.registrar('em fila')});
delete atual.estado.chamadasAntes;
atual.estado.filaMs=Date.now()-Number(atual.estado.inicio);
const inicioExecucao=performance.now();
try{
 atual.registrar('carregando modelo');
 const llama=await getLlama({gpu:false,build:'never'});
 try{
  const model=await llama.loadModel({modelPath:'/app/redacao.gguf'});
  const preparadas=chamadas.map(c=>{
   const instrucao=c.prompt+'\nFormato dos campos: '+JSON.stringify(formato(c.schema));
   const count=model.tokenize(instrucao).length,limite=limiteDeSaida(c.schema,count);
   if(count+limite+550>32768)throw Error('O contexto excede a janela verificável. Divida a geração por etapa.');
   return {...c,instrucao,count,limite};
  });
  const contextSize=Math.min(32768,Math.max(...preparadas.map(c=>c.count+c.limite+600)));
  const batchSize=entrada.retomarAlocacao===true?32:128;
  Object.assign(atual.estado,{entradaAproximada:preparadas[0].count,limiteSaida:preparadas[0].limite,janelaAlocada:contextSize,loteDeTokens:batchSize});
  atual.registrar('preparando contexto');
  const context=await model.createContext({batchSize,contextSize,threads:Math.min(6,llama.cpuMathCores||4)});
  const seq=context.getSequence(),respostas=[];
  for(const [i,c] of preparadas.entries()){
   if(i){atual=medicao();atual.estado.filaMs=0}
   const ks=Object.keys(c.schema?.properties||{});
   const campos={'Passagens da ficha':ks.map(k=>Number(k.slice(1))+1).join(', ')};
   if(lote)trilha.registrar('Auditoria editorial automática','Encaminhou ao executor · '+entrada.etapa+' da pauta '+entrada.pauta,campos);
   Object.assign(atual.estado,{carregarMs:i?0:Math.round(performance.now()-inicioExecucao),entradaAproximada:c.count,limiteSaida:c.limite});
   const resposta=await responder(seq,llama,c,atual);
   if(lote){
    if(!cache.completa(resposta,ks))throw Error('Auditoria incompleta para o grupo '+c.numero);
    const destino=cache.arquivo(process.env.TRILHA_DO_PEDIDO,JSON.stringify({prompt:c.prompt,schema:c.schema}),process.env.RESPONSAVEL_DA_CHAMADA);
    cache.gravar(destino,resposta,ks);
    trilha.registrar('Auditoria editorial automática',entrada.etapa+' da pauta '+entrada.pauta+' · grupo '+c.numero+' de '+entrada.total+' conferido',campos);
   }
   respostas.push(resposta);atual.registrar('concluída');
   if(lote&&i===0&&liberar.temOutraChamada())break;
  }
  process.stdout.write(JSON.stringify(lote?{grupos:respostas,retomadaNaFila:respostas.length<preparadas.length}:respostas[0]));
 }finally{await llama.dispose()}
}catch(e){atual.estado.erro=e.message.slice(0,180);atual.registrar('falha');throw e}
finally{liberar()}
