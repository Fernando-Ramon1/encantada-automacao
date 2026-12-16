const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function razaoDeCusto(texto){
 const t=fold(texto);
 const n=/\b(?:custa|custam|custou|custara|custar|(?:custo|preco) (?:e|foi|sera))\s+(?:(ate|pelo menos|cerca de)\s+)?(\d+(?:[.,]\d+)?|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) vezes (mais|menos|maior|menor)\b/u.exec(t);
 if(n){
  const prefixo=t.slice(0,n.index).split(/[.!?;\n]/u).at(-1).trimStart();
  const fim=t.slice(n.index+n[0].length).match(/[.!?;\n]/u)?.[0];
  if(/\b(?:confir\w*|verifi\w*|investig\w*)\s+se\b/u.test(prefixo)||fim==='?'&&!/^(?:por que|como explicar)\b/u.test(prefixo))return;
  const numero={duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10}[n[2]]||Number(n[2].replace(',','.'));
  const modalidade=/\b(?:pode|podem|poderia|poderiam)\s+$/u;
  const polaridade=/\bnao\s*$/u.test(prefixo.replace(modalidade,''))?'negado ':'';
  return polaridade+(modalidade.test(prefixo)?'possível ':'')+(n[1]?n[1]+' ':'')+(['menos','menor'].includes(n[3])?'-':'+')+numero;
 }
}
function perdeuCondicao(fonte,frase){
 const previsao=/\b(?:quando|se)\s+(?:previst[oa]s?|(?:for(?:em)?\s+)?(?:necessari[oa]s?|aplicav(?:el|eis)|exigid[oa]s?|previst[oa]s?))\b/;
 const preservou=/\b(?:quando|se|caso)\b[^.!?]{0,60}\b(?:preve\w*|previ\w*|exig\w*|necess\w*|aplic\w*|pedir|solicit\w*|determina\w*)\b|\b(?:nas? obras?|nos? projetos?|nos? casos?) (?:em )?que (?:o exigem|preveem|exigem|exijam|pedem)\b/;
 const c=fold(frase);
 if(preservou.test(c))return false;
 const palavras=t=>new Set(t.match(/[a-z]{5,}/g)||[]);
 const termos=palavras(c);
 return fold(fonte).split(/[.!?;\n]+/).some(t=>{
  if(!previsao.test(t))return false;
  const depois=t.slice(t.search(previsao));
  const sujeito=depois.match(/^[^,]{0,90},\s*(?:o|a|os|as)\s+([a-z]{3,})\b[^,]{0,45}?\s+(?:e|sao|deve|devem|pode|podem)\b/);
  if(sujeito&&!termos.has(sujeito[1]))return false;
  const comuns=[...palavras(t.replace(previsao,''))].filter(p=>termos.has(p)&&!['antes','depois','sobre','quando','ainda','mesmo','todas','todos','previsto','especialmente'].includes(p));
  return comuns.length>=2;
 });
}
function apresentaPrevisaoComoRealizada(fonte,frase){
 const data=/\b(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de \d{4}\b/gu;
 const datasPrevistas=new Set();
 const previsao=/\b(?:previsao|previst[oa]|estimad[oa]|estimativa|programad[oa])\b/u;
 function qualificadas(texto){
  return [...fold(texto).matchAll(data)].filter(m=>{
   const antes=m.input.slice(0,m.index).split(/[.;!?\n]|\s[-–]\s(?=[A-Z])/iu).at(-1);
   const depois=m.input.slice(m.index+m[0].length);
   return previsao.test(antes.slice(-65))||/^\s*\(\s*(?:previsao|estimativa|previst[ao])\s*\)/u.test(depois);
  }).map(m=>m[0]);
 }
 for(const d of qualificadas(fonte))datasPrevistas.add(d);
 // "Foi concluída conforme previsão" afirma que a previsão se concretizou.
 const qualificacao=new Set(qualificadas(fold(frase).replace(/\b(?:conforme|segundo|de acordo com) (?:a )?previsao\b/gu,'')));
 return /\b(?:foi|foram|ocorreu|terminou|conclui[du]|encerrou|finalizad|executad|realizad)\w*/u.test(fold(frase))&&[...fold(frase).matchAll(data)].some(m=>datasPrevistas.has(m[0])&&!qualificacao.has(m[0]));
}
function garantiaSemResultadoDocumentado(source,copy){
 const s=fold(source),c=fold(copy);
 const promete=/\b(?:garantir|garante[m]?|garantindo|assegurar|assegura[m]?|assegurando)\b/u;
 const resultados=[/\bdurabilidade\b|\bvida util (?:longa|prolongada|maior)\b/u,/\bmanutencao (?:continua|ininterrupta|permanente)\b/u];
 const promessas=texto=>texto.split(/[.!?;\n]+/u).flatMap(oracao=>{
  const verbo=promete.exec(oracao);
  return verbo&&!/\b(?:nao|sem)\s+(?:poder\s+)?$/u.test(oracao.slice(0,verbo.index))?[oracao.slice(verbo.index)]:[];
 });
 const garantidos=promessas(c);
 return resultados.some(r=>garantidos.some(t=>r.test(t))&&!promessas(s).some(t=>r.test(t)));
}
function tornouContagemExata(fonte,frase){
 const numeros={dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10};
 const contagens=texto=>[...fold(texto).matchAll(/(?<![\w.,])([0-9]+|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(colaboradores?|pessoas?|funcionari[oa]s?|profissionais|participantes?|anos?|meses|dias?|horas?)\b/gu)].map(m=>{
  const antes=m.input.slice(0,m.index).split(/[.!?;\n]/u).at(-1);
  const fim=m.input.slice(m.index+m[0].length).match(/[.!?;\n]/u)?.[0];
  const perguntaAberta=fim==='?'&&(/\b(?:conferir|verificar|confirmar|saber) se\b/u.test(antes)||!/\b(?:por que|quando|como|onde|quais?|sabendo que|ja que)\b/u.test(antes));
  return {chave:(numeros[m[1]]??m[1])+' '+m[2],perguntaAberta,aproximada:/\b(?:cerca de|por volta de|em torno de|aproximadamente|aproximad[oa]s?|uns|umas)\s*$/u.test(antes)};
 });
 const fonteMedidas=contagens(fonte);
 return contagens(frase).some(c=>!c.perguntaAberta&&!c.aproximada&&fonteMedidas.some(m=>m.chave===c.chave&&m.aproximada)&&!fonteMedidas.some(m=>m.chave===c.chave&&!m.aproximada&&!m.perguntaAberta));
}
function fidelity(source,copy){
 const s=fold(source),c=fold(copy),issues=[];
 if(tornouContagemExata(source,copy))issues.push('A fonte registra uma quantidade aproximada. Preserve essa ressalva ou cite um registro que sustente a quantidade indicada.');
 const custo=razaoDeCusto(copy);
 if(custo){
  const fonte=razaoDeCusto(source);
  if(fonte!==custo&&!(custo.startsWith('possível ')&&fonte===custo.slice('possível '.length)))issues.push('A comparação de custos precisa de uma fonte para a proporção apresentada.');
 }
 // Uma consequência típica no presente não documenta um episódio passado.
 const efeitos=[['custa','custou'],['causa','causou'],['provoca','provocou'],['gera','gerou']];
 const verbo=(texto,palavra)=>new RegExp('\\b'+palavra+'\\b','u').test(texto);
 const evidenciaDeEpisodio=/\b(?:aconteceu|ocorreu|houve|foi registrad[oa]|foram registrad[oa]s|resultou em)\b/u;
 if(!evidenciaDeEpisodio.test(s)&&efeitos.some(([geral,passado])=>verbo(s,geral)&&verbo(c,passado)&&!verbo(s,passado))){
  issues.push('A fonte descreve uma consequência em termos gerais. Para narrar o episódio no passado, cite um registro do que de fato aconteceu.');
 }
 const causaExclusiva=/\b(?:so|somente|apenas) (?:ocorre|acontece|se verifica) (?:quando|se)\b/u;
 if(causaExclusiva.test(c)&&!causaExclusiva.test(s)&&!/\b(?:unica causa|exclusivamente quando|unicamente quando)\b/u.test(s)){
  issues.push('Atribuir uma consequência a uma causa exclusiva exige que a fonte também estabeleça essa condição.');
 }
 if(garantiaSemResultadoDocumentado(s,c))issues.push('A fonte precisa sustentar o resultado específico atribuído à intervenção. Confira o que se garante ou descreva somente o serviço documentado.');
 const atribuicao=c.match(/\b(?:documentad[oa]s?|registrad[oa]s?) (?:n[oa]s?|em)\s+(?:(?:um|uma|os|as)\s+)?(?:contratos?|relatorios?(?: tecnicos?)?|laudos?|atas?)(?:\s+e\s+(?:n[oa]s?\s+)?(?:contratos?|relatorios?(?: tecnicos?)?|laudos?|atas?))?\b/u);
 if(atribuicao){
  const documentos=atribuicao[0].match(/\b(?:contrato|relatorio|laudo|ata)s?\b/gu)||[];
  if(documentos.some(d=>!new RegExp('\\b'+d.replace(/s$/u,'')+'s?\\b','u').test(s)))issues.push('O trecho atribui o fato a um documento específico. Confira a origem indicada ou omita essa atribuição.');
 }
 if(apresentaPrevisaoComoRealizada(s,c))issues.push('A data aparece na fonte como previsão. Preserve essa condição ou retire a data da afirmação de execução.');
 if(perdeuCondicao(s,c))issues.push('A fonte condiciona esta operação ao que estiver previsto ou for necessário. A frase precisa preservar essa condição.');
 if(/vistoria|verific|inspec|confer/.test(s)&&/premissas? definidas? em projeto/.test(s)){
  const checksAgainstProject=c.split(/[.!?;\n]+/).some(sentence=>
   /verific|confer|avali|compar|chec|inspec/.test(sentence)&&/projeto/.test(sentence)&&
   /\bse\b|conforme|em relacao|de acordo|com (?:o|as|os)|correspond|compativ|atend/.test(sentence));
  if(!checksAgainstProject)issues.push('Ligue a ação concreta ao critério do projeto na mesma frase. Uma declaração genérica de finalidade não informa o que se confere.');
 }
 if(/verifica|vistoria|avalia|inspec|confer|acompanha|audita/.test(s)&&/\b(atendemos|cumprimos|garantimos|garantindo|asseguramos|assegurando|garante|assegura|garantem|asseguram|comprovamos|certificamos)\b/.test(c))issues.push('Uma verificação virou afirmação de resultado. Mantenha a relação de verificação com o critério.');
 if(/normativ|normas?\b/.test(s)&&/projeto/.test(s)&&/e\s*\/\s*ou|\bou\b/.test(s)){
  const norm='\\b(?:normas?|normativ\\w*)\\b',project='\\bprojetos?\\b',choice='.{0,110}\\bou\\b.{0,110}',both='.{0,110}\\bou\\b.{0,22}\\bamb[ao]s\\b';
  const alternatives=new RegExp(norm+choice+project+'|'+project+choice+norm+'|(?:'+norm+'.{0,110}'+project+'|'+project+'.{0,110}'+norm+')'+both);
  if(!alternatives.test(c))issues.push('Explicite as duas origens alternativas dos critérios. Preserve a relação entre norma e projeto.');
 }
 if(/acompanhamento.{0,200}para validacao/.test(s)&&(!/acompanha/.test(c)||/\b(validamos|certificamos|aprovamos|validando)\b/.test(c)))issues.push('Preserve o papel de acompanhamento e a finalidade documentada.');
 if(/rigorosamente/.test(c)&&!/rigorosamente/.test(s))issues.push('Retire o intensificador sem suporte.');
 if(/vistoria|verifica|inspec/.test(s)&&/para (?:garantir|assegurar)/.test(c))issues.push('Diga o que a vistoria confere em relação ao critério, sem prometer cumprimento.');
 return issues;
}
function repetitions(paragraphs){
 const seen=new Set(),afterContext=new Set(),repeated=new Set();
 for(const [key,value] of Object.entries(paragraphs)){
  const words=fold(value).replace(/\b(?:nesta|nessa)\b/g,'nesta').match(/[a-z]+/g)||[];
  const start=words.slice(0,2).join(' ');
  if(words.length<4)continue;
  if(seen.has(start))repeated.add(key);
  seen.add(start);
  const tail=fold(value).match(/^(?:na|no|nas|nos|durante|em)\s+[^,.!?]{1,55},\s+([^,.!?]+)/)?.[1];
  if(tail){
   const subject=tail.match(/^(?:a|o|as|os)\s+[a-z-]+\b/)?.[0];
   if(subject&&afterContext.has(subject))repeated.add(key);
   if(subject)afterContext.add(subject);
  }
 }
 return repeated;
}
module.exports={fidelity,repetitions,perdeuCondicao,apresentaPrevisaoComoRealizada,garantiaSemResultadoDocumentado,razaoDeCusto,tornouContagemExata};
