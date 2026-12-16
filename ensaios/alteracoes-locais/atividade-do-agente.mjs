import fs from 'node:fs';
import path from 'node:path';

export async function acompanharResposta(seq,atividade,gerar,{intervaloMs=20000,limiteSemAvancoMs=720000}={}){
 const controle=new AbortController();
 const entradaInicial=seq.tokenMeter.usedInputTokens;
 let entrada=entradaInicial,saida=0,ultimoAvanco=Date.now(),ultimoRegistro=0;
 atividade('lendo entrada');
 const vigia=setInterval(()=>{
  const lidos=seq.tokenMeter.usedInputTokens;
  if(lidos>entrada){
   ultimoAvanco=Date.now();entrada=lidos;
   if(!saida)atividade('lendo entrada',{tokensDeEntrada:lidos-entradaInicial});
  }
  if(Date.now()-ultimoAvanco>=limiteSemAvancoMs)controle.abort(Error('O modelo deixou de avançar na leitura e na geração da resposta.'));
 },intervaloMs);
 vigia.unref();
 const onToken=t=>{
  if(!t.length)return;
  saida+=t.length;ultimoAvanco=Date.now();
  if(!ultimoRegistro||ultimoAvanco-ultimoRegistro>=15000){
   atividade('gerando',{tokensDeSaida:saida});ultimoRegistro=ultimoAvanco;
  }
 };
 try{
  const resposta=await gerar({signal:controle.signal,onToken});
  controle.signal.throwIfAborted();
  return resposta;
 }finally{clearInterval(vigia)}
}

export function registrarAtividadeDoAgente(pedido,papel,inicio){
 const dir=process.env.TRILHA_DO_PEDIDO;
 if(papel==='Nando'||!dir||pedido!==process.env.CICLO_PEDIDO_ID||path.basename(dir)!==pedido)return ()=>{};
 const destino=path.join(dir,'atividade-modelo.json'),tmp=destino+'.'+process.pid+'.tmp';
 return (fase,detalhes={})=>{
  fs.writeFileSync(tmp,JSON.stringify({inicio,em:new Date(),fase,papel,...detalhes}));
  fs.renameSync(tmp,destino);
 };
}
