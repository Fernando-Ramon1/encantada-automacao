function claimView(v){return v.conferencia?details('Conferência por afirmação',v.conferencia.map(x=>field(x.field+' · '+x.status+(x.id?' · '+x.id:''),x.claim)+(x.quote?pre(x.quote):'')+(x.motivo?field('Motivo',x.motivo):'')).join('')):''}
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),show=s=>$('status').textContent=s;
let catalog=[],data,current=null,timer=0,serial=0,pendingJob=null;
const localToday=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const [year,month]=localToday.split('-').map(Number);
document.getElementById('month').value=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
async function api(route,body){const r=await fetch('/api/carteira/'+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const x=await r.json();if(!r.ok)throw Error(x.error||'Falha na consulta');return x}
const details=(title,body)=>'<details><summary>'+esc(title)+'</summary>'+body+'</details>';
const opts=(id,arr)=>$(id).replaceChildren(...arr.map(([k,v])=>new Option(v,k)));
const pre=t=>'<pre>'+esc(t)+'</pre>';
function field(label,value){return value?'<p><b>'+esc(label)+'</b> '+esc(value)+'</p>':''}
function evidence(s){if(!s)return 'Consulta pendente';return field('Estado da consulta',s.state)+((s.sources||[]).map((d,i)=>details('D'+(i+1)+' · '+d.title,field('Registro',d.path)+field('Tipo de fonte',d.kind)+field('Limite da leitura',d.limite)+field('Autoria',d.autoria||'Autoria intelectual sem confirmação')+field('Cadastro',d.cadastradoPor)+field('Histórico de formulário',(d.revisoes||[]).map(r=>'#'+r.formulario+' · recibo '+r.recibo).join(' · '))+field('Revisão',d.rev)+field('Estado da tarefa',d.estado)+pre(d.excerpt)+(d.url&&/^https:\/\/(www\.)?dropbox\.com\//.test(d.url)?'<a href="'+esc(d.url)+'" rel="noreferrer" target="_blank">Abrir no Dropbox</a>':''))).join('')||esc('Sem texto recuperado'))}
function reportEvidence(r){
 if(!r?.id)return field('Reportei',r?.state||'Consulta incompleta');
 return field('Relatório',r.id+' · '+r.start+' a '+r.end)+(r.sources||[]).map(s=>details([s.platform,s.account].filter(Boolean).join(' · '),pre(s.metrics.map(m=>m[0]+' · '+m[1]).join('\n'))+field('Amostra de publicações',s.posts.length)+s.posts.filter(p=>Object.keys(p).length).map(p=>pre(Object.entries(p).map(([k,v])=>k+' · '+String(v)).join('\n'))).join(''))).join('');
}
function auditEvidence(a){
 if(!a)return '<p>Conferência pendente.</p>';
 return (a.ritmoMensal||[]).map(g=>details('Repetição no mês · '+g.nome,g.pautas.map(p=>field('Pauta '+p.numero,p.acao)).join('')+pre(g.orientacao))).join('')+field('Limites da comparação',a.limites||a.limitesDaComparacao)+(a.comparacoes||[]).map(c=>details('Pauta '+c.numero+' · '+(c.grau||'Parecer da IA'),field('Fonte',[c.fonte,c.origemHistorica].filter(Boolean).join(' · '))+field('Trecho',c.trecho)+field('Trecho localizado literalmente',c.trechoConferido?'Sim':'Pendente de confirmação')+field('Comparação',c.comparacao)+field('Sugestão',c.sugestao))).join('');
}
function content(p,all){
 const deps=p.dependencias.map(n=>{const t=all.find(z=>z.numero===n);return t?'Ponto '+n+' · '+t.titulo+' · '+(t.tarefa?'tarefa '+t.tarefa:'pauta proposta')+'. Consulte esse ponto antes de avaliar esta ficha.':''});
 return [field('Público',p.publico),field('Objetivo',p.objetivo),field('Ação do leitor',p.acao),field('Copy',p.copy),field('Roteiro',p.roteiro),field('Imagem',p.imagem),field('Fontes',p.fontes.join(', ')),(p.conferencia?.some(c=>c.status==='pendente')?field('Revisão documental',p.conferencia.filter(c=>c.status==='pendente').map(c=>c.claim+' · '+(c.motivo||'Conferir fonte')).join('\n')):''),(p.conferencia?.some(c=>c.status==='ajuste de redação')?field('Sugestões de redação',p.conferencia.filter(c=>c.status==='ajuste de redação').map(c=>c.claim+' · '+c.motivo).join('\n')):''),claimView(p),field('Validar',p.validar),...deps.map(x=>field('Dependência',x))].join('');
}
function changes(old,v){
 const a=new Map(old.plan.pecas.map(p=>[p.numero,p])),b=new Map(v.plan.pecas.map(p=>[p.numero,p]));
 const nums=[...new Set([...a.keys(),...b.keys()])];const diff=nums.flatMap(n=>{
  const before=a.get(n),after=b.get(n);
  if(JSON.stringify(before)===JSON.stringify(after))return [];
  if(!before)return [details('Pauta '+n+' adicionada',content(after,v.plan.pecas))];
  if(!after)return [details('Pauta '+n+' retirada',content(before,old.plan.pecas))];
  return [details('Pauta '+n+' · '+after.titulo,Object.keys(after).filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k])).map(k=>'<p><b>'+esc(k)+'</b><br><del>'+esc(before[k])+'</del><br><ins>'+esc(after[k])+'</ins></p>').join(''))];
 });return diff.join('')||'<p>As fichas ficaram idênticas à versão anterior.</p>';
}
function full(v){const a=v.plan.pecas;return '<div class="scroll"><table><thead><tr><th>Data</th><th>Pauta</th><th>Canal e formato</th><th>Tarefa</th></tr></thead><tbody>'+a.map(p=>'<tr><td>'+esc(p.data+' '+p.horario)+'</td><td>'+esc(p.numero+' · '+p.titulo)+'</td><td>'+esc(p.canal+' · '+p.formato)+'</td><td>'+esc(p.tarefa||'Proposta')+'</td></tr>').join('')+'</tbody></table></div>'+field('Estratégia',v.plan.estrategia)+field('Reportei',v.plan.leituraReportei)+a.map(p=>details(p.numero+' · '+p.titulo,content(p,a))).join('')+field('Pendências',v.plan.pendencias.join(' · '))}
async function view(){
 const client=$('client').value,id=$('versions').value,n=++serial;
 current=null;$('plan').innerHTML='';$('edit').hidden=true;
 $('noPlans').hidden=Boolean(id);$('versionChoice').hidden=!id;if(!id)return;
 const get=i=>api('versao?cliente='+encodeURIComponent(client)+'&id='+encodeURIComponent(i));
 const v=await get(id);if(n!==serial||client!==$('client').value)return;
 if(v.historical){
  current=v;$('edit').hidden=false;
  const render=item=>pre(item.text||'')+(item.rows.length?'<div class="scroll"><table><thead><tr><th>Tarefa</th><th>Título</th><th>Prazo</th></tr></thead><tbody>'+item.rows.map(r=>'<tr><td>'+esc(r.id)+'</td><td>'+esc(r.title)+(r.brief?details('Briefing do Dropbox',pre(r.brief)+pre(r.source)):'')+'</td><td>'+esc(r.date||'A confirmar')+'</td></tr>').join('')+'</tbody></table></div>':'<p>Sem tarefas com prazos individualizados nesta fonte. Você pode pedir uma alteração geral do texto.</p>');
  $('plan').innerHTML='<section><h2>'+esc(v.title)+'</h2>'+field('Fonte',v.origin+' · '+v.source)+field('Acervo consultado em',v.sourceAt||v.at)+field('Revisão do arquivo',v.revision)+pre('As alterações ficam no piloto. As datas da tabela são prazos de tarefa registrados no acervo.')+render(v)+field('Alteração solicitada',v.request)+field('Resultado',v.summary)+(v.previous?details('Versão anterior completa',render(v.previous)):'')+'</section>';
  if(v.origin==='eKyte'&&v.previous&&v.rows.filter(r=>v.previous.rows.some(t=>t.id===r.id&&t.date!==r.date)).length===2)deadlinePanel(v);
  return;
 }
 const old=v.parent?await get(v.parent):null;if(n!==serial||client!==$('client').value)return;
 outbox.replaceChildren();current=v;$('edit').hidden=false;const audit=v.audit;
 $('plan').innerHTML='<section><h2>'+esc(catalog.find(p=>p.id===client).name)+' · '+esc(v.month)+'</h2>'+field('Conferência da versão',v.alertaRevisao)+full(v)+details('Tarefas existentes neste mês',pre((v.conferenciaTarefas||[]).map(t=>'#'+t.id+' · '+t.title+' · '+t.estado+(t.pauta?' · pauta '+t.pauta:'')).join('\n')||'Sem correspondências na consulta disponível.'))+field('Resposta ao pedido',v.response)+details('Fontes desta versão',evidence(v.packet.dropbox)+claimView(v)+(v.versaoRetida?details('Texto retido pela conferência',pre([v.versaoRetida.abertura,v.versaoRetida.corpo,v.versaoRetida.final].filter(Boolean).join('\n\n'))+claimView(v.versaoRetida)):'')+meetingEvidence(v.packet.read_ai)+reportEvidence(v.packet.reportei))+details('Revisão editorial da IA',auditEvidence(audit))+(old?details('Comparar com a versão anterior',changes(old,v)+field(v.manual?'Motivo registrado por '+v.author:'Explicação da IA',v.response)+details('Texto anterior integral',full(old))+details('Texto posterior integral',full(v))):'')+'</section>';
 const groups=(audit?.ritmoMensal||[]).filter(g=>!g.recorrenciaPedida);
 if(groups.length){
  const holder=document.createElement('p'),button=document.createElement('button'),targets=[...new Set(groups.map(g=>g.pautas.at(-1).numero))];
  holder.append(document.createTextNode('Conferir a variedade das ações propostas ao leitor. '));
  button.textContent='Rever a repetição no mês';
  button.onclick=()=>{if(current?.id!==v.id)return;$('request').value='Revise as pautas '+targets.join(', ')+' para reduzir a repetição. Preserve datas, tarefas, canais, formatos e temas combinados. Mostre algo que a pessoa possa fazer nesta peça. Mantenha as outras fichas. '+groups.map(g=>g.nome+' · '+g.pautas.map(p=>'Pauta '+p.numero+' — '+p.acao).join(' / ')).join('\n');$('request').focus()};
  holder.append(button);$('plan').querySelector('table').parentElement.after(holder);
 }
 if(v.primeiraProposta){
  const comparison=document.createElement('div');
  comparison.innerHTML=details('Conferir a revisão de repetição do mês',auditEvidence({ritmoMensal:v.revisaoDoRitmo})+details('Primeira proposta completa',full({plan:v.primeiraProposta}))+details('Versão após a revisão',full(v)));
  $('plan').querySelector('section').append(comparison);
 }
 const repeated=(audit?.comparacoes||[]).filter(c=>c.grau==='repetição material'&&c.trechoConferido);
 if(v.comparacaoDeEnfoque){
  const box=document.createElement('div');
  box.innerHTML=field('Ordem usada no parecer',v.ordemComparacao)+details('Comparação da alternativa com a primeira versão',v.comparacaoDeEnfoque.map(c=>field('Pauta '+c.numero+' · '+c.resultado,c.motivo)+field('Trecho da primeira versão',c.trechoAntes)+field('Trecho da alternativa',c.trechoDepois)).join('')||'<p>Comparação pendente.</p>');
  $('plan').querySelector('table').parentElement.after(box);
 }
 if(repeated.length){
  const numbers=[...new Set(repeated.map(c=>c.numero))],box=document.createElement('p'),button=document.createElement('button');
  box.textContent='Possível repetição apontada pela revisão da IA nas pautas '+numbers.join(', ')+'. ';
  button.textContent='Preparar pedido de ajuste';
  button.onclick=()=>{if(current?.id!==v.id)return;$('request').value='Reveja somente as pautas '+numbers.join(', ')+'. Compare a ação do leitor com os trechos abaixo. Preserve datas e temas de tarefas já combinadas. Nas pautas livres, proponha um ângulo distinto e explique a mudança.\n'+repeated.map(c=>'Pauta '+c.numero+' · '+c.fonte+' · '+c.trecho).join('\n');$('request').focus()};
  box.append(button);$('plan').querySelector('table').parentElement.after(box);
 }
 opts('manualPiece',v.plan.pecas.map(z=>[z.numero,z.numero+' · '+z.titulo]));loadManual();$('manualReason').value='';
 const related=data.feedback.filter(f=>f.version===id);
 opts('from',[['','Selecione quando aplicável'],...related.map(f=>[f.id,f.kind+' · '+f.author+' · '+f.text.slice(0,70)])]);$('reviews').innerHTML=related.map(r=>field(r.kind+' · '+r.author,r.text)+field('Trecho do parecer',r.citacao)+field('Limites',r.limites)).join('');
}
function meetingEvidence(m){if(!m)return '';return details('Reuniões · Read.ai',field('Cobertura',m.state)+(m.partial?pre('Consulta parcial do histórico disponível.'):'')+(m.excerpts||[]).map(s=>details(s.key+' · '+s.title+' · '+s.date,field('Interlocutor na transcrição',s.speaker)+field('Posição na reunião',Number.isFinite(s.offsetSeconds)?Math.floor(s.offsetSeconds/60)+'min'+String(s.offsetSeconds%60).padStart(2,'0')+'s':'')+pre(s.text)+(/^https:\/\/app\.read\.ai\//.test(s.url)?'<a href="'+esc(s.url)+'" target="_blank" rel="noreferrer">Abrir reunião</a>':''))).join(''))}
async function refresh(prefer){
 clearTimeout(timer);const id=$('client').value,n=++serial;const d=await api('cliente?cliente='+encodeURIComponent(id));if(n!==serial||id!==$('client').value)return;
 d.clientKey=id;data=d;if(!$('pieceProject').closest('[data-auto]')){const chosenProject=$('pieceProject').value;opts('pieceProject',[['','Identificar pelo pedido'],...(d.sources.ekyte?.projects||[]).map(q=>[String(q.id),q.name])]);if([...$('pieceProject').options].some(o=>o.value===chosenProject))$('pieceProject').value=chosenProject;}syncPieces(id,d);const p=catalog.find(c=>c.id===id),s=d.sources,old=$('versions').value;
 $('coverage').textContent=[p.archived?'Pasta em Antigos':'Pasta de atendimento ou coleta',((s.dropbox?.sources||[]).length)+' referências textuais na amostra',s.reportei?.id?'Reportei '+s.reportei.id:s.reportei?.state||'Reportei pendente'].join(' · ');
 if(!$('project').closest('[data-auto]')){const project=$('project').value;opts('project',[['','Planejamento do cliente'],...(s.ekyte?.projects||[]).map(q=>[String(q.id),q.name])]);if([...$('project').options].some(o=>o.value===project))$('project').value=project;}
 opts('versions',d.versions.map(v=>[v.id,v.month+' · '+(v.historica?'Histórica com pendência':v.alternativa?'Alternativa de enfoque':v.test?'Ensaio':'Rascunho')+' · '+new Date(v.at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})+' · '+(v.parent?v.request.slice(0,75):'Criação do mês')]));
 for(const h of d.historicos||[])$('versions').add(new Option(h.label,h.id));
 const available=id=>[...$('versions').options].some(o=>o.value===id);
 const finished=d.jobs.find(j=>j.id===pendingJob&&j.state==='concluído');
 const selected=prefer||finished?.version||(available(old)?old:null)||d.versions.find(v=>!v.test&&!v.historica)?.id||d.versions.find(v=>!v.historica&&!v.parent)?.id;
 if(available(selected))$('versions').value=selected;
 if(finished)pendingJob=null;
 $('sources').innerHTML=field('Pasta',p.folder||p.dossier)+field('Workspace eKyte',p.workspace)+field('Projetos conferidos',s.ekyte?.projects?.map(q=>q.name).join(' · '))+evidence(s.dropbox)+field('Estado da busca',(s.dropbox?.notes||[]).join(' · '))+details('Referências com uso pendente',pre((s.dropbox?.excluidos||[]).map(x=>x.titulo+' · '+x.razao).join('\n')||'Nenhuma exclusão registrada nesta seleção.'));
 const job=d.jobs.find(j=>j.who!=='supervisão do ensaio');if(job)show([job.state,job.error||''].filter(Boolean).join(' · '));await view();
 if((d.avulsaJobs||[]).some(j=>['aguardando','em execução'].includes(j.state))||d.jobs.some(j=>j.who!=='supervisão do ensaio'&&['aguardando','em execução'].includes(j.state)))scheduleRefresh(id);
}
function deadlinePanel(v){
 const box=document.createElement('section');
 box.innerHTML='<h3>Atualizar tarefas existentes no eKyte</h3><button type="button">Conferir prazos ao vivo</button><div aria-live="polite"></div>';
 $('plan').prepend(box);
 const button=box.querySelector('button'),out=box.querySelector('div');
 const request={client:$('client').value,version:v.id};
 const format=t=>t?t.slice(0,10).split('-').reverse().join('/')+(t.length>10?' '+t.slice(11,16):''):'Não verificado';
 let token='';
 button.onclick=async()=>{
  button.disabled=true;out.textContent=token?'Atualizando e verificando as duas tarefas…':'Consultando o eKyte…';
  try{
   const confirm=Boolean(token);
   const r=await api(confirm?'confirmar-prazos':'conferir-prazos',{...request,token});
   if(r.failure)throw Error(r.failure);
   out.innerHTML='<table><thead><tr><th>Tarefa</th><th>Acervo</th><th>Ao conferir</th><th>Proposto</th>'+(confirm?'<th>Após confirmação</th>':'')+'</tr></thead><tbody>'+r.rows.map(t=>'<tr><td>'+esc('#'+t.id+' · '+t.title)+'</td>'+[t.base,t.live,t.target,...(confirm?[t.after]:[])].map(d=>'<td>'+esc(format(d))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
   if(confirm){
    out.innerHTML+=field('Resultado',r.complete?'Os dois prazos foram verificados no eKyte.':'Atualização incompleta. Confira os prazos antes de tentar novamente.')+pre(r.note||'');
    token='';button.textContent='Conferir prazos ao vivo';
   }else{
    if(r.rows.some(t=>t.live.slice(0,10)!==t.base))out.innerHTML+=pre('Há diferença em relação ao acervo. Confira os valores ao vivo antes de decidir.');
    token=r.token;button.textContent='Confirmar atualização das duas tarefas';
   }
  }catch(e){token='';out.textContent=e.message;button.textContent='Conferir prazos ao vivo'}
  finally{button.disabled=false}
 };
}
let historyRows=[],historySeq=0,historyLimit=20;
async function loadTeamHistory(){
 if(!$('teamHistory'))return;
 const seq=++historySeq;
 
 try{
  const rows=await api('historico-equipe');
  if(seq!==historySeq)return;
  historyRows=rows;renderTeamHistory();
 }catch{if(seq===historySeq)$('teamOrders').textContent='Não foi possível carregar os pedidos da equipe.'}
}
function renderTeamHistory(){
 const box=$('teamOrders'),clientFilter=$('feedClient').value,filter=$('authorFilter').value;
 box.replaceChildren();
 const rows=historyRows.filter(j=>(!filter||j.who===filter)&&(!clientFilter||j.client===clientFilter));
 $('moreFeed').hidden=rows.length<=historyLimit;if(!rows.length){box.textContent='Nenhum pedido registrado nesta seleção.';return}
 for(const j of rows.slice(0,historyLimit)){const client=j.client;
  const item=document.createElement('details'),label=document.createElement('summary'),body=document.createElement('div');
  const name=({aline:'Aline',bia:'Bia',fernando:'Fernando',homologacao:'Homologação'})[j.who]||j.who||'Solicitante não registrado';
  const kind=j.kind==='avulsa'?(j.pieceKind||'Peça avulsa'):j.kind==='historico'?'Planejamento do acervo':'Planejamento mensal';
  const date=j.at?new Date(j.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Data não registrada';
  label.textContent=[catalog.find(p=>p.id===client)?.name||client,name,date,kind+(j.parent?' · alteração':''),j.state,j.request?.slice(0,80)].filter(Boolean).join(' · ');
  body.innerHTML=field('Pedido completo',j.request)+field('Pendência',j.error);
  item.append(label,body);box.append(item);
  const id=j.piece||j.version;
  if(!id){body.innerHTML+=pre('Sem entrega vinculada a este pedido.');continue}
  item.ontoggle=async()=>{
   if(!item.open)return;item.ontoggle=null;
   const get=(key,type)=>api(type+'?cliente='+encodeURIComponent(client)+'&id='+encodeURIComponent(key));
   try{
    const type=j.piece?'avulsa':'versao';
    const v=await get(id,type);
    let previous=v.historical?v.previous:null;
    if(!previous&&j.parent)previous=await get(j.parent,type);
    const sections=z=>{
     const out={};
     if(j.piece){for(const [k,label] of [['titulo','Título'],['abertura','Abertura'],['corpo','Corpo'],['final','Fechamento'],['pendencias','Validação']])if(z[k])out[label]=z[k]}
     else if(v.historical){out.Texto=z.text||'';for(const r of z.rows||[])out['Tarefa #'+r.id+' · '+r.title]=[r.date,r.brief].filter(Boolean).join('\n')}
     else{
      out['Estratégia']=z.plan.estrategia;out.Reportei=z.plan.leituraReportei;out['Pendências']=(z.plan.pendencias||[]).join('\n');
      for(const p of z.plan.pecas)for(const k of ['titulo','tarefa','data','horario','publico','objetivo','canal','formato','acao','copy','roteiro','imagem','dependencias','validar'])out['Pauta '+p.numero+' · '+k]=Array.isArray(p[k])?p[k].join(', '):String(p[k]??'');
     }
     return out;
    };
    const after=sections(v),before=previous?sections(previous):null;
    const display=o=>Object.entries(o).filter(([,s])=>s).map(([k,s])=>field(k,s)).join('');
    if(before){
     const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>(before[k]||'')!==(after[k]||''));
     body.innerHTML+=details('O que mudou',keys.length?keys.map(k=>'<p><b>'+esc(k)+'</b></p><pre><del>'+esc(before[k]||'')+'</del></pre><pre><ins>'+esc(after[k]||'')+'</ins></pre>').join(''):pre('Sem alteração nos campos de conteúdo comparados.'))+details('Versão anterior completa',display(before));
    }
    body.innerHTML+=details(v.historical?'Versão entregue pelo piloto':'Entrega da IA',display(after))+field('Explicação registrada',v.response||v.summary||v.explicacao);
    if(j.stories){const story=await get(j.stories,'avulsa');body.innerHTML+=details('Stories entregues neste pedido',display(sections(story)))}
   }catch{body.innerHTML+=pre('Não foi possível carregar a comparação completa desta versão.')}
  };
 }
}
if($('teamHistory')){
 for(const id of ['authorFilter','feedClient'])$(id).onchange=()=>{historyLimit=20;renderTeamHistory()};
 $('moreFeed').onclick=()=>{historyLimit+=20;renderTeamHistory()};
 $('updateFeed').onclick=loadTeamHistory;
}
function scheduleRefresh(client){
 timer=setTimeout(async()=>{
  if($('client').value!==client)return;
  try{await refresh()}catch{if($('client').value!==client)return;show('Conexão interrompida. Tentando recuperar o pedido já enviado…');scheduleRefresh(client)}
 },10000);
}
function action(id,fn){$(id).onclick=async()=>{try{$(id).disabled=true;await fn()}catch(e){show(e.message)}finally{$(id).disabled=false}}}
function resolveProject(id,request){
 const select=$(id),label=select.closest('label');
 if(!label.hasAttribute('data-auto'))return select.value;
 if(data?.clientKey!==$('client').value)throw Error('Aguarde o carregamento do cliente.');
 if(!label.hidden&&select.value)return select.value==='general'?'':select.value;
 const normalize=s=>' '+String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const brief=normalize(request),sources=data.sources.ekyte||{},projects=sources.projects||[];
 const taskProjects=new Set((sources.tasks||[]).filter(t=>brief.includes(' '+t.id+' ')).map(t=>String(t.project)));
 const matches=projects.filter(p=>taskProjects.has(String(p.id))||brief.includes(' '+p.id+' ')||brief.includes(normalize(p.name)));
 if(matches.length===1)return String(matches[0].id);
 const mentionsExisting=/\b(?:do|no|ao|na|da|nesse|neste|nessa|nesta|aquele|aquela|para o|para a) (?:projeto|campanha)\b|\bprojeto (?:existente|atual|anterior|do|de|da)\b/.test(brief);
 if(!matches.length&&!mentionsExisting)return '';
 const choices=matches.length?matches:projects;
 opts(id,[['','Selecione para continuar'],...choices.map(p=>[String(p.id),p.name]),['general','Pedido geral do cliente']]);
 label.hidden=false;select.focus();return null;
}
function resetProject(id){
 const select=$(id),label=select.closest('label');
 if(label.hasAttribute('data-auto')){label.hidden=true;select.value=''}
}
for(const [input,id] of [['brief','project'],['month','project'],['pieceBrief','pieceProject']])$(input).addEventListener('input',()=>resetProject(id));
action('create',async()=>{const project=resolveProject('project',$('brief').value);if(project===null)return;const client=$('client').value,j=await api('pedidos',{client,month:$('month').value,project,request:$('brief').value});if(client!==$('client').value)return;resetProject('project');pendingJob=j.id;show('Pedido registrado');await refresh()});
action('revise',async()=>{const client=$('client').value,j=await api('pedidos',{client,parent:current.id,historical:!!current.historical,request:$('request').value});if(client!==$('client').value)return;pendingJob=j.id;await refresh()});
action('feedback',async()=>{await api('parecer',{client:$('client').value,version:current.id,kind:$('kind').value,from:$('from').value,scope:$('scope').value,comment:$('comment').value});await refresh(current.id)});
$('client').onchange=()=>{current=null;resetProject('project');resetProject('pieceProject');clearPieces();$('edit').hidden=true;$('plan').innerHTML='';$('brief').value='';$('request').value='';$('comment').value='';show('');refresh().catch(e=>show(e.message))};$('versions').onchange=()=>view().catch(e=>show(e.message));
function filterClients(initial){const f=$('filter')?.value??'todos',rows=catalog.filter(p=>f==='todos'||(f==='conferir'?!(p.documentos>0):p.documentos>0&&(f==='antigos'?p.archived:!p.archived))).sort((a,b)=>a.name.localeCompare(b.name,'pt'));opts('client',rows.map(p=>[p.id,(p.archived?'Antigos · ':'')+p.name]));if(initial&&rows.some(p=>p.id===initial.cliente)){$('client').value=initial.cliente;refresh(initial.versao).catch(e=>show(e.message));return}$('client').dispatchEvent(new Event('change'))}
if($('filter'))$('filter').onchange=filterClients;
(async()=>{catalog=await api('clientes');if($('teamHistory')){opts('feedClient',[['','Todos os clientes'],...catalog.map(p=>[p.id,p.name])]);loadTeamHistory()}const query=new URLSearchParams(location.search);if(query.has('cliente')&&$('filter'))$('filter').value='todos';filterClients({cliente:query.get('cliente'),versao:query.get('versao')})})().catch(e=>show(e.message));
action('prepare',async()=>{
 const id=current.id,client=current.client;
 const m=await api('preparar-envio',{client,version:id,destino:150346});
 if(current?.id!==id)return;
 $('outbox').replaceChildren();
 for(const r of m.records.slice(1)){const label=document.createElement('label');label.textContent=r.date+' · '+r.title+' · '+r.origemTipo+' ';const select=document.createElement('select');select.dataset.numero=r.numero;select.add(new Option('Escolher tipo conferido',''));for(const f of m.formats)select.add(new Option(f.id+' · Ex.: '+f.example.slice(0,70),f.id));select.value=r.type||'';label.append(select);$('outbox').append(label)}
 const b=document.createElement('button');b.textContent='Enviar as tarefas pausadas ao APM — Teste Técnico';$('outbox').append(b);
 b.onclick=async()=>{if(current?.id!==id)return;try{b.disabled=true;const tipos=Object.fromEntries([...$('outbox').querySelectorAll('select')].map(s=>[s.dataset.numero,s.value]));if(Object.values(tipos).some(v=>!v))throw Error('Selecione o tipo de todas as pautas.');const r=await api('enviar',{client,version:id,destino:150346,tipos});$('outbox').textContent=r.workspaceName+' · Projeto '+r.projectId+' · '+r.tasks.map(t=>'#'+t.id+' '+t.title).join(' · ')}catch(e){show(e.message);b.disabled=false}};
});
function loadManual(){const piece=current?.plan.pecas.find(z=>z.numero===Number($('manualPiece').value));$('manualText').value=piece?.[$('manualField').value]||''}
$('manualPiece').onchange=loadManual;$('manualField').onchange=loadManual;
action('manualSave',async()=>{const v=current;if(!v)return;const r=await api('revisao-manual',{client:v.client,version:v.id,numero:Number($('manualPiece').value),campo:$('manualField').value,texto:$('manualText').value,motivo:$('manualReason').value});if(current?.id===v.id)await refresh(r.id)});
action('derive',async()=>{const result=await api('derivar',{client:current.client,version:current.id,from:$('from').value});const id=current.id;await refresh(id);if(result.semRegra)show(result.text);else show('Proposta de IA salva para comparação com o parecer humano.')});

let pieceToken=0,pieceJob=null,requestedPiece=new URLSearchParams(location.search).get('peca');
function clearPieces(){opts('pieceProject',[]);pieceToken++;pieceJob=null;for(const id of ['pieceBrief','pieceRequest'])$(id).value='';$('pieceStatus').textContent='';$('pieceView').replaceChildren();$('pieceEdit').hidden=true;opts('pieceSelect',[])}
function syncPieces(id,d){
 const old=$('pieceSelect').value,j=d.avulsaJobs?.find(j=>j.id===pieceJob)||d.avulsaJobs?.[0];opts('pieceSelect',(d.avulsas||[]).map(x=>[x.id,(x.test?'Ensaio · ':'')+x.kind+' · '+x.titulo]));
 if(d.avulsas?.some(p=>p.id===old))$('pieceSelect').value=old;
 if(requestedPiece&&d.avulsas?.some(p=>p.id===requestedPiece)){$('pieceSelect').value=requestedPiece;requestedPiece=null}
 if(pieceJob&&j?.id===pieceJob&&j.piece){$('pieceSelect').value=j.piece;pieceJob=null}
 $('pieceStatus').textContent=j?[j.state,j.error].filter(Boolean).join(' · '):'';
 showPiece().catch(e=>show(e.message))
}
async function showPiece(){const token=++pieceToken,id=$('pieceSelect').value,client=$('client').value;if(!id){$('pieceView').replaceChildren();$('pieceEdit').hidden=true;return}
 const v=await api('avulsa?cliente='+encodeURIComponent(client)+'&id='+encodeURIComponent(id));if(token!==pieceToken||client!==$('client').value)return;
 $('pieceView').innerHTML='<h3>'+esc(v.titulo)+'</h3>'+field('Situação',v.estado)+pre([v.abertura,v.corpo,v.final].filter(Boolean).join('\n\n'))+field('A conferir',v.pendencias)+field('Decisões da redação',v.explicacao)+field('Registros de tarefa',(v.tarefas||[]).map(t=>'#'+t.id+' · '+t.titulo+' · '+(t.projeto?'projeto '+t.projeto:'projeto a confirmar')).join(' / '))+field('Fontes usadas',v.fontes.join(', '))+(v.previousText?details('Texto completo antes da alteração',pre(v.previousText)):'')+claimView(v)+(v.versaoRetida?details('Texto retido pela conferência',pre([v.versaoRetida.abertura,v.versaoRetida.corpo,v.versaoRetida.final].filter(Boolean).join('\n\n'))+claimView(v.versaoRetida)):'')+meetingEvidence(v.packet.read_ai)+details('Dropbox e tarefas',evidence(v.packet.dropbox)+pre((v.packet.ekyte?.tasks||[]).filter(t=>v.fontes.includes('T'+t.id)).map(t=>t.id+' · '+t.title).join('\n')));
 $('pieceEdit').hidden=false
}
$('pieceSelect').onchange=()=>showPiece().catch(e=>show(e.message));
async function submitPiece(revise){const project=revise?'':resolveProject('pieceProject',$('pieceBrief').value);if(project===null)return;const client=$('client').value,x={client,project,kind:$('pieceKind').value,request:$(revise?'pieceRequest':'pieceBrief').value};if(revise)x.parent=$('pieceSelect').value;const j=await api('avulsa',x);if(client!==$('client').value)return;resetProject('pieceProject');pieceJob=j.id;await refresh()}
action('pieceCreate',()=>submitPiece(false));action('pieceRevise',()=>submitPiece(true));
