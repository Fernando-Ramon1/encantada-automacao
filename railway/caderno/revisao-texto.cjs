const corruption = /\uFFFD|[\u0000-\u0008\u000B\u000C\u000E-\u001F]|(?:Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]|â€[™œ“”¦]|ðŸ|├[ºíú])/u;
function calendarFirst(text, required) {
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex((line,i)=>/^\s*\|/.test(line) && /\b(data|dia|semana)\b/i.test(line) &&
    /pauta|tema|peça|formato|título|canal/i.test(line) && /^\s*\|\s*:?-{3,}/.test(lines[i+1]||'') && /^\s*\|/.test(lines[i+2]||''));
  if(index < 0) return required ? null : text;
  if(index === 0) return text;
  let end=index+2;
  while(end<lines.length && /^\s*\|/.test(lines[end])) end++;
  const before=lines.slice(0,index);
  while(before.length && (!before.at(-1).trim()||/^(?:[#*\s]*)calendário(?: editorial| proposto| mensal)?[\s:*]*$/i.test(before.at(-1))))before.pop();
  return [lines.slice(index,end).join('\n'),before.join('\n').trim(),lines.slice(end).join('\n').trim()].filter(Boolean).join('\n\n');
}
module.exports={corruption,calendarFirst};
