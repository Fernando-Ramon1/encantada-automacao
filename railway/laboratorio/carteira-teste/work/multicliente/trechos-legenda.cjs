const tempo=/^((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})(?:\s+.*)?$/u;
function trechosLegenda(texto){
 const trechos=[];
 for(const bloco of String(texto||'').trim().split(/\r?\n[ \t]*\r?\n/u)){
  const linhas=bloco.split(/\r?\n/u);
  if(/^(?:NOTE|STYLE|REGION)(?:\s|$)/u.test(linhas[0]))continue;
  const i=linhas.findIndex(l=>tempo.test(l.trim()));
  if(i<0)continue;
  const [,inicio,fim]=tempo.exec(linhas[i].trim());
  const segundos=t=>t.replace(',','.').split(':').reduce((n,s)=>n*60+Number(s),0);
  if(segundos(fim)<=segundos(inicio))continue;
  const fala=linhas.slice(i+1).join(bloco.includes('\r\n')?'\r\n':'\n').trim();
  if(/\p{L}/u.test(fala))trechos.push({inicio,fim,fala});
 }
 return trechos;
}
function sustentaPassagem(claim,quote,trecho){
 const normal=s=>s.normalize('NFC').replace(/<[^>]+>/gu,'').replace(/\s+/gu,' ').trim();
 const citado=normal(quote);
 if(!citado||!normal(trecho.fala).includes(citado))return false;
 const falas=[...claim.matchAll(/[“"‘']([^”"’'\n]+)[”"’']/gu)];
 if(falas.some(m=>!citado.includes(normal(m[1]))))return false;
 const foraDasAspas=claim.replace(/[“"‘']([^”"’'\n]+)[”"’']/gu,'');
 return !/\b(?:(?:a cena|a imagem|o vídeo|a filmagem|a gravação) (?:mostra|revela|termina com|começa com)|(?:selecione|recorte) (?:o trecho|a cena) (?:onde|em que))\b/iu.test(foraDasAspas);
}
module.exports={trechosLegenda,sustentaPassagem};
