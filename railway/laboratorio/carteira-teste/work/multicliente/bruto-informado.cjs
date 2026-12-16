const {belongs}=require('./fontes.cjs');
const {excluded}=require('./escopo.cjs');
const {readConnector}=require('../conector-leitura.cjs');
const path=require('node:path').posix;

async function legendaDoBruto(file,call){
 const pasta=path.dirname(file.path_display),nome=path.parse(file.name).name.normalize('NFC').toLowerCase();
 const itens=new Map();
 let pagina=await call('search',{path:pasta,query:path.parse(file.name).name,file_extensions:['srt','vtt'],max_results:100});
 for(;;){
  for(const f of pagina.results||[]){
   const base=f.title?.normalize('NFC').toLowerCase().replace(/(?:[._-]pt(?:[._-]br)?)?\.(?:srt|vtt)$/u,'');
   if(/\.(?:vtt|srt)$/iu.test(f.title)&&base===nome&&path.dirname(f.path_display||'')===pasta)itens.set(f.id,f);
  }
  if(!pagina.has_more&&!pagina.cursor)break;
  if(!pagina.cursor)return {estado:'Busca de legendas incompleta.'};
  pagina=await call('search',{cursor:pagina.cursor});
 }
 if(itens.size!==1)return {estado:itens.size?'Há mais de uma legenda correspondente na pasta. Informe qual usar.':'Nenhuma legenda SRT ou VTT com o mesmo nome localizada na pasta.'};
 const [f]=itens.values();
 const metadados=async()=>(await call('get_file_metadata',{path_or_file_id:f.id})).file;
 const m=await metadados();
 if(m?.id!==f.id||!m.rev||m.path_display!==f.path_display)return {estado:'Identidade da legenda a conferir.'};
 const resposta=await call('fetch',{id:f.id});
 const texto=String(resposta.text||'').trim();
 if(!require('./trechos-legenda.cjs').trechosLegenda(texto.slice(0,8000)).length)return {estado:'A legenda localizada não contém um trecho legível com minutagem.'};
 const confirmado=await metadados();
 if(confirmado?.rev!==m.rev||confirmado.path_display!==m.path_display)return {estado:'A legenda mudou durante a leitura. Confira a revisão.'};
 return {estado:'Legenda com minutagem localizada junto ao bruto.',arquivo:m.id,caminho:m.path_display,revisao:m.rev,trecho:texto.slice(0,8000),parcial:texto.length>8000};
}

