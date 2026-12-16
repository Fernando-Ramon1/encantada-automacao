const ext=/\.(docx?|md|txt|xlsx?|pdf|pptx?)$/i;
const {lerRevisaoDropbox}=require('../conector-leitura.cjs');
const privatePath=/contrat|financ|credencial|senha|curr[ií]cul|dados pessoais|fatur|or[cç]amento|ficha cadastral|_para_deletar|lista de presen[cç]a|pagamento|login|proposta comercial/i;
const editorial=/planeja|brief|pauta|roteiro|legenda|post|conte[uú]do|manual.*marca|institucional|identidade visual|apresenta[cç][aã]o|campanha|newsletter|linha editorial|branding|estrat[eé]gia|flyer|ebook|e-book|backdrop/i;
async function search(p,call,belongs,conferirDocumento=()=>true){
 const sources=[],notes=[],candidates=[],arts=[];
 const direct=await call('list_folder',{path:p.folder,recursive:false,max_results:600});
 const sample=(direct.entries||[]).find(e=>e.path?.endsWith('/'+e.name));
 const prefix=sample?.path.slice(0,-sample.name.length);
 let pages=0,examined=0,more=false,page=await call('list_folder',{path:p.folder,recursive:true,max_results:600});
 for(;;){
  for(const item of page.entries||[]){
   const display=item.path_display||(prefix&&item.path?.startsWith(prefix)?p.folder+'/'+item.path.slice(prefix.length):null);
   const e={...item,path_display:display};
   if(e.object_type!=='file'||!belongs(p,e.path_display)||privatePath.test(e.path_display))continue;
   examined++;
   const namedForClient=e.name.toLocaleLowerCase('pt-BR').includes(p.name.toLocaleLowerCase('pt-BR'));
   if(/\.(png|jpe?g)$/i.test(e.name)&&(/post|stor(?:ies|y)|carrossel|feed|campanha/i.test(e.path_display)||namedForClient)&&!/logo(?:tipo)?|brut[oa]s?|retratos?|banco de imagens|bastidores|fotografia|fotos originais/i.test(e.path_display))arts.push(e);
   if(!ext.test(e.name)||!editorial.test(e.path_display))continue;
   candidates.push(e);
  }
  pages++;more=page.has_more;if(!more||pages>=8)break;
  page=await call('list_folder',{cursor:page.cursor});
 }
 const score=e=>(/planeja|brief|pauta|roteiro/i.test(e.name)?10:0)+(editorial.test(e.name)?4:0);
 for(const e of candidates.sort((a,b)=>score(b)-score(a)||String(b.path_display).localeCompare(a.path_display)).slice(0,12)){
  if(require('./escopo.cjs').excluded(p,{title:e.name}))continue;
  try{
   const meta=(await call('get_file_metadata',{path_or_file_id:e.file_id})).file;
   if(!meta?.rev||!belongs(p,meta.path_display))continue;
   const data=await lerRevisaoDropbox(call,e.file_id,meta),body=String(data.text||'').trim();
   if(body.length<90||/não foi possível extrair|unable to extract/i.test(body.slice(0,160)))throw Error('Verificar o arquivo original');
   if(!conferirDocumento(e.file_id,e.name,meta.rev,body))continue;
   if(require('./escopo.cjs').excluded(p,{title:e.name,excerpt:body}))continue;
   sources.push({id:e.file_id,title:e.name,path:meta.path_display,rev:meta.rev,url:data.url,kind:'documento Dropbox',autoria:'Autoria intelectual sem confirmação',excerpt:body.slice(0,4500)});
   if(sources.length===4)break;
  }catch{
   try{const s=/\.(?:docx|pdf)$/i.test(e.name)&&await require('./ler-arte.cjs').read(p,e,call,belongs);if(s)sources.push(s);else notes.push('Leitura pendente de '+e.name)}catch{notes.push('Leitura local pendente de '+e.name)}
   if(sources.length===4)break;
  }
 }
 if(!sources.length&&arts.length){
  const {read}=require('./ler-arte.cjs');
  const groups=new Map();
  for(const e of arts.sort((a,b)=>a.path_display.localeCompare(b.path_display,'pt',{numeric:true}))){
   const key=e.path_display.replace(/\.(?:png|jpe?g)$/i,'').replace(/(\d)[_. -]\d{1,2}$/,'$1').replace(/[-_ ](?:l[aâ]mina|slide)[-_ ]?\d+$/i,'');
   if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);
  }
  const selected=[];for(let i=0;selected.length<8&&[...groups.values()].some(g=>i<g.length);i++)for(const [grupo,items] of groups)if(i<items.length)selected.push({e:items[i],grupo});
  for(const {e,grupo} of selected.slice(0,8)){
   try{const s=await read(p,e,call,belongs);if(s)sources.push({...s,grupoDaArte:grupo})}catch{notes.push('OCR pendente em '+e.name)}
   if(sources.length>=4)break;
  }
 }
 notes.push('Busca ampliada examinou '+examined+' arquivos acessíveis nos caminhos permitidos, '+candidates.length+' documentos candidatos e '+arts.length+' artes candidatas.'+(more?' Há páginas adicionais na pasta.':' A listagem chegou à última página.'));
 return {sources,notes};
}
module.exports={search};
