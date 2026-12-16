import fs from 'node:fs';
import {getLlama,LlamaChatSession} from 'node-llama-cpp';
import {politica} from './maestros.mjs';
import {contexto} from './memoria.mjs';
import {dados} from './dados.mjs';
import {trechosDoPedido} from './fontes-delegacao.mjs';
import {criteriosParaPedido,entradaDeDelegacao} from './candidatos.mjs';
import {reservarModelo} from './reserva-modelo.mjs';
import {registrarAtividadeDoAgente,acompanharResposta} from './atividade-do-agente.mjs';
async function load(arquivo){
 const llama=await getLlama({gpu:false,build:'never'});
 return llama.loadModel({modelPath:'/app/'+arquivo});
}
export const funcoes={'Marketing':'Redação','Audiovisual':'Preparação de montagem','Criação':'Direção de arte','Performance':'Análise de resultados','Processos':'Conferência de encaminhamentos'};
export async function chamar(d,area,papel,system,prompt,schema){
 const start=Date.now();let ctx,seq,model,liberar;
 const observacao=papel==='Nando';
 const praticas=observacao?[]:contexto(d,area,papel);
 if(praticas.length)system+='\nMétodos confirmados para este contexto. Aplique somente quando pertinentes ao pedido e às regras da agência. '+JSON.stringify(praticas);
 const log={demanda:d.id,rodada:d.pedidoAtual,versao:d.versoes.at(-1)?.n??null,area,papel,inicio:new Date().toISOString(),memorias:praticas.map(p=>({id:p.id,versao:p.versao}))};
 const publicarAtividade=registrarAtividadeDoAgente(d.id,papel,log.inicio);
 const atividade=(fase,detalhes)=>publicarAtividade(fase,{filaMs:log.filaMs,...detalhes});
 try{
 const editorial=['Maestro','Redação','Gerência','Redação da cena','Edição de texto','Revisão da progressão','Conferência da equivalência'].includes(papel);
 const arquivo=editorial?'redacao.gguf':'model.gguf';
 atividade('em fila');
 liberar=await reservarModelo(undefined,chamadasAntes=>atividade('em fila',{chamadasAntes}));
 log.filaMs=Date.now()-start;
 atividade('carregando modelo');
 model=await load(arquivo);
 log.modelo=editorial?'Qwen3-4B-Instruct-2507':'Qwen2.5-3B-Instruct';
 ctx=await model.createContext({contextSize:papel==='Maestro'?12288:editorial?4096:8192,threads:3});
 seq=ctx.getSequence();
 const grammar=schema?await model.llama.createGrammarForJsonSchema(schema):undefined;
 const session=new LlamaChatSession({contextSequence:seq,systemPrompt:system});
 const responder=(texto,maxTokens,temperature)=>acompanharResposta(seq,atividade,
  monitor=>session.prompt(texto,{grammar,maxTokens,temperature,...monitor}));
 let answer=await responder(schema?prompt+'\nFormato JSON: '+JSON.stringify(schema):prompt,schema?800:150,0);
 let data=schema?JSON.parse(answer):answer.trim();
 if(schema && (papel==='Gerência'||papel==='Gerência coordenadora'||papel.startsWith('Gerência de '))){
  const campo=['parecer','motivo'].find(k=>schema.properties?.[k]);
  if(campo&&!String(data[campo]||'').trim()){
   answer=await responder('A resposta anterior deixou o campo '+campo+' vazio. Registre uma observação concreta e verificável sobre a peça lida. Preserve a distinção entre o trabalho de origem e a adaptação atual. Retorne todos os campos.',600,0.2);
   data=JSON.parse(answer);
  }
 }log.estado='ok';log.resposta=data;atividade('concluída');return data;
 }catch(e){log.estado='falha';atividade('falha');throw e}finally{Object.assign(log,{ms:Date.now()-start,execucaoMs:Number.isFinite(log.filaMs)?Date.now()-start-log.filaMs:null,entrada:seq?.tokenMeter.usedInputTokens??null,saida:seq?.tokenMeter.usedOutputTokens??null});fs.appendFileSync(dados+(observacao?'/chamadas-nando.jsonl':'/chamadas-equipe.jsonl'),JSON.stringify(log)+'\n');try{if(ctx)await ctx.dispose();if(model)await model.dispose()}finally{liberar?.()}}
}
export const string={type:'string'};
export const obj=props=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false});
export async function delegar(d,area){
 const p=politica(area);
 const fontes=trechosDoPedido(d.briefing,d.pedido);
 if(!fontes.length)return {area,gerente:'Gerência de '+area,versao:p.versao,celula:'Geral B14',criterio:p.Geral.B14,trecho:d.pedido,conferir:'Peça o objeto do pedido ou o registro a conferir antes de avaliar.',fontePrevista:'Briefing ou material ainda ausente',situacao:'aguardando contexto'};
 const escolha=criteriosParaPedido(p,area,d.pedido,d.briefing);
 const ordem=escolha.criterios.map(c=>c.celula);
 const choice=await chamar(d,area,'Maestro','Escolha o critério que permite conferir a ação solicitada. A estrela e a posição na lista não provam pertinência. Formato e canal do trabalho por si sós também não. Use o trecho que descreve a ação. Se falta o fato que tornaria um critério específico aplicável, escolha um critério geral sustentado pelo que foi informado. Confira se o pedido trata do mesmo objeto da célula C. Identifique o que de fato se pediu avaliar. Somente use a métrica, o gancho inicial, a reclamação ou a repetição como justificativa quando houver evidência para isso. Para cada célula B da área, consulte o critério nessa célula e a orientação na célula C da mesma linha. Você recebe as regras integrais. '+JSON.stringify(p),entradaDeDelegacao(p,area,d.pedido,fontes,escolha),obj({celula:{enum:ordem,type:'string'},trecho:{enum:fontes,type:'string'}}));
 if(!ordem.includes(choice.celula)||!fontes.includes(choice.trecho))throw Error('Delegação sem vínculo verificável');
 return {area,gerente:'Gerência de '+area,versao:p.versao,...choice,...escolha.criterios.find(c=>c.celula===choice.celula)};
}
