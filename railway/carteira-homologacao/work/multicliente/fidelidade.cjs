const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function fidelity(source,copy){
 const s=fold(source),c=fold(copy),issues=[];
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
module.exports={fidelity,repetitions};
