// A proposta de produzir um material pode seguir. O uso de um material já
// existente precisa de uma passagem que identifique o insumo e sua origem.
const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function insumosDaProposta(pauta){
 const itens=[];
 for(const frase of [pauta.titulo||'',pauta.acao||''].flatMap(s=>s.normalize('NFC').split(/[.!?;\n]+/u))){
  const t=normal(frase);
  const base=/\b(?:com base em|basead[oa]s? (?:em|n[oa]s?)|a partir de|usando|utilizando|com apoio de|(?:apresentar|mostrar|publicar|citar|divulgar|revisar|analisar|consultar)\s+(?=(?:os |as )?(?:feedbacks?|depoimentos?|relatos?|experiencias?|metricas?|indicadores?)\b))\s*/u.exec(t);
  if(base){
   const inicio=t.slice(0,base.index);
   const condicional=/\b(?:se houver|caso haja|se disponiveis|se disponivel)(?:\s+(?:esses |estes |os )?(?:materiais|registros|insumos)(?:\s+disponiveis)?)?\s*,?\s*$/u.test(inicio);
   if(!condicional){
    const trecho=t.slice(base.index+base[0].length).split(/,|\bpara\b/u)[0];
    const relato=/\b(?:feedbacks?|depoimentos?|relatos?)\s+(?:(?:reais\s+)?(?:de|dos?|das?)\s+(pacientes|clientes|participantes|visitantes)\b|reais\b)/u.exec(trecho);
    const literal=m=>frase.slice(t.indexOf(m[0],base.index),t.indexOf(m[0],base.index)+m[0].length);
    if(relato)itens.push({tipo:'relatos',publico:relato[1],descricao:literal(relato),frase});
    const experiencia=/\bexperiencias? (?:reais? |documentadas? |registradas? )?(?:de|dos?|das?) ((?:profissionais|especialistas|colaboradores|pacientes|clientes)(?: d[oa]s? [\p{L}]+)?)/u.exec(trecho);
    if(experiencia)itens.push({tipo:'experiencia',agente:experiencia[1],descricao:literal(experiencia),frase});
    const metrica=/\b(?:metricas?|indicadores?)\s+de\s+(?:(?!(?:e|disponiveis|existentes)\b)[a-z]+\s+){0,3}(?!(?:e|disponiveis|existentes)\b)[a-z]+/u.exec(trecho);
    if(metrica)itens.push({tipo:'indicador',descricao:literal(metrica),frase});
   }
  }
  const agente='(?:profissionais|especialistas|colaboradores|(?:uma |a )?equipe) d[oa]s? [\\p{L}]+';
  const autor=new RegExp('\\b(?:desenvolvid[oa]s?|elaborad[oa]s?|produzid[oa]s?|criad[oa]s?) por ('+agente+')|\\b('+agente+') (?:criou|criaram|desenvolveu|desenvolveram|produziu|produziram|elaborou|elaboraram)\\b','u').exec(t);
  if(autor&&!/\b(?:a serem|a ser|serao|sera|se forem|se for|caso sejam|caso seja|confirmar se|verificar se)\s*$/u.test(t.slice(0,autor.index)))
   itens.push({tipo:'autoria',agente:autor[1]||autor[2],descricao:frase.slice(autor.index,autor.index+autor[0].length),frase});
 }
 return itens;
}
function provaDoInsumo(insumo,fonte,trecho){
 if(!fonte?.texto||!trecho?.trim()||!fonte.texto.includes(trecho)||trecho.trim().length<12)return false;
 const t=normal(trecho);
 if(/\b(?:a confirmar|sem registro|nao (?:ha|temos|existe[m]?|recebemos|foram|foi|forneceu|desenvolv\w*|avaliou|disse|relatou)|precisamos|solicitar|se houver|a serem|a ser|serao|sera)\b/u.test(t))return false;
 if(insumo.tipo==='indicador')return t.includes(normal(insumo.descricao).replace(/^(?:metricas?|indicadores?) de /u,''))&&/\d/u.test(t);
 if(insumo.tipo==='experiencia')return t.includes(insumo.agente)&&/\b(?:relataram|relatou|descreveram|descreveu|contaram|contou|compartilharam|compartilhou)\b/u.test(t);
 if(insumo.tipo==='relatos'){
  const publico=insumo.publico?.replace(/s$/u,'');
  return (!publico||new RegExp('\\b'+publico+'s?\\b','u').test(t))&&(/\b(?:relatou|disse|avaliou|(?:relatos?|feedbacks?|depoimentos?)\b[^.!?]{0,55}\b(?:registrad[oa]s?|recebid[oa]s?))\b/u.test(t)||Boolean(publico&&/[“”"]/u.test(t)));
 }
 const material=/\b(?:exercicios?|sequencia|guia|roteiro|video|estudo|manual|cartilha|protocolo)\b/gu;
 return t.includes(insumo.agente)&&/\b(?:criou|criaram|criad[oa]s?|elaborou|elaboraram|elaborad[oa]s?|desenvolveu|desenvolveram|desenvolvid[oa]s?|produziu|produziram|produzid[oa]s?)\b/u.test(t)&&[...normal(insumo.frase).matchAll(material)].some(m=>t.includes(m[0]));
}
module.exports={insumosDaProposta,provaDoInsumo};
