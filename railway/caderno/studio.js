const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const value=id=>$(id).value.trim();
let state,selected,original,renderKey='';
const find=id=>state.events.find(e=>e.id===id);
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const option=(v,label)=>new Option(label,v);
function opts(id,rows,empty){const el=$(id),old=el.value;el.replaceChildren(...(empty?[option('',empty)]:[]),...rows.map(([key,label])=>option(key,label)));if([...el.options].some(o=>o.value===old))el.value=old}
async function api(route,data){const r=await fetch(route,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});if(!r.ok)throw Error((await r.json()).error||'Falha de conexão');return r.json()}
async function refresh(force=false){state=await api('/api/state');const key=JSON.stringify([state.events.map(e=>e.id),state.jobs]);if(force||key!==renderKey){renderKey=key;tasks();render()}}
function plans(){return state.events.filter(e=>e.type==='plan'&&e.test===$('test').checked)}
function allTasks(){return [...state.base.tasks,...plans().filter(p=>p.task<0).map(p=>({id:p.task,title:'Planejamento · '+p.period,creator:p.author,phase:'Rascunho no piloto',date:p.period+'-01',brief:p.text}))]}
function tasks(){const q=norm(value('search')).split(/\W+/).filter(w=>w.length>2&&!['volta','post','pauta','sobre','naquele','naquela','quero','retomar','uma','para','qual','tem','troca','final','pergunta'].includes(w));const ranked=allTasks().map(t=>[t,q.filter(w=>norm(t.title+' '+t.id).includes(w)).length]).filter(x=>!q.length||x[1]>0).sort((a,b)=>b[1]-a[1]);opts('task',ranked.map(x=>x[0]).map(t=>[String(t.id),t.title+' · #'+t.id]));}
function active(r){return r.type==='adopt'&&!state.events.some(x=>x.type==='retire'&&x.parent===r.id)}
function matches(r,t){return (!r.targets.length||r.targets.includes(t.id))&&(!r.until||r.until>=t.date.slice(0,10))}
function detail(title,content){return '<details><summary>'+esc(title)+'</summary>'+content+'</details>'}
function render(){selected=allTasks().find(t=>t.id===Number(value('task')));const test=$('test').checked,channel=value('channel');const events=state.events.filter(e=>e.test===test);const local=events.filter(e=>e.task===selected?.id&&e.channel===channel);
 $('reportImport').hidden=state.author!=='fernando';
 showReportPeriod();
 const months=new Map([[10965299,'2026-12'],...plans().map(p=>[p.task,p.period])]);
 $('planList').replaceChildren(...Array.from(months).sort((a,b)=>b[1].localeCompare(a[1])).map(([id,period])=>{const b=document.createElement('button');b.textContent=monthName(period);b.onclick=()=>openPlan(id,period);return b}));
 $('brief').textContent=selected?[selected.creator,selected.phase,selected.brief].join('\n\n'):'Nenhuma pauta encontrada';
 $('sources').innerHTML=state.base.sources.map(s=>detail(s.name,'<a href="'+esc(s.url)+'">Dropbox</a> · '+esc(s.version)+'<pre>'+esc(s.body)+'</pre>')).join('');
 if(channel==='Planejamento mensal'&&state.base.planningGuide){
  const guide=state.base.planningGuide;
  $('sources').insertAdjacentHTML('beforeend',detail('Como este planejamento é preparado', '<p>'+esc(guide.status)+'</p><ol>'+guide.processo.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ol><small>Versão '+esc(guide.versao)+'</small>'));
 }
 opts('parent',local.filter(e=>['draft','revision','import'].includes(e.type)).reverse().map(e=>[e.id,e.at+' · '+e.author]),'Iniciar sem versão');
 if(!value('parent') && $('parent').options.length>1) $('parent').selectedIndex=1;
 $('demo').hidden=!test; $('month').disabled=$('piece').disabled=false;
 opts('opinion',local.filter(e=>e.type==='review').map(e=>[e.id,e.text.slice(0,120)]),'Escolher parecer');
 showOriginal();
 $('contextRules').textContent='Orientações vigentes aplicáveis: '+(selected?events.filter(r=>active(r)&&matches(r,selected)&&(!r.ruleChannel||r.ruleChannel===channel)).map(r=>r.text).join(' • '):'') || '';
 $('jobs').innerHTML=local.filter(e=>['request','derive'].includes(e.type)).map(e=>{const j=state.jobs.find(j=>j.id===e.id);return detail((j?.state||'')+' · '+e.text.slice(0,75),'<pre>'+esc(e.text)+'</pre>'+(['falhou','falha no Reportei','revisão de texto necessária'].includes(j?.state)?'<button data-retry="'+esc(e.id)+'">Tentar novamente</button>':''))}).join('');
 $('knowledge').innerHTML=events.filter(e=>['candidate','adopt','retire'].includes(e.type)).map(e=>detail(({candidate:'Candidata',adopt:'Adotada',retire:'Encerrada'})[e.type]+' · '+e.text.slice(0,100),'<pre>'+esc(JSON.stringify(e,null,2))+'</pre><p>Pautas no alcance declarado: '+esc(state.base.tasks.filter(t=>matches(e,t)).map(t=>t.title).join(' / '))+'</p>'+(!events.some(x=>x.parent===e.id)&&e.type!=='retire'?'<button data-decision="'+esc(e.id)+'">'+(e.type==='candidate'?'Adotar':'Encerrar vigência')+'</button>':''))).join('');
 $('history').innerHTML=local.slice().reverse().map(e=>detail((e.test?'Ensaio · ':'')+e.at+' · '+e.type+' · '+e.author,(e.type==='revision'?storedDiff(e):'<pre>'+esc(e.text)+'</pre>')+(e.dependency?'<p>Antes de julgar, consulte '+esc(e.dependency)+'</p>':'')+detail('Origem e contexto integral','<pre>'+esc(JSON.stringify(e,null,2))+'</pre>'))).join('');
}
function renderPlan(source){
 const lines=source.split(/\r?\n/), blocks=[];
 const inline=text=>esc(text).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>');
 const cells=line=>line.trim().slice(1,-1).split('|').map(cell=>cell.trim());
 const row=line=>/^\s*\|.*\|\s*$/.test(line||'');
 const tableAt=i=>row(lines[i])&&row(lines[i+1])&&cells(lines[i+1]).every(c=>/^:?-{3,}:?$/.test(c));
 for(let i=0;i<lines.length;){
  if(!lines[i].trim()){i++;continue}
  if(tableAt(i)){
   const heads=cells(lines[i]);i+=2;
   const rows=[];
   while(row(lines[i]))rows.push('<tr>'+cells(lines[i++]).map(c=>'<td>'+inline(c)+'</td>').join('')+'</tr>');
   blocks.push('<div class="planning-table" tabindex="0" role="region" aria-label="Tabela do planejamento"><table><thead><tr>'+heads.map(c=>'<th scope="col">'+inline(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>');continue
  }
  const quote=/^>/.test(lines[i]), body=[];
  while(i<lines.length&&lines[i].trim()&&!tableAt(i)&&/^>/.test(lines[i])===quote)body.push(quote?lines[i++].replace(/^> ?/,''):lines[i++]);
  const tag=quote?'blockquote':'p';
  blocks.push('<'+tag+'>'+inline(body.join('\n'))+'</'+tag+'>')
 }
 return blocks.join('')
}
function showOriginal(){const p=find(value('parent'));const ctx=p?.context;const audit=ctx?.ideaReview;$('editorialAudit').hidden=!audit;
 if(audit){const d=ctx.dropboxLookup;
 $('auditText').innerHTML='<p>Buscas: '+esc(d.queries.join(' · '))+'</p>'+d.sources.map(s=>detail(s.title,esc(s.path)+' · revisão '+esc(s.rev)+'<pre>'+esc(s.passages.map(p=>'Linha '+p.line+' — '+p.text).join('\n'))+'</pre>')).join('')+
 '<p>'+esc(d.status)+' · '+audit.after.ideas.length+' pautas examinadas.</p>'+detail('Parecer da primeira leitura','<pre>'+esc(JSON.stringify(audit.before,null,2))+'</pre>')+
 (audit.original?detail('Texto integral antes do ajuste automático','<pre>'+esc(audit.original)+'</pre>'):'')+
 (audit.after.mesesExaminados?.length?'<p>Meses anteriores conferidos: '+esc(audit.after.mesesExaminados.join(', '))+'</p>'+detail('Comparação da abertura',esc(audit.after.abertura))+(audit.after.historico||[]).map(h=>detail('Pauta '+h.pauta+' · conferir com '+h.mes,esc(h.referencia)+' — '+esc(h.motivo)+' '+esc(h.ajuste))).join(''):'')+ '<p>'+esc(audit.after.parecer)+'</p>'+audit.after.sobreposicoes.map(g=>detail('Conferir pautas '+g.pautas.join(' e '),esc(g.motivo)+' '+esc(g.ajuste))).join('');}
 $('auditReal').hidden=!p||value('channel')!=='Planejamento mensal';const ar=ctx?.operationalArchive;
 if(ar&&audit?.after?.documental){const sources=new Map(ar.sources.map(s=>[s.id,s]));
 const row=i=>esc(i.month+' · '+i.title)+' — '+esc(sources.get(i.source)?.title)+' (linha '+i.line+') · '+(i.matches.length?i.matches.map(t=>esc('#'+t.id+' '+t.title+' · projeto '+t.project+(t.projectInSource&&t.projectInSource!==t.project?' (no espelho: '+t.projectInSource+')':'')+' · '+t.why+' · '+({10:'ativa',20:'pausada',30:'concluída',40:'cancelada'}[t.state]||t.state))).join(' / '):'sem vínculo comprovado');
 $('auditText').insertAdjacentHTML('beforeend','<h3>Planejamentos reais e tarefas conferidas</h3><p>'+esc(ar.scope)+'</p>'+audit.after.documental.pautas.map(p=>detail('Pauta '+p.numero+' · '+p.decisao,p.paralelos.map(h=>{const i=ar.items.find(i=>i.key===h.key);return '<p>'+esc(h.grau)+' — '+row(i)+'</p><blockquote>'+esc(h.trecho)+'</blockquote><p>'+esc(h.comparacao)+'</p>'}).join('')||'Sem paralelo material identificado nos trechos lidos.')).join('')+detail('Inventário de vínculos no eKyte',ar.items.map(i=>'<p>'+row(i)+'</p>').join('')));}
 const lookup=p?.context?.reporteiLookup;const link=$('reportSource');link.hidden=lookup?.status!=='consultado';if(!link.hidden){link.href=lookup.url;link.textContent='Reportei consultado · '+lookup.start.split('-').reverse().join('/')+' a '+lookup.end.split('-').reverse().join('/')+' · relatório '+lookup.id}if(original!==p?.id){original=p?.id;$('revision').value=p?.text||'';$('selection').value='';$('reason').value=''}const text=p?.text?.replace('| Semana e arco |','| Semana e tema da semana |').replace('O arco organiza o mês editorialmente, sem pressupor campanha ou oferta.','Cada semana reúne pautas sobre um mesmo tema.')||'O rascunho aparecerá aqui quando estiver pronto.';if(document.querySelector('main').classList.contains('reading')) $('original').innerHTML=renderPlan(text);else $('original').textContent=text;$('editFields').hidden=!p;compare()}
function storedDiff(e){
 const previous=find(e.parent);if(!previous)return '';
 const a=previous.text,b=e.text;let i=0,j=0;
 while(i<a.length&&i<b.length&&a[i]===b[i])i++;
 while(j<a.length-i&&j<b.length-i&&a[a.length-1-j]===b[b.length-1-j])j++;
 const paint=(s,tag)=>esc(s.slice(0,i))+'<'+tag+'>'+esc(s.slice(i,s.length-j))+'</'+tag+'>'+esc(s.slice(s.length-j));
 return '<h4>Antes integral</h4><pre>'+paint(a,'del')+'</pre><h4>Depois integral</h4><pre>'+paint(b,'ins')+'</pre><p>'+esc(e.reason)+'</p>';
}
function compare(){const a=find(original)?.text||'',b=$('revision').value;if(!original||a===b){$('comparison').replaceChildren();return}let i=0,j=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;while(j<a.length-i&&j<b.length-i&&a[a.length-j-1]===b[b.length-j-1])j++;const field=(s,tag)=>esc(s.slice(0,i))+'<'+tag+'>'+esc(s.slice(i,s.length-j))+'</'+tag+'>'+esc(s.slice(s.length-j));const sel=value('selection'),n=a.indexOf(sel);const outside=sel&&(n<0||a.indexOf(sel,n+1)>=0||i<n||a.length-j>n+sel.length);$('comparison').innerHTML='<p>'+ (outside?'Conferir alteração fora da seleção ou seleção ambígua.':'Comparação da versão integral.')+'</p><pre>'+field(a,'del')+'</pre><pre>'+field(b,'ins')+'</pre>'}
async function add(type,text,other={}){if(!selected)throw Error('Selecione a tarefa');const record=await api('/api/events',{id:crypto.randomUUID(),task:selected.id,channel:value('channel'),test:$('test').checked,type,text,...other});await refresh(true);return record}
const act=(id,fn)=>$(id).onclick=async()=>{try{$(id).disabled=true;await fn();$('status').textContent='Operação concluída.'}catch(e){$('status').textContent=e.message}finally{$(id).disabled=false}};
$('search').oninput=()=>{tasks();render()};for(const id of ['task','test','channel'])$(id).onchange=render;$('parent').onchange=showOriginal;$('revision').oninput=compare;$('selection').oninput=compare;
function mode(id,channel){$('search').value='';tasks();$('task').value=id;$('channel').value=channel;render()}
function screen(view){
 const main=document.querySelector('main');main.classList.toggle('reading',view==='month');if(view==='month'){main.insertBefore($('result'),$('editor'));$('resultTitle').textContent='Planejamento mensal'}else{main.insertBefore($('editor'),$('result'));$('resultTitle').textContent='Seu texto'}if(state)showOriginal();
 const sections={plans:['plans'],planForm:['planForm'],home:['home'],month:['editor','result'],piece:['editor','result'],manage:['editor','rules','archive']};
 for(const id of ['home','plans','planForm','editor','result','rules','archive']) $(id).hidden=!sections[view].includes(id);
 $('back').hidden=view==='home';$('manage').hidden=view==='manage';
 $('workTitle').textContent=({month:'Planejamento mensal',piece:'Trabalhar em uma pauta',manage:'Contexto da supervisão'})[view]||'';
 for(const id of ['search','task','channel']) $(id).closest('label').hidden=view==='month';
 for(const id of ['request','parent']) $(id).closest('label').hidden=view==='manage';
 $('generate').hidden=$('jobs').hidden=view==='manage';
 $('request').placeholder=view==='month'?'Ex.: Organize as pautas existentes por semana.':'Ex.: Prepare três Stories sobre esta pauta.';
 window.scrollTo(0,0);
}
function monthName(period){return new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(new Date(period+'-15T12:00:00'))}
function openPlan(id,period){mode(String(id),'Planejamento mensal');screen('month');$('resultTitle').textContent='Planejamento · '+monthName(period);$('workTitle').textContent='Solicitar ajustes no planejamento';$('request').placeholder='Ex.: Reorganize a segunda semana e explique o objetivo de cada pauta.'}
$('month').onclick=()=>screen('plans');
$('newPlan').onclick=()=>{screen('planForm');$('period').focus()};
$('period').oninput=()=>{$('coverage').textContent=value('period')==='2026-12'?'O piloto já traz as dez pautas cadastradas para dezembro. Elas entram como referência.':value('period')==='2027-01'?'Em 25/11, o projeto de janeiro tinha apenas a tarefa mensal #10965301 no eKyte.':'Você pode preparar o rascunho. As tarefas deste mês ainda precisam ser conferidas no eKyte.'};
$('monthlyBrief').onsubmit=async ev=>{
 ev.preventDefault();const button=$('submitPlan');button.disabled=true;
 try{const brief=[value('goal'),value('constraints'),value('insights')].filter(Boolean).join('\n\n');
 const {plan}=await api('/api/plans',{period:value('period'),brief,test:$('test').checked});
 await refresh(true);openPlan(plan.task,plan.period);ev.target.reset();$('coverage').textContent='';$('status').textContent='Planejamento salvo. A primeira proposta está na fila de elaboração.';
 }catch(e){$('status').textContent=e.message}finally{button.disabled=false}
};
function showReportPeriod(){
 const month=value('period');

 $('reportPeriod').textContent=month?'Ao gerar, o piloto consultará o Reportei e usará o relatório mais recente da Selma encerrado antes deste mês.':'';
}
$('period').addEventListener('input',showReportPeriod);
$('reportFile').onchange=async event=>{
 try{
  const file=event.target.files[0];if(!file)return;
  const result=await api('/api/reportei',JSON.parse(await file.text()));
  await refresh(true);$('status').textContent='Relatório '+result.id+' disponível para os próximos planejamentos.';
 }catch(error){$('status').textContent=error.message}finally{event.target.value=''}
};
$('piece').onclick=()=>{mode('11001945','Legenda de Instagram');screen('piece')};
$('manage').onclick=()=>screen('manage');$('back').onclick=()=>screen('home');
act('auditReal',()=>add('request','Conferir esta versão com os planejamentos reais do Dropbox e tarefas do eKyte, preservando o texto.',{parent:value('parent'),auditOnly:true}));
act('generate',()=>add('request',value('request'),{parent:value('parent')||null}));
act('saveRevision',async()=>{const r=await add('revision',value('revision'),{parent:value('parent'),dependency:value('dependency'),reason:value('reason'),selection:value('selection')});$('parent').value=r.id;showOriginal()});
act('saveReview',()=>add('review',value('reason'),{parent:value('parent'),dependency:value('dependency')}));
act('candidate',()=>add('candidate',value('rule'),{parent:value('opinion'),scope:value('scope'),nature:value('nature'),exception:value('exception'),until:value('until'),ruleChannel:$('restrict').checked?value('channel'):'',targets:value('targets').split(',').map(x=>x.trim()).filter(Boolean).map(Number)}));
document.onclick=async ev=>{try{const id=ev.target.dataset.decision;if(id){const p=find(id);const rationale=prompt('Registre a decisão, comparação com orientações vigentes e eventuais conflitos.');if(!rationale)return;await add(p.type==='candidate'?'adopt':'retire',rationale,{task:p.task,channel:p.channel,parent:p.id,test:p.test})}if(ev.target.dataset.retry){await api('/api/retry',{id:ev.target.dataset.retry});await refresh(true)}}catch(e){$('status').textContent=e.message}};
act('exportAll',()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));a.download='selma-registros.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)});
$('importFile').onchange=async ev=>{try{const list=JSON.parse(await ev.target.files[0].text());if(!Array.isArray(list))throw Error('Escolha a exportação de rascunhos antigos');for(const x of list){const text=x.after||x.before||x.proposal;if(!text||!x.context)throw Error('Rascunho sem contexto ou texto');const t=state.base.tasks.find(t=>x.context.includes(t.id));if(!t)throw Error('Vínculo de tarefa ausente. Importação interrompida.');const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)));await api('/api/events',{type:'import',id:Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join(''),task:t.id,channel:'Importação · canal a conferir',text,original:x,test:true})}await refresh(true);$('status').textContent='Importado no histórico de ensaio.'}catch(e){$('status').textContent=e.message}};
refresh(true).then(()=>{$('status').textContent='Caderno privado carregado.'}).catch(e=>$('status').textContent=e.message);setInterval(()=>refresh().catch(e=>$('status').textContent=e.message),10000);

act('derive',()=>add('derive','Proponha uma orientação candidata a partir deste parecer integral. Explicite limites, exceções e transformação. Sem base para recorrência, delimite ao caso.',{parent:value('opinion'),targets:value('targets').split(',').filter(Boolean).map(Number),ruleChannel:$('restrict').checked?value('channel'):'',until:value('until'),scope:value('scope'),nature:value('nature'),exception:value('exception')}));
$('impact').oninput=()=>{const terms=norm(value('impact')).split(/[, ]+/).filter(t=>t.length>2);$('impactList').replaceChildren();for(const t of state.base.tasks){const line=t.brief.split(/\n+/).find(line=>terms.some(word=>norm(line).includes(word)));if(!line)continue;const p=document.createElement('p');p.textContent='#'+t.id+' · '+t.title+' — '+line;const b=document.createElement('button');b.textContent='Incluir no alcance';b.onclick=()=>{$('targets').value=[...new Set([...value('targets').split(',').map(x=>x.trim()).filter(Boolean),String(t.id)])].join(', ')};p.append(b);$('impactList').append(p)}};
