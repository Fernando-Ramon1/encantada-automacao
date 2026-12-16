import fs from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {getLlama,LlamaChatSession} from 'node-llama-cpp';
const rules=JSON.parse(fs.readFileSync('regras.json'));
export const areas=Object.keys(rules.abas).filter(a=>a!=='Geral');
export function politica(area){
 if(!areas.includes(area)) throw Error('Área desconhecida');
 return {versao:rules.versao,Geral:rules.abas.Geral,[area]:rules.abas[area]};
}
export async function ensaiar(log){
 const llama=await getLlama({gpu:false,build:'never'});
 try{
 const model=await llama.loadModel({modelPath:'/app/model.gguf'});
 for(const area of areas){
 const policy=politica(area),inicio=Date.now();
 const row={id:randomUUID(),papel:'maestro',area,gerente:'Gerência de '+area,demanda:'Flow/10785244',tentativa:1,versao:rules.versao,modelo:'Qwen2.5-3B-Instruct-Q4_K_M',inicio:new Date(inicio).toISOString(),abas:Object.keys(policy).slice(1),hashContexto:createHash('sha256').update(JSON.stringify(policy)).digest('hex'),entrada:null,saida:null};
 let context;
 try{
 context=await model.createContext({contextSize:8192,threads:Math.min(4,llama.cpuMathCores||2)});
 const seq=context.getSequence();
 const session=new LlamaChatSession({contextSequence:seq,systemPrompt:'Você é maestro de '+area+'. Aplique apenas os critérios da planilha abaixo. Delegue ao gerente da sua área em uma frase curta, indicando qual evidência conferir. Não execute nem atribua aprovação.\n'+JSON.stringify(policy)});
 row.orientacao=await session.prompt(fs.readFileSync('briefing.txt','utf8'),{maxTokens:120,temperature:0});
 row.entrada=seq.tokenMeter.usedInputTokens??null;
 row.saida=seq.tokenMeter.usedOutputTokens??null;
 row.estado='concluída';
 }catch(e){row.estado='falhou';row.erro=String(e.message).slice(0,300)}
 finally{row.duracaoMs=Date.now()-inicio;log(row);if(context)await context.dispose()}
 }
 }finally{await llama.dispose()}
}
