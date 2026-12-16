import fs from 'node:fs';
import path from 'node:path';
import {configuracao} from './provedor.mjs';
export function integrar(app,nome,env){
 if(nome==='caderno')return;
 const cfg=configuracao();
 const lab=nome==='laboratorio';
 const editar=(arquivo,fn)=>{
  const f=path.join(app,arquivo),s=fs.readFileSync(f,'utf8');
  const novo=fn(s);
  if(novo===s)throw Error('Integração incompatível em '+arquivo);
  fs.writeFileSync(f,novo);
 };
 if(cfg.nome==='local'){
  const peso=process.env.ENCANTADA_MODELO;
  if(!peso)return;
  if(!path.isAbsolute(peso)||!fs.statSync(peso).isFile())throw Error('Peso inválido');
  for(const f of lab?['motor.mjs','maestros.mjs','carteira-teste/infer.mjs']:['infer.mjs'])
   editar(f,s=>s.replace(/modelPath:[^}]+/g,()=> 'modelPath:'+JSON.stringify(peso)).replace("'/data/ciclo-privado-v2/medicao'","path.join(process.env.PILOT_STORE,'medicao')").replace(/log.modelo=editorial\?[^;]+;/,"log.modelo='GGUF configurado';").replace("modelo:'Qwen2.5-3B-Instruct-Q4_K_M'","modelo:'GGUF configurado'"));
  return;
 }
 for(const k of ['ENCANTADA_IA','ENCANTADA_IA_BIN','ENCANTADA_IA_MODELO','APPDATA','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_STATE_HOME','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
 if(cfg.nome==='codex')env.ENCANTADA_CODEX_HOME=process.env.CODEX_HOME||path.join(process.env.USERPROFILE||process.env.HOME,'.codex');
 fs.copyFileSync(new URL('./provedor.mjs',import.meta.url),path.join(app,'provedor.mjs'));
 const imp="import {gerar,configuracao} from './provedor.mjs';\n";
 if(!lab){
  editar('infer.mjs',s=>imp+s.slice(s.indexOf('let input'),s.indexOf('const llama='))+
   'const r=await gerar({system:'+s.match(/systemPrompt:('[^']*')/)[1]+',prompt,schema});process.stdout.write(JSON.stringify(r.resposta));');
  return;
 }
 editar('motor.mjs',s=>imp+s.slice(0,s.indexOf(' const editorial='))+`
 log.executor=configuracao().nome;
 atividade('gerando');
 const pedir=async texto=>{
  const r=await gerar({system,prompt:texto,schema,papel,area});
  log.modelo=r.modelo;
  log.entrada=r.entrada==null?null:(log.entrada||0)+r.entrada;
  log.saida=r.saida==null?null:(log.saida||0)+r.saida;
  return r.resposta;
 };
 let data=await pedir(prompt);
 if(schema&&papel.startsWith('Gerência')){
  const campo=['parecer','motivo'].find(k=>schema.properties?.[k]);
  if(campo&&!String(data[campo]||'').trim()){
   data=await pedir(prompt+' Resposta anterior: '+JSON.stringify(data)+' Preencha '+campo+' com evidência da peça. Retorne todos os campos.');
   if(!String(data[campo]||'').trim())throw Error('Parecer vazio');
  }
 `+s.slice(s.indexOf("}log.estado='ok'")).replace('entrada:seq?.tokenMeter.usedInputTokens??null,saida:seq?.tokenMeter.usedOutputTokens??null','entrada:log.entrada??null,saida:log.saida??null'));
 editar('maestros.mjs',s=>imp+s.slice(0,s.indexOf(' const llama='))+s.slice(s.indexOf(' for(const area'),s.indexOf(' context=await'))+`
 const r=await gerar({system:`+s.match(/systemPrompt:(.*)\}\);/)[1]+`,prompt:fs.readFileSync('briefing.txt','utf8'),area,papel:'Maestro'});
 Object.assign(row,{orientacao:r.resposta,modelo:r.modelo,executor:r.executor,entrada:r.entrada,saida:r.saida});
 `+s.slice(s.indexOf(" row.estado='concluída'"),s.indexOf(' }finally{await llama.dispose()'))+'}');
 editar('carteira-teste/infer.mjs',s=>imp.replace('./provedor','../provedor')+
 s.slice(0,s.indexOf('async function responder')).replace("'/data/ciclo-privado-v2/medicao'","path.join(process.env.PILOT_STORE,'medicao')")+
 s.slice(s.indexOf('let atual=medicao()'),s.indexOf('const liberar=await'))+`
 const respostas=[],preparadas=chamadas;
 try{
 `+s.slice(s.indexOf('  for(const [i,c] of preparadas.entries()'),s.indexOf('   Object.assign(atual.estado,{carregarMs'))+`
   atual.registrar('gerando');
   const r=await gerar({system:sistema,prompt:c.prompt,schema:c.schema,papel:process.env.RESPONSAVEL_DA_CHAMADA});
   Object.assign(atual.estado,{modelo:r.modelo,executor:r.executor,entradaMedida:r.entrada,saidaMedida:r.saida});
   const resposta=r.resposta;
 `+s.slice(s.indexOf('   if(lote){',s.indexOf('const resposta=await responder')),s.indexOf(' }finally{await llama.dispose()')).replace('if(lote&&i===0&&liberar.temOutraChamada())break;','')+
 "}catch(e){atual.estado.erro='Falha na geração';atual.registrar('falha');throw e}");
}
