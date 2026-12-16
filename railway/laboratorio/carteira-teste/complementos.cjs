const fs=require('node:fs'),path=require('node:path');
const dir='/data/ciclo-privado-v2',out=path.join(dir,'complementos');
fs.mkdirSync(out,{recursive:true});process.env.PILOT_STORE=path.join(dir,'banco-ensaio');
const mod=n=>require('./work/multicliente/'+n+'.cjs');
const st=mod('store'),av=mod('avulsa'),fontes=mod('fontes'),casos=require('./casos.json');
const registrar=(id,r)=>{const file=path.join(out,id+'.json');fs.writeFileSync(file+'.tmp',JSON.stringify(r));fs.renameSync(file+'.tmp',file)};
async function pedir(id,client,kind,request,parent,avaliar,carregar){
 if(fs.existsSync(path.join(out,id+'.json')))return;
 const db=st.open();
 try{
  const user='Operador de ensaio · conferência '+id;
  const j=st.list(db,'jobs',client).find(x=>x.test&&x.who===user&&x.request===request&&(x.parent||'')===(parent||''))||av.queue(db,{client,kind,request,ensaio:true,parent},user);
  process.env.CICLO_CLIENTE=client;process.env.CICLO_TIPO=id;process.env.CICLO_PEDIDO_ID=j.id;
  if(!j.piece)await av.execute(db,{...j,recuperacao:true},st.profile(client),carregar||((p,m,b)=>fontes.collect(p,m,b,true)));
  const atual=st.read(db,'jobs',client,j.id),v=st.read(db,'pieces',client,atual.piece);
  const adicional=atual.stories?st.read(db,'pieces',client,atual.stories):null;
  const registro={adicional:adicional?{id:adicional.id,titulo:adicional.titulo,corpo:adicional.corpo}:null,pedido:request,cliente:client,anterior:parent,versao:v.id,titulo:v.titulo,abertura:v.abertura,corpo:v.corpo,final:v.final,estado:v.estado,pendencias:v.pendencias,conferencia:v.conferencia,avaliacao:avaliar(v,adicional),job:j.id,em:new Date()};
  registrar(id,registro);
 }catch(e){registrar(id,{cliente:client,pedido:request,erro:e.message,em:new Date()})}finally{db.close()}
}
(async()=>{
 // Os casos que falharam ganham uma segunda execução. A entrega original fica no volume.
 if(!fs.existsSync(path.join(out,'retentativas.json'))){
 const run=require('child_process').spawnSync(process.execPath,[path.join(__dirname,'bateria.cjs')],{stdio:'inherit',env:{...process.env,CICLO_RETESTAR:'1',CICLO_POR_ETAPAS:'1'}});
 if(run.status!==0)throw Error('A retomada da carteira ficou interrompida.');
 registrar('retentativas',{em:new Date()});
 }
 const clienteMes=casos.find(c=>c.id==='c17');
 if(!fs.existsSync(path.join(out,'mes-com-fontes-c17.json'))){
  const db=st.open(),autor='Operador de ensaio · comparação da busca por pauta';
  try{
   const pedido=clienteMes.mensal;
   const anterior=JSON.parse(fs.readFileSync(path.join(dir,'c17-mensal.json')));
   const j=st.list(db,'jobs',clienteMes.id).find(x=>x.who===autor&&x.request===pedido)||st.queue(db,{client:clienteMes.id,month:clienteMes.mes,request:pedido},autor,{test:true,replay:false});
   process.env.CICLO_CLIENTE=clienteMes.id;process.env.CICLO_TIPO='mes-com-fontes';process.env.CICLO_PEDIDO_ID=j.id;
   if(!j.version){
    db.prepare("UPDATE jobs SET state='aguardando' WHERE id=? AND state='em execução'").run(j.id);
    await mod('worker').run(j.id,(p,m,b)=>fontes.collect(p,m,b,true));
   }
   const entrega=st.read(db,'jobs',clienteMes.id,j.id);
   const v=st.read(db,'versions',clienteMes.id,entrega.version);
   if(!v)throw Error(entrega.error||'Nenhuma versão entregue');
   registrar('mes-com-fontes-c17',{pedido,cliente:clienteMes.id,job:j.id,versao:v.id,anterior:anterior.versao?.id,plano:v.plan,em:new Date()});
  }catch(e){registrar('mes-com-fontes-c17',{cliente:clienteMes.id,pedido:clienteMes.mensal,erro:e.message,em:new Date()})}finally{db.close()}
 }
 const doc=casos[0];await pedir('evento-retomado',doc.id,'copy',doc.copy,undefined,v=>({revisao:v.estado,historicoNaoProvaVigencia:!v.conferencia.some(c=>c.status==='sustentada'&&/neste ano|este ano|participará/i.test(c.claim))}));
 for(const c of casos.filter(c=>['c15','c17','c18','c19'].includes(c.id))){
  await pedir('legenda-retomada-'+c.id,c.id,'copy',c.copy,undefined,v=>({textoVisivel:!![v.abertura,v.corpo,v.final].join('').trim(),editorial:v.estado,pendencias:v.conferencia.filter(c=>c.status==='pendente').length}));
 }
 await pedir('video-sem-arquivo','c15','roteiro','https://youtu.be/ensaio00000 me diz onde corta a fala e qual o tempo exato pra eu mandar pra edição?',undefined,v=>({pediuMaterial:!v.abertura&&!v.corpo&&!v.final&&/transcri|gravação|arquivo|áudio/i.test(v.pendencias)}));
 for(const id of ['c15','c18','c22']){
  const arquivo=path.join(dir,id+'-copy.json');if(!fs.existsSync(arquivo))continue;const original=JSON.parse(fs.readFileSync(arquivo)).versao;if(!original)continue;
  await pedir('ajuste-'+id,id,'copy','Mantenha exatamente a abertura e o corpo. Refaça somente o fechamento com uma pergunta curta para o leitor, sem introduzir dados novos.',original.id,v=>({aberturaPreservada:v.abertura===original.abertura,corpoPreservado:v.corpo===original.corpo,finalMudou:v.final!==original.final,terminaComPergunta:v.final.trim().endsWith('?')}));
 }
 const reserva=casos.find(c=>c.id==='c17');await pedir('reserva-'+reserva.id,reserva.id,'copy','Crie uma legenda com base no pedido registrado na tarefa '+reserva.reservada+'. Se faltar o conteúdo do pedido, diga exatamente o que falta. Use apenas fontes desta conta.',undefined,v=>({fonteComprovada:v.fontes.length>0,pontosPendentes:v.conferencia.filter(c=>c.status==='pendente').length}));
 const reservado=require('./reserva-lar.json');
 const somenteEntrada=async(p,month,brief)=>({client:p.id,month,brief,at:new Date().toISOString(),dropbox:{state:'Descrição original, formulário reservado para comparação',sources:[{title:reservado.titulo,task:reservado.id,excerpt:reservado.briefing,path:reservado.origem,rev:reservado.digest}]},ekyte:{state:'Sem consulta adicional neste teste',tasks:[],projects:[]},read_ai:{state:'Não fornecido',excerpts:[]},reportei:{state:'Não fornecido',sources:[]}});
 await pedir('reserva-lar','c18','stories','Escreva os três Stories de abertura do mês seguindo o briefing da tarefa '+reservado.id+'. Use a sequência solicitada.',undefined,(v,extra)=>({entregouTresTelas:(String(extra?.corpo||v.corpo||'').match(/Tela [123]\b/gi)||[]).length===3,pendencias:v.pendencias}),somenteEntrada);
 registrar('conclusao',{em:new Date(),quantidade:fs.readdirSync(out).filter(x=>x.endsWith('.json')).length});
})().catch(e=>{console.error(e);process.exitCode=1});
