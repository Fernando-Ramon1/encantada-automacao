export function distribuirFotos(duracoes,quantidade,alinhar){
 const total=duracoes.reduce((s,d)=>s+d*24,0);
 if(!Number.isInteger(quantidade)||quantidade<1||!Number.isSafeInteger(total)||total<quantidade)throw Error('Quantidade de fotos incompatível com a duração disponível.');
 const dividir=(quadros,n)=>Array.from({length:n},(_,i)=>Math.floor((i+1)*quadros/n)-Math.floor(i*quadros/n));
 if(!alinhar||quantidade<duracoes.length){
  const quadros=dividir(total,quantidade);
  let fimLegenda=0;
  const grupos=duracoes.map(segundos=>{
   const inicioLegenda=fimLegenda;
   fimLegenda+=segundos*24;
   let fimFoto=0;
   return quadros.flatMap((n,i)=>{
    const inicioFoto=fimFoto;fimFoto+=n;
    return inicioFoto<fimLegenda&&fimFoto>inicioLegenda?[i]:[];
   });
  });
  return {quadros,grupos};
 }
 const grupos=[],quadros=[];
 for(const [i,duracao] of duracoes.entries()){
  const inicio=Math.floor(i*quantidade/duracoes.length),fim=Math.floor((i+1)*quantidade/duracoes.length);
  const trecho=dividir(duracao*24,fim-inicio);
  if(trecho.some(q=>q<1))throw Error('Há fotos demais para a duração da cena.');
  grupos.push(trecho.map((_,j)=>inicio+j));
  quadros.push(...trecho);
 }
 return {quadros,grupos};
}
