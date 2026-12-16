const fs=require('node:fs'),path=require('node:path');
function arquivo(valor,variavel){
 if(!valor||!path.isAbsolute(valor))throw Error('Configure '+variavel+' com um caminho absoluto para um arquivo existente.');
 let st;try{st=fs.statSync(valor)}catch{throw Error('Arquivo de '+variavel+' não encontrado. Confira a configuração.')}
 if(!st.isFile())throw Error(variavel+' deve apontar para um arquivo.');
 return path.normalize(valor);
}
function codex(env=process.env){return arquivo(env.ENCANTADA_CODEX_BIN||(env.LOCALAPPDATA?path.join(env.LOCALAPPDATA,'Programs/OpenAI/Codex/bin/codex.exe'):null),'ENCANTADA_CODEX_BIN')}
function modelo(env=process.env){return arquivo(env.ENCANTADA_MODELO_GGUF||(env.LOCALAPPDATA?path.join(env.LOCALAPPDATA,'Encantada/ensaio-inferencia/redacao.gguf'):null),'ENCANTADA_MODELO_GGUF')}
module.exports={codex,modelo};