async function conferirBruto(perfil,pedido,conectar=readConnector){
 const [instrucao,...linhas]=pedido.split(/\r?\n/u);
 if(!/^Na pauta \d+, atualize somente .+ com a informação enviada pela equipe\.$/u.test(instrucao))return;
 const indicados=[...new Set(linhas.map(l=>l.trim()).filter(l=>/\.(?:mp4|mov|m4v|webm|wav|mp3)$/iu.test(l)&&(l.startsWith('/')||!/[\\/:]/u.test(l))))];
 if(!indicados.length)return;
 if(indicados.length>1)return {estado:'Mais de um arquivo indicado. Informe qual corresponde a esta pauta.'};
 const indicado=indicados[0],absoluto=indicado.startsWith('/');
 if(!perfil.folder||absoluto&&(indicado.split('/').some(s=>s==='..'||s==='.')||!belongs(perfil,indicado)))return {estado:'Caminho fora da pasta deste cliente.'};
 const normal=s=>s.normalize('NFC').toLowerCase();
 try{
  return await conectar('dropbox',async call=>{
   let caminho=indicado;
   if(!absoluto){
    const encontrados=new Set();
    let pagina=await call('search',{path:perfil.folder,query:indicado,file_extensions:[indicado.split('.').at(-1).toLowerCase()],max_results:100});
    for(;;){
     for(const f of pagina.results||[])if(normal(f.title)===normal(indicado)&&belongs(perfil,f.path_display)&&!excluded(perfil,{title:f.title,path:f.path_display}))encontrados.add(f.path_display);
     if(encontrados.size>1)return {estado:'Há arquivos com o mesmo nome. Informe o caminho completo de um deles.',opcoes:[...encontrados]};
     if(!pagina.has_more&&!pagina.cursor)break;
     if(!pagina.cursor)return {estado:'Busca incompleta. Informe o caminho completo do arquivo.'};
     pagina=await call('search',{cursor:pagina.cursor});
    }
    if(!encontrados.size)return {estado:'A busca não localizou esse nome na pasta do cliente. Confira o nome ou informe o caminho completo.'};
    caminho=[...encontrados][0];
   }
   const {file}=await call('get_file_metadata',{path_or_file_id:caminho});
   if(!file?.id||!file.rev||!belongs(perfil,file.path_display)||normal(file.path_display)!==normal(caminho)||excluded(perfil,{title:file.name,path:file.path_display}))return {estado:'Arquivo sem confirmação na pasta deste cliente.'};
   let legenda;
   try{legenda=await legendaDoBruto(file,call)}catch{legenda={estado:'Consulta à legenda indisponível.'}}
   return {estado:'Localizado no Dropbox. Conteúdo audiovisual ainda sem conferência.',arquivo:file.id,caminho:file.path_display,revisao:file.rev,legenda};
  });
 }catch{return {estado:'A consulta ao Dropbox não confirmou o arquivo.'}}
}
function fonteDaLegenda(ficha){
 const legenda=ficha.materialInformado?.bruto?.legenda;
 if(!legenda?.arquivo||!legenda.revisao||!legenda.trecho)return;
 const bruto=ficha.materialInformado.bruto;
 return {id:'S'+ficha.numero,type:'legenda transcrita',title:path.basename(legenda.caminho),text:legenda.trecho,caminho:legenda.caminho,rev:legenda.revisao,arquivo:legenda.arquivo,arquivoBruto:bruto.arquivo,revisaoBruto:bruto.revisao};
}
function pautaDeOrigem(pauta,pecas){
 const numero=pauta.cronograma?.pautaBaseDaData;
 if(!numero||![pauta.cronograma?.nome,pauta.titulo].some(t=>/\bpost de citação\b/iu.test(t||'')))return;
 return pecas.find((p,i)=>p!==pauta&&String(p.numero??(i+1))===String(numero));
}
function episodioDaPauta(pauta,pecas){
 const origem=pautaDeOrigem(pauta,pecas);
 return [origem?.cronograma?.nome,origem?.titulo].find(t=>/\b(?:ep\.?|episódio)\s*\d+\b/iu.test(t||''));
}
function legendasDaPauta(pauta,pecas){
 const origem=pautaDeOrigem(pauta,pecas);
 return [pauta,origem].filter(Boolean).map(fonteDaLegenda).filter(Boolean);
}
function reconciliarCitacoes(pauta,atuais,versaoAnterior){
 if(!pauta.conferencia?.some(c=>c.status==='sustentada'&&/^S\d+$/u.test(c.id)))return pauta;
 const anterior=versaoAnterior?.pecas.find(p=>p.numero===pauta.numero);
 const antigas=anterior?legendasDaPauta(anterior,versaoAnterior.pecas):[];
 const conferencia=pauta.conferencia.map(c=>{
  if(c.status!=='sustentada'||!/^S\d+$/u.test(c.id))return c;
  const antiga=antigas.find(f=>f.id===c.id),atual=atuais.find(f=>f.id===c.id);
  const revisao=c.revisaoDaTranscricao||antiga?.rev,caminho=c.caminhoDaTranscricao||antiga?.caminho,arquivo=c.arquivoDaTranscricao||antiga?.arquivo;
  const arquivoBruto=c.arquivoBruto||antiga?.arquivoBruto,revisaoBruto=c.revisaoBruto||antiga?.revisaoBruto;
  if(revisao&&caminho&&atual?.rev===revisao&&atual.caminho===caminho&&(!arquivo||atual.arquivo===arquivo)&&(!arquivoBruto||atual.arquivoBruto===arquivoBruto)&&(!revisaoBruto||atual.revisaoBruto===revisaoBruto))return c;
  return {field:c.field,claim:c.claim,status:'pendente',motivo:revisao?'O arquivo de origem desta fala mudou. Confira novamente o trecho da pauta.':'Falta identificar a transcrição usada nesta versão. Confira a fala antes de reutilizá-la.',
   fonteAnterior:{id:c.id,trecho:c.quote,revisao,caminho,arquivo,arquivoBruto,revisaoBruto}};
 });
 if(conferencia.every((c,i)=>c===pauta.conferencia[i]))return pauta;
 return {...pauta,conferencia,fontes:require('./afirmacoes.cjs').ids(conferencia)};
}
module.exports={episodioDaPauta,conferirBruto,fonteDaLegenda,legendasDaPauta,reconciliarCitacoes};
