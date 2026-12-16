const {ask,object,string}=require('../consulta-editorial.cjs');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const tokens=s=>new Set((norm(s).match(/[a-z0-9]{3,}/g)||[]).filter(x=>!['para','uma','das','dos','que','com','por','como','sobre','mais','sua','seu','este','esta','nas','nos','pelo','pela'].includes(x)));
const overlap=(a,b)=>[...a].filter(x=>b.has(x)).length;
const units=text=>[...new Intl.Segmenter('pt-BR',{granularity:'sentence'}).segment(String(text||''))].flatMap(x=>x.segment.split(/\n+/)).map(s=>s.trim()).filter(Boolean);
function sources(packet,brief,allowedTasks){
 const add=(id,type,title,text)=>({id,type,title,text:String(text||'').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mail]').replace(/\s+/g,' ').trim()});
 return [add('B','instrução da equipe','Pedido',brief),
 ...(packet.dropbox?.sources||[]).map((d,i)=>({...add('D'+(i+1),d.task?'briefing de tarefa':'documento',d.title,d.excerpt),task:d.task})),
 ...(packet.read_ai?.excerpts||[]).map(m=>add(m.key,'relato transcrito',m.title,m.text)),
 ...(allowedTasks||packet.ekyte?.tasks||[]).filter(t=>t.situation!==40).map(t=>add('T'+t.id,'cadastro de tarefa',t.title,t.title)),
 ...(packet.reportei?.id?(packet.reportei.sources||[]).flatMap(s=>(s.metrics||[]).map(([k,v])=>add('R'+packet.reportei.id,'métrica',s.platform,[s.platform,k,v,packet.reportei.start,packet.reportei.end].join(' · ')))):[])].filter(s=>s.text);
}
function select(refs,brief,limit=8){
 const query=tokens(brief);
 const seen=new Set();return refs.map((s,i)=>({s,i,score:overlap(query,tokens(s.title))*3+overlap(query,tokens(s.text))+(s.task&&brief.includes(String(s.task))?30:0)+(s.id.startsWith('T')&&brief.includes(s.id.slice(1))?15:0)+(s.type!=='métrica'&&s.title&&norm(brief).includes(norm(s.title.replace(/\.[^.]+$/,'')))?14:0)}))
 .filter(o=>o.score>0&&o.s.id!=='B').sort((a,b)=>b.score-a.score||a.i-b.i).filter(o=>{if(seen.has(o.s.id))return false;seen.add(o.s.id);return true}).slice(0,limit).map(o=>o.s);
}
const protectedTerms=[/\b(unic\w*|exclusiv\w*|primeir\w*|melhor\w*|lider\w*|rar[oa]s?)\b/,/\b(garant\w*|assegur\w*|comprov\w*)\b/,/\b(sel[oa]|certific\w*|premi\w*)\b/,/\b(aprov\w*|autoriz\w*)\b/];
function acceptable(claim,source,quote){
 if(require('./fidelidade.cjs').fidelity(quote,claim).length)return false;
 const c=norm(claim),q=norm(quote);
 if(!quote||!source.text.includes(quote)||!overlap(tokens(c),tokens(q)))return false;
 if(source.type==='cadastro de tarefa'&&[...tokens(c)].some(w=>!tokens(q).has(w)&&!['tarefa','pauta','titulo','projeto'].includes(w)))return false;
 const numbers=c.match(/\b\d+(?:[.,]\d+)?\b/g)||[];
 if(numbers.some(n=>!(q.match(/\b\d+(?:[.,]\d+)?\b/g)||[]).includes(n)))return false;
 for(const re of protectedTerms)if(re.test(c)&&(!re.test(q)||['relato transcrito','cadastro de tarefa','instrução da equipe','briefing de tarefa'].includes(source.type)))return false;
 if(source.id==='B'&&protectedTerms.some(re=>re.test(c)))return false;
 return true;
}
function inspect(fields,refs){
 const entries=Object.entries(fields).flatMap(([field,text])=>units(text).map(claim=>({field,claim})));
 if(!entries.length)return [];
 const spans=refs.flatMap(s=>units(s.text).map(quote=>({s,quote})));
 const results=[];
 for(let start=0;start<entries.length;start+=8){
  const batch=entries.slice(start,start+8),schema={},input={};
  const choices=batch.map(({claim},i)=>{
   const key='f'+(i+1),words=tokens(claim),seen=new Set();
   const options=spans.map(x=>({...x,score:overlap(words,tokens(x.quote))})).filter(x=>x.score&&acceptable(claim,x.s,x.quote)).sort((a,b)=>b.score-a.score).filter(x=>{if(seen.has(x.quote))return false;seen.add(x.quote);return true}).slice(0,5);
   const candidates=options.map((x,n)=>({opcao:'E'+(n+1),tipo:x.s.type,trecho:x.quote}));
   schema[key]={type:'string',enum:['insuficiente','editorial',...candidates.map(x=>x.opcao)]};
   input[key]={frase:claim,candidatos:candidates};return options;
  });
  const verdict=ask('Audite CADA frase integral em português. Escolha o trecho que sustenta tudo o que a frase diz, inclusive escopo, data, efeito e autoria. Menção de tema não basta. Um briefing de pauta sustenta a orientação editorial nele descrita, não execução ou resultado. Uma conversa prova o relato, não uma certificação. Se uma oração da frase extrapolar a prova, escolha insuficiente. Editorial só para título temático, pedido, pergunta aberta ou proposta sem premissa factual. Nunca use editorial para disfarçar fato. Retorne uma escolha por chave. '+JSON.stringify(input),object(schema));
  batch.forEach((entry,i)=>{
   const answer=verdict['f'+(i+1)],hit=/^E\d+$/.test(answer)&&choices[i][Number(answer.slice(1))-1];
   if(entry.field==='titulo'&&/^(?:legenda|copy|roteiro) (?:de|para) /i.test(entry.claim)&&!protectedTerms.some(re=>re.test(norm(entry.claim))))results.push({...entry,status:'editorial'});
   else if(hit)results.push({...entry,status:'sustentada',id:hit.s.id,quote:hit.quote});
   else{
    const c=norm(entry.claim);
    const editorial=answer==='editorial'&&!protectedTerms.some(re=>re.test(c))&&!/\d+%|\b(e|sao|foi|foram|oferece|possui|conquistou|recebeu|reduz|aumenta|exige|temos|somos)\b/.test(c)&&(/\?$/.test(c)||/^(consulte|veja|confira|converse|pense|observe|compare|imagine|salve|registre|revise|criar|usar|crie|use|card|tela|cena|proposta|sugestao|imagem|texto|mostrar|ilustrar)\b/.test(c)||entry.field==='titulo');
    results.push({...entry,status:editorial?'editorial':'pendente'});
   }
  });
 }
 return results;
}
function ids(checks){return [...new Set(checks.filter(x=>x.status==='sustentada').map(x=>x.id))]}
function fromTaskBrief(evidence,request){
 const doc=evidence.find(s=>s.task&&request.includes(String(s.task)));
 if(!doc)return null;
 const theme=doc.text.match(/(?:^|\s)Tema:\s*([^?!.]{8,180}\?)\s*(?:Post|Legenda|Copy):/i);
 const statement=doc.text.match(/(?:mostrando|explicando|destacando|esclarecendo) que\s+([^.!?]{16,250}[.!?])/i);
 if(!theme||!statement)return null;
 const opening=theme[1],body=statement[1][0].toLocaleUpperCase('pt-BR')+statement[1].slice(1);
 if(!acceptable(opening,doc,theme[1])||!acceptable(body,doc,statement[1])||protectedTerms.some(re=>re.test(norm(opening+' '+body))))return null;
 const fields={titulo:opening,abertura:opening,corpo:body,final:''};
 return {fields,checks:Object.entries(fields).filter(([,v])=>v).map(([field,claim])=>({field,claim,status:'sustentada',id:doc.id,quote:field==='corpo'?statement[1]:theme[1]}))};
}
module.exports={sources,select,inspect,ids,acceptable,units,fromTaskBrief};
