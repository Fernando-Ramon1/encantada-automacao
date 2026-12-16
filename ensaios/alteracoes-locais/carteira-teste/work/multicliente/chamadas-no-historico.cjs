function comandos(texto){
 const encontrados=[];
 const verbo=/\b(comente|comentar|digite|digitar|escreva|escrever|responda|responder|envie|enviar|mande|mandar)\s+(?:(?:com\s+)?a\s+palavra(?:-chave)?\s+)?/giu;
 for(const frase of String(texto||'').split(/(?<=[.!?;])\s+|\r?\n/u)){
  for(const m of frase.matchAll(verbo)){
   if(/\b(?:não|nunca|evite|sem|em vez de|ao invés de)\b/iu.test(frase.slice(0,m.index)))continue;
   const resto=frase.slice(m.index+m[0].length);
   const codigo=/^[“"'‘]([\p{L}\d][\p{L}\d -]{1,35})[”"'’]/u.exec(resto)?.[1]||/^([\p{Lu}\d][\p{Lu}\d-]{1,30})(?=$|[\s,!.?;])/u.exec(resto)?.[1];
   if(!codigo)continue;
   const canais=new Set();
   const ondePedir=frase.split(/\b(?:para (?:receber|ganhar|acessar)|e (?:receb[ae]|receber|ganhe)|que (?:eu|a gente|nós|vamos|enviamos|mandamos))\b/iu)[0];
   if(/^coment/iu.test(m[1])||/\b(?:nos? comentários?|no campo de comentários)\b/iu.test(ondePedir))canais.add('comentários');
   if(/\b(?:direct|inbox|mensagem privada|DM)\b/iu.test(ondePedir))canais.add('mensagem privada');
   if(/\bwhatsapp\b/iu.test(ondePedir))canais.add('WhatsApp');
   if(canais.size===1)encontrados.push({codigo:codigo.trim().toLocaleUpperCase('pt-BR'),canal:[...canais][0],trecho:frase.trim()});
  }
 }
 return encontrados;
}
function encontrarChamadas(pecas,historico){
 const passadas=new Map();
 for(const h of historico.filter(h=>h.tipo==='Cronograma coletado no Dropbox')){
  for(const p of h.pautas){
   if(/^cancelad[oa]$/iu.test(p.etapaNaPlanilha||''))continue;
   for(const texto of p.acoes||[])for(const c of comandos(texto)){
    const chave=JSON.stringify([c.canal,c.codigo]),anteriores=passadas.get(chave)||[];
    anteriores.push({fonte:h.id,trecho:c.trecho});passadas.set(chave,anteriores);
   }
  }
 }
 const paralelos=[];
 for(const p of pecas){
  const vistos=new Set();
  for(const campo of [p.acao,p.copy,p.roteiro])for(const c of comandos(campo)){
   for(const anterior of passadas.get(JSON.stringify([c.canal,c.codigo]))||[]){
    const chave=JSON.stringify([anterior.fonte,c.canal,c.codigo]);
    if(vistos.has(chave))continue;
    vistos.add(chave);
    paralelos.push({...anterior,numero:p.numero,trechoDaPautaAtual:c.trecho,grau:'repetição material',campoConferido:'Chamada ao leitor',metodo:'Conferência de chamada por palavra e canal',
     comparacao:'As duas chamadas pedem a palavra “'+c.codigo+'” pelo mesmo canal ('+c.canal+').',sugestao:'Confira se o briefing prevê retomar essa chamada.'});
   }
  }
 }
 return paralelos;
}
module.exports={encontrarChamadas};
