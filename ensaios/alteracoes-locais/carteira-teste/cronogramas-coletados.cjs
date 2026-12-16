const {lerRevisaoDropbox}=require('./work/conector-leitura.cjs');
const {createHash}=require('node:crypto');
const normal=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/gu,'');
function lerPlano(texto,perfil){
 const linhas=texto.split(/\r?\n/u);
 const cabecalho=linhas.findIndex(l=>l.includes('ID\tTítulo da Tarefa\tResponsável\tInício\tConclusão'));
 if(cabecalho<0)return;
 const topo=linhas.slice(0,cabecalho),cliente=topo.find(l=>/^\s*Cliente\t/iu.test(l))?.trim().split('\t')[1];
 const nomes=[perfil.name,perfil.dossier.split('/').pop().replace(/_\d+$/u,'')];
 if(!cliente||!nomes.some(n=>normal(n)===normal(cliente)))return;
 const titulo=topo.map(l=>l.trim()).find(l=>!l.includes('\t')&&/\b(?:planejamento|calendário editorial)\b/iu.test(l));
 if(!titulo)return;
 const meses='janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
 const nomesDoTitulo=titulo.toLowerCase().match(/\p{L}+/gu)||[];
 const mesesDoTitulo=meses.filter(m=>nomesDoTitulo.includes(m));
 const datasDoProjeto=topo.map(l=>/^\s*(?:Início|Término)\t\d{2}\/(\d{2})\/(20\d{2})\s*$/iu.exec(l)).filter(Boolean);
 const mes=String(meses.indexOf(mesesDoTitulo[0])+1).padStart(2,'0');
 const anosNoTitulo=[...new Set(titulo.match(/\b20\d{2}\b/gu)||[])];
 const anosNasDatas=[...new Set(datasDoProjeto.filter(d=>d[1]===mes).map(d=>d[2]))];
 const anos=anosNoTitulo.length?anosNoTitulo:anosNasDatas;
 const periodo=mesesDoTitulo.length===1&&anos.length===1&&(!anosNasDatas.length||anosNasDatas.every(a=>a===anos[0]))?anos[0]+'-'+mes:null;
 const fichas=[];let ficha;
 for(const linha of linhas.slice(cabecalho+1)){
  if(linha.includes('ID\tTítulo da Tarefa\tResponsável\tInício\tConclusão'))break;
  const inicio=/^\t*(?:Semana[^\t]*\t)?(\d+)\t(\[[^\]\t]+\][^\t]*)(.*)$/iu.exec(linha);
  if(inicio){
   ficha={numero:inicio[1],titulo:inicio[2].trim(),conteudo:[]};fichas.push(ficha);
  }
  if(!ficha)continue;
  const resto=inicio?inicio[3]:linha;
  const datas=/\t[^\t]*\t(\d{2}\/\d{2}\/\d{4})\t(\d{2}\/\d{2}\/\d{4})(?:\t([^\t]*))?(?:\t|$)/u.exec(resto);
  if(datas){
   if(resto.slice(0,datas.index).trim())ficha.conteudo.push(resto.slice(0,datas.index).trim());
   ficha.conclusao=datas[2];
   if(/\tConclusão\tEtapa(?:\t|$)/iu.test(linhas[cabecalho])&&datas[3]?.trim())ficha.etapa=datas[3].trim();
   ficha=null;
  }else if(!inicio)ficha.conteudo.push(linha);
 }
 if(!fichas.length)return;
 const linhasComPrazo=[];
 for(const f of fichas){
  if(!f.conclusao||fichas.filter(o=>o.numero===f.numero).length!==1)continue;
  const iso=f.conclusao.split('/').reverse().join('-'),data=new Date(iso+'T12:00:00Z');
  if(!Number.isFinite(data.valueOf())||data.toISOString().slice(0,10)!==iso)continue;
  linhasComPrazo.push({id:f.numero,title:f.titulo,date:iso,brief:f.conteudo.join('\n').trim(),origemDoNumero:'Linha do cronograma',...(f.etapa?{etapaNaPlanilha:f.etapa}:{})});
 }
 const pautas=fichas.map(f=>{
  const acoes=f.conteudo.map(l=>l.trim()).filter(l=>/^(?:CTA|Ação esperada|Chamada para ação)\s*:\s*\S/iu.test(l)&&l.length<=600);
  return {linha:f.numero,titulo:f.titulo,...(f.etapa?{etapaNaPlanilha:f.etapa}:{}),...(acoes.length?{acoes:[...new Set(acoes)]}:{})};
 });
 return {titulo,periodo,pautas,linhasComPrazo,texto:fichas.map(f=>[f.numero+' · '+f.titulo,f.conteudo.join('\n').trim()].filter(Boolean).join('\n')).join('\n\n')};
}
async function consultarCronogramas(perfil,call){
 const planos=[];let incompleta=false;
 if(!perfil.dossier)return {planos,incompleta};
 const pasta=perfil.dossier+'/BASE_OPERACIONAL',vistos=new Set();
 async function lerRecibo(f){
   const meta=(await call('get_file_metadata',{path_or_file_id:f.id})).file;
   if(meta?.path_display!==f.path_display||!meta.rev)throw Error('Recibo alterado durante a consulta.');
   const r=JSON.parse((await lerRevisaoDropbox(call,f.id,meta)).text),d=r.representacao;
   if(r.workspace!==perfil.workspace||!Number.isSafeInteger(r.projeto)||!d?.id||!d.rev||!d.caminho?.startsWith(pasta+'/PROJETO_'+r.projeto+'_')||!d.caminho.endsWith('.xlsx'))return;
   const arquivo=(await call('get_file_metadata',{path_or_file_id:d.id})).file;
   if(arquivo?.rev!==d.rev||arquivo.path_display!==d.caminho)throw Error('A planilha diverge do recibo.');
   const doc=lerPlano((await lerRevisaoDropbox(call,d.id,arquivo)).text,perfil);
   if(!doc)return;
   const chave=createHash('sha256').update(JSON.stringify([d.id,d.rev])).digest('hex');
   return {id:'orig-db-'+chave,arquivoDropbox:d.id,title:doc.titulo,origin:'Dropbox',source:d.caminho,revision:d.rev,recibo:meta.path_display,revisaoRecibo:meta.rev,project:r.projeto,periodo:doc.periodo,pautas:doc.pautas,rows:doc.linhasComPrazo.map(l=>({...l,source:d.caminho})),text:doc.texto};
 }
 let pagina=await call('search',{path:pasta,query:'CRONOGRAMA',filename_only:true,file_extensions:['json'],max_results:100});
 while(true){
  const candidatos=[];
  for(const f of pagina.results||[]){
   if(vistos.has(f.id)||!f.path_display?.startsWith(pasta+'/')||!/^RECIBO_.+_PROJETO_\d+_CRONOGRAMA_/iu.test(f.title))continue;
   vistos.add(f.id);candidatos.push(f);
  }
  for(let i=0;i<candidatos.length;i+=3){
   for(const item of await Promise.allSettled(candidatos.slice(i,i+3).map(lerRecibo))){
    if(item.status==='rejected')incompleta=true;
    else if(item.value&&!planos.some(p=>p.id===item.value.id))planos.push(item.value);
   }
  }
  if(!pagina.has_more)break;
  try{pagina=await call('search',{cursor:pagina.cursor})}catch{incompleta=true;break}
 }
 return {planos,incompleta};
}
async function consultarComDocumentos(perfil,call,lerDocumentos){
 const [pasta,arquivo]=await Promise.allSettled([lerDocumentos(),consultarCronogramas(perfil,call)]);
 if(pasta.status==='rejected'&&arquivo.status==='rejected')throw pasta.reason;
 const documentos=pasta.status==='fulfilled'?pasta.value:{sources:[],state:'Pasta do cliente indisponível'};
 const cronos=arquivo.status==='fulfilled'?arquivo.value:{planos:[],incompleta:true};
 const estado=[documentos.state,cronos.planos.length?cronos.planos.length+' cronograma(s) de projeto':null,cronos.incompleta?'consulta aos cronogramas incompleta':null].filter(Boolean).join(' · ');
 return {documentos:{...documentos,state:estado,incompleta:!!documentos.incompleta||pasta.status==='rejected'||cronos.incompleta},planos:cronos.planos};
}
function historicoMensal(planos,mes){
 return planos.filter(p=>p.periodo&&p.periodo<mes).map(p=>({id:p.arquivoDropbox,path:p.source,revisao:p.revision,recibo:p.recibo,revisaoRecibo:p.revisaoRecibo,projeto:p.project,periodo:p.periodo,documento:p.title,pautas:p.pautas}));
}
module.exports={consultarCronogramas,lerPlano,consultarComDocumentos,historicoMensal};
