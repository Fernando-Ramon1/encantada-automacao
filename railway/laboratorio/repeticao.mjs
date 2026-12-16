// Somente chamadas diretas ao leitor. Nomes do projeto e termos do briefing
// podem aparecer em mais de uma tela.
const chamada=/^(?:(?:agora|depois|então|em seguida)\s*,?\s+)?(veja|vejam|observe|observem|olhe|olhem|confira|confiram|conheça|conheçam|descubra|descubram|explore|explorem|acompanhe|acompanhem|repare|reparem|perceba|percebam|visite|visitem|imagine|imaginem)\b/iu;
export function repeticoes(linhas){
 const anterior=new Map(),faltas=[];
 for(const [indice,texto] of linhas.entries()){
  const trechos=texto.normalize('NFC').split(/[:;.!?—–]|,\s+/u);
  const chamadas=new Set(trechos.map(t=>t.trim().match(chamada)?.[1]?.toLocaleLowerCase('pt-BR')).filter(Boolean));
  for(const verbo of chamadas){
   if(anterior.has(verbo)){
    const origem=anterior.get(verbo);
    faltas.push({tipo:'chamada repetida',tela:indice+1,origem,verbo,requisito:'Variar a chamada ao leitor',situacao:'pendente',trecho:texto,motivo:'A chamada “'+verbo+'” aparece nas telas '+origem+' e '+(indice+1)+'.'});
   }else anterior.set(verbo,indice+1);
  }
 }
 return faltas;
}
