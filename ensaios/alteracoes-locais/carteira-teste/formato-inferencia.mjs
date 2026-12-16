export function limiteDeSaida(schema,entrada){
 const campos=schema.properties||{};
 if(campos.pecas||campos.grupos)return 6000;
 const pautas=Object.keys(campos.calendario?.properties||{}).length;
 if(!pautas)return 2000;
 const base=Math.max(2000,pautas*270);
 const cabecalho=campos.estrategia||campos.leituraReportei||campos.pendencias;
 return cabecalho?base+Math.min(700,Math.max(0,32768-entrada-600-base)):base;
}
export function formato(s){
 if(s.enum)return s.enum.length<=8?s.enum:{tipo:s.type,opcoes:s.enum.length,primeira:s.enum[0],ultima:s.enum.at(-1)};
 if(s.type==='object'){
  const entries=Object.entries(s.properties);
  const mes=entries.length>3&&entries.every(([k])=>/^pauta\d+$/.test(k));
  if(mes&&entries.every(([,p])=>p.type==='object')){
   const comuns={},porPauta={};
   const campos=new Set(entries.flatMap(([,p])=>Object.keys(p.properties)));
   for(const campo of campos){
    const grupos=new Map();
    for(const [chave,pauta] of entries){
     const definicao=pauta.properties[campo];
     if(!definicao)continue;
     const id=JSON.stringify(definicao);
     if(!grupos.has(id))grupos.set(id,{pautas:[],formato:campo==='data'&&definicao.enum?definicao.enum:formato(definicao)});
     grupos.get(id).pautas.push(chave);
    }
    const primeiro=grupos.values().next().value;
    if(grupos.size===1&&primeiro.pautas.length===entries.length)comuns[campo]=primeiro.formato;
    else porPauta[campo]=[...grupos.values()];
   }
   return {campos:entries.map(([k])=>k),cadaPauta:comuns,...(Object.keys(porPauta).length?{porPauta}:{}),datas:'Use a semana e o mês pedidos no briefing.'};
  }
  const camposDePassagens=entries.every(([k])=>/^u\d+$/.test(k))||entries.every(([k])=>/^P\d+$/.test(k));
  if(entries.length>1&&camposDePassagens){
   const original=JSON.stringify(entries[0][1]);
   if(entries.every(([,v])=>JSON.stringify(v)===original))return {chaves:entries.map(([k])=>k),formatoDeCadaResposta:formato(entries[0][1])};
  }
  return Object.fromEntries(entries.map(([k,v])=>[k,formato(v)]));
 }
 if(s.type==='array')return {lista:formato(s.items),min:s.minItems,max:s.maxItems};
 return s.type;
}
