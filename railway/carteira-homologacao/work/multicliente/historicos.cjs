const {snapshot,assess}=require('./cobertura.cjs');
const plain=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
async function attach(p,sources,call){
 const matrix=snapshot();
 for(const s of sources.filter(s=>s.task)){
  s.cobertura=assess(s.task,matrix);s.revisoes=[];
  if(!s.path?.startsWith(p.dossier+'/TAREFAS/'))throw Error('Dossiê fora do cliente.');
  const dir=s.path.slice(0,s.path.lastIndexOf('/'));
  const files=[];let page=await call('list_folder',{path:dir,recursive:false,max_results:600});
  for(;;){files.push(...page.entries);if(!page.has_more)break;page=await call('list_folder',{cursor:page.cursor})}
  for(const f of files.filter(f=>/^DROPBOX_RECEIPT_/.test(f.name)).sort((a,b)=>b.name.localeCompare(a.name)).slice(0,3)){
   try{const receipt=JSON.parse((await call('fetch',{id:f.file_id})).text);
    if(Number(receipt.task_id)!==s.task)continue;
    const recorded=receipt.files?.find(a=>/_TRANSCRIPTION_/.test(a.name)&&files.some(x=>x.file_id===a.file_id));
    if(!recorded?.revision)continue;
    const meta=(await call('get_file_metadata',{path_or_file_id:recorded.file_id})).file;
    if(meta.rev!==recorded.revision||!meta.path_display.startsWith(dir+'/'))continue;
    const raw=JSON.parse((await call('fetch',{id:recorded.file_id})).text);
    if(+raw.task_id!==s.task||+raw.form_id!==+receipt.form_id)continue;
    const events=(raw.events||[]).slice(0,12).map(e=>typeof e==='string'?e:JSON.stringify(e)).map(e=>plain(e).slice(0,1200));
    s.revisoes.push({formulario:raw.form_id,recibo:f.file_id,transcricao:recorded.file_id,rev:meta.rev,eventos:events,limite:receipt.coverage||raw.coverage||'Visibilidade parcial'});
   }catch(e){s.limiteHistorico='Falha na conferência de recibo ou transcrição.'}
  }
 }
 return sources;
}
module.exports={attach};
