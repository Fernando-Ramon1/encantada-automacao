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
export function conferirExportacao(meta,quadros,segundos){
 const videos=meta.streams.filter(s=>s.codec_type==='video'),v=videos[0];
 const duracao=Number(meta.format?.duration);
 if(videos.length!==1||v.codec_name!=='h264'||v.width!==720||v.height!==1280||
    Number(v.nb_frames)!==quadros||!Number.isFinite(duracao)||Math.abs(duracao-segundos)>=1/24){
  throw Error('O MP4 exportado diverge do formato, da duração ou dos quadros previstos para a montagem.');
 }
 return {segundos:duracao,quadros:Number(v.nb_frames),largura:v.width,altura:v.height,
  trilhasDeAudio:meta.streams.filter(s=>s.codec_type==='audio').length};
}
