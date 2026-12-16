const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
async function read(p,e,call,belongs,{textoParaSelecao=false}={}){
 const document=/\.(?:docx|pdf)$/i.test(e.name),max=(document?48:5)*1024*1024;
 const meta=(await call('get_file_metadata',{path_or_file_id:e.file_id})).file;
 if(!meta?.rev||!belongs(p,meta.path_display)||meta.size>max)return null;
 const f=(await call('download_link',{entries:[e.file_id],expiration_in_sec:60})).entries?.[0];
 if(!f?.download_url||f.id!==e.file_id||!f.size||f.size>max||(meta.size&&meta.size!==f.size)||(meta.content_hash&&meta.content_hash!==f.content_hash))return null;
 const r=await fetch(f.download_url,{signal:AbortSignal.timeout(document?120000:30000)});
 if(!r.ok)return null;
 const blocks=[];let total=0;
 for await(const block of r.body){total+=block.length;if(total>max)return null;blocks.push(block)}
 const bytes=Buffer.concat(blocks);if(total!==f.size)return null;
 // Dropbox's content hash hashes each four-MiB block, then the concatenated digests.
 const hash=crypto.createHash('sha256');
 for(let i=0;i<bytes.length;i+=4194304)hash.update(crypto.createHash('sha256').update(bytes.subarray(i,i+4194304)).digest());
 const contentHash=hash.digest('hex');if(!f.content_hash||contentHash!==f.content_hash)return null;
 const latest=(await call('get_file_metadata',{path_or_file_id:e.file_id})).file;
 if(latest?.rev!==meta.rev||latest.path_display!==meta.path_display||(latest.content_hash&&latest.content_hash!==contentHash))return null;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'encantada-ocr-')),image=path.join(dir,'arte'+path.extname(e.name));
 try{
  fs.writeFileSync(image,bytes);
  if(document){
   const ps='(Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation';
   const python=process.platform==='win32'?path.join(execFileSync('powershell.exe',['-NoProfile','-Command',ps],{encoding:'utf8',windowsHide:true,timeout:15000}).trim(),'dependencies/python/python.exe'):'python3';
   const result=JSON.parse(execFileSync(python,[path.join(__dirname,'ler-documento.py'),image],{encoding:'utf8',windowsHide:true,timeout:210000,stdio:['ignore','pipe','ignore']}));
   if(result.text.trim().length<90||result.text.split(/\s+/).length<15)return null;
   return {id:e.file_id,title:e.name,kind:result.kind,path:meta.path_display,rev:meta.rev,contentHash,url:meta.url,atualizado:meta.modified_time,autoria:'Sem autoria textual confirmada',excerpt:textoParaSelecao?result.text:result.text.slice(0,4500),limite:'Amostra do documento histórico. Conferir páginas e vigência antes de usar na campanha.'};
  }
  const windows=process.platform==='win32';
  const excerpt=execFileSync(windows?'powershell.exe':'tesseract',windows?['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'texto-da-arte.ps1'),'-Imagem',image]:[image,'stdout','-l','por'],{encoding:'utf8',windowsHide:true,timeout:30000,stdio:['ignore','pipe','ignore']}).trim();
  if(excerpt.length<70||excerpt.split(/\s+/).length<12)return null;
  return {id:e.file_id,title:e.name,kind:'texto de arte · OCR local',path:meta.path_display,rev:meta.rev,contentHash,url:meta.url,atualizado:meta.modified_time,autoria:'Sem autoria textual confirmada',excerpt:excerpt.slice(0,2500),limite:'OCR automático da arte. Conferir a imagem antes de citar literalmente; vigência, publicação e aprovação pendentes.'};
 }finally{if(fs.existsSync(image))fs.unlinkSync(image);fs.rmdirSync(dir)}
}
module.exports={read};
