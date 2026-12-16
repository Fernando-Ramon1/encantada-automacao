function conferir(formato,roteiro){
 const duracao=/\b(?:reel|reels|vídeo|filme|spot)\s+(?:com |de )?(até )?(\d+)\s*(?:s|segundos?)\b/iu.exec(formato||'');
 if(!duracao||!roteiro)return;
 const linhas=roteiro.split('\n');
 const cenas=linhas.map((texto,i)=>({texto,i})).filter(({texto})=>/^\s*(?:abertura|cena\s+\d+|encerramento|fechamento)\s*:/iu.test(texto));
 if(!cenas.length)return;
 const indices=new Set(cenas.map(c=>c.i));
 if(linhas.some((texto,i)=>!indices.has(i)&&/\(\d+\s*(?:s|segundos?)\)\s*$/iu.test(texto)))return;
 const duracoes=cenas.map(({texto})=>/\((\d+)\s*(?:s|segundos?)\)\s*$/iu.exec(texto));
 if(!duracoes.every(Boolean))return;
 const total=duracoes.reduce((s,m)=>s+Number(m[1]),0),alvo=Number(duracao[2]);
 if(!alvo||total===alvo||duracao[1]&&total<=alvo)return;
 return {total,alvo,cenas,linhas,motivo:'As '+cenas.length+' etapas do roteiro somam '+total+' s. O formato indica '+(duracao[1]?'até ':'')+alvo+' s.'};
}
function ajustar(ficha,numero,etapa){
 const revisao=conferir(ficha.formato,ficha.roteiro);
 if(!revisao)return;
 const {cenas,linhas,alvo,motivo}=revisao;
 const chaves=cenas.map((_,i)=>'etapa'+(i+1));
 const schema={type:'object',additionalProperties:false,required:chaves,properties:Object.fromEntries(chaves.map(k=>[k,{type:'integer',minimum:1,maximum:alvo}]))};
 const antes=ficha.roteiro;
 const resposta=etapa('ficha-'+numero+'-conferir-duracao','Distribua o tempo entre as etapas para a montagem. Considere o tempo de leitura e a ação visual. Preserve o formato e o texto das cenas. Devolva a duração em segundos de cada etapa. '+JSON.stringify({formato:ficha.formato,roteiro:antes,parecer:motivo,totalDesejado:alvo}),schema);
 const tempos=chaves.map(k=>resposta[k]);
 if(tempos.every(t=>Number.isSafeInteger(t)&&t>0)&&tempos.reduce((s,t)=>s+t,0)===alvo){
  cenas.forEach(({i,texto},k)=>{linhas[i]=texto.replace(/\(\d+(\s*(?:s|segundos?)\))\s*$/iu,(_m,sufixo)=>'('+tempos[k]+sufixo)});
  ficha.roteiro=linhas.join('\n');
 }
 ficha.conferenciaDeDuracao={antes,motivo,aplicada:ficha.roteiro!==antes,temposPropostos:tempos};
}
module.exports={conferir,ajustar};
