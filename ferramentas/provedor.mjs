import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Ajv from 'ajv';

export function configuracao(env=process.env){
 const nome=env.ENCANTADA_IA||'local', modelo=env.ENCANTADA_IA_MODELO||'';
 if(!['local','opencode','codex','comando'].includes(nome))throw Error('ENCANTADA_IA desconhecida');
 if(nome==='opencode'&&!/^[\w.-]+\/[\w./:-]+$/.test(modelo))throw Error('Informe ENCANTADA_IA_MODELO no formato provedor/modelo');
 const bin=env.ENCANTADA_IA_BIN;
 if((bin||nome==='comando')&&(!bin||!path.isAbsolute(bin)||!fs.statSync(bin).isFile()))throw Error('Informe ENCANTADA_IA_BIN absoluto');
 return {nome,modelo,bin:bin||nome};
}
function executar(bin,args,input){
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'encantada-ia-'));
 const env={...process.env};
 for(const k of ['PREVIEW_PASSWORD','PILOT_AUTH_HASH','NANDO_PASSWORD','OPENAI_API_KEY','CODEX_API_KEY'])delete env[k];
 if(env.ENCANTADA_IA==='codex'&&env.ENCANTADA_CODEX_HOME)env.CODEX_HOME=env.ENCANTADA_CODEX_HOME;
 env.OPENCODE_CONFIG_CONTENT=JSON.stringify({permission:{'*':'deny'},share:'disabled'});
 return new Promise((resolve,reject)=>{
  const p=spawn(bin,args,{cwd,env,windowsHide:true,timeout:180000,stdio:['pipe','pipe','ignore']});
  let out='',excesso=false;
  p.stdout.setEncoding('utf8').on('data',b=>{if(out.length+b.length>4000000){excesso=true;p.kill()}else out+=b});
  p.once('error',reject);
  p.once('close',code=>code===0&&!excesso?resolve(out):reject(Error('Falha no executor de IA. Confira login, modelo e tempo limite.')));
  p.stdin.on('error',()=>{});p.stdin.end(input);
 }).finally(()=>{try{fs.rmdirSync(cwd)}catch{}});
}
export async function gerar({system,prompt,schema,papel,area},cfg=configuracao()){
 const {nome,modelo,bin}=cfg;
 const validar=schema?new Ajv({strict:false,validateFormats:false}).compile(schema):null;
 const pedido={system,prompt,schema,papel,area,modelo};
 let resposta,entrada=null,saida=null;
 if(nome==='comando'){
  ({resposta,entrada=null,saida=null}=JSON.parse(await executar(bin.endsWith('.mjs')?process.execPath:bin,bin.endsWith('.mjs')?[bin]:[],JSON.stringify(pedido))));
 }else{
  if(!['opencode','codex'].includes(nome))throw Error('Executor externo não selecionado');
  const oc=nome==='opencode';
  const args=oc?['run','--format','json','--model',modelo]:['exec','--ephemeral','--skip-git-repo-check','--ignore-user-config','--sandbox','read-only','--disable','shell_tool','--disable','apps','--disable','multi_agent','-c','forced_login_method="chatgpt"','-c','web_search="disabled"','--json',...(modelo?['--model',modelo]:[]),'-'];
  const raw=await executar(bin,args,'Responda diretamente, sem ferramentas. '+(schema?'Somente JSON válido conforme schema, sem Markdown.':'Somente texto.')+'\n'+JSON.stringify(pedido));
  let texto='';
  for(const linha of raw.trim().split(/\r?\n/)){
   const e=JSON.parse(linha);
   if(['error','turn.failed','tool_use'].includes(e.type))throw Error('Executor não concluiu a geração de texto');
   if(oc&&e.type==='text')texto+=e.part.text;
   if(!oc&&e.type==='item.completed'&&e.item?.type==='agent_message')texto=e.item.text;
   const u=e.usage||e.part?.tokens;
   if(u){entrada=u.input_tokens??u.input??null;saida=u.output_tokens??u.output??null}
  }
  resposta=schema?JSON.parse(texto):texto.trim();
 }
 if(validar?!validar(resposta):typeof resposta!=='string'||!resposta.trim())throw Error('Resposta fora do formato solicitado');
 return {resposta,entrada,saida,modelo:modelo||'padrão do executor',executor:nome};
}
