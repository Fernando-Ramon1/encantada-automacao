const {trechosLegenda}=require('./trechos-legenda.cjs');

function falasDaEquipe(texto){
 const legendadas=trechosLegenda(texto);
 if(legendadas.length)return legendadas;
 const linhas=texto.trim().split(/\r?\n/u).filter(l=>l.trim());
 const padrao=/^\s*((?:\d{1,2}:)?\d{1,2}:[0-5]\d(?:[.,]\d{1,3})?)\s*(?:→|–|—|--?>|-|a|até)\s*((?:\d{1,2}:)?\d{1,2}:[0-5]\d(?:[.,]\d{1,3})?)\s*(?:[|:–—-]\s*)?(.+)$/iu;
 const segundos=t=>t.replace(',','.').split(':').reduce((a,b)=>60*a+Number(b),0);
 const falas=[];
 for(const linha of linhas){
  const m=padrao.exec(linha);
  if(!m||segundos(m[1])>=segundos(m[2])||!/[\p{L}]/u.test(m[3]))return [];
  falas.push({inicio:m[1],fim:m[2],fala:m[3].trim()});
 }
 return falas;
}

function pedidoDeCortes(pedido){
 const texto=pedido.normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toLowerCase();
 const fonteExistente=/\b(?:bruto|ja gravad[oa]|gravamos|gravou|video (?:original|enviado|existente)|gravacao (?:original|enviada))\b/u.test(texto);
 const criacao=/\b(?:vamos gravar|ainda sera gravad[oa]|a ser gravad[oa]|(?:cria|crie|criar|produza|planeje) (?:um[a]? |o |a )?(?:novo |nova )?(?:video|reels?|roteiro original))\b/u.test(texto);
 if(criacao&&!fonteExistente)return false;
 const instrucoes=texto.replace(/\b(?:sem|nao (?:preciso|precisa|quero)(?: de)?)\s+(?:a |os )?(?:minutagem(?: exata| dos cortes)?|timecodes?)\b/gu,'');
 const falaOuTempo=/\b(?:(?:qual|quais) falas? (?:entram?|usar|recortar)|em quais tempos|onde (?:eu )?corto|timecodes?|minutagem (?:exata|dos cortes)|inicio e (?:o )?fim (?:de cada|das?) falas?)\b/u;
 return falaOuTempo.test(instrucoes)&&/\b(?:video|reels?|gravacao|podcast|bruto|entrevista|material gravado)\b/u.test(texto);
}

function material(pedido,docs){
 const rotulos=[...pedido.matchAll(/(?:^|\n)(?:trecho transcrito|transcri[çc][ãa]o)\s*:\s*/giu)];
 if(rotulos.length){
  const ultimo=rotulos.at(-1);
  const trecho=pedido.slice(ultimo.index+ultimo[0].length).split(/\n(?:Complemento do pedido|Pergunta anterior do fluxo):/iu)[0];
  const falas=falasDaEquipe(trecho);
  if(falas.length)return {falas,fonte:'B',origem:'Transcrição fornecida pela equipe'};
 }
 const ids=new Set([...pedido.matchAll(/\btarefa\s*#?\s*(\d{6,9})\b/giu)].map(m=>m[1]));
 const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toLowerCase().replace(/[^a-z0-9]+/gu,' ').trim();
 const solicitado=' '+normal(pedido)+' ';
 const legendas=docs.filter(d=>{
  if(!d.rev||!ids.has(String(d.task))||!/\.(?:srt|vtt)$/iu.test(d.path||''))return false;
  const nome=normal(d.path.split('/').at(-1).replace(/(?:[._-]pt(?:[._-]br)?)?\.(?:srt|vtt)$/iu,''));
  return nome.length>=4&&solicitado.includes(' '+nome+' ');
 });
 if(legendas.length===1){
  const [doc]=legendas, falas=trechosLegenda(doc.excerpt);
  if(falas.length)return {falas,fonte:doc.key,origem:doc.path};
 }
 return null;
}
function conferirEntrega(item,docs){
 const origem=material(item.request,docs);
 if(!origem||!Array.isArray(item.cortes)||!item.cortes.length)return {problema:'A versão não tem cortes vinculados à transcrição de origem.'};
 const corresponde=c=>origem.falas.some(f=>f.inicio===c.inicio&&f.fim===c.fim&&f.fala===c.fala);
 if(!item.cortes.every(corresponde)||!item.fontes?.includes(origem.fonte))return {problema:'A fala, a minutagem ou a referência da versão diverge da transcrição.'};
 const esperado=item.cortes.map(f=>f.inicio+' → '+f.fim+'\n'+f.fala).join('\n\n');
 if(item.corpo!==esperado||item.abertura||item.final)return {problema:'O texto exibido diverge dos cortes conferidos na origem.'};
 return {fonte:origem.origem,trechosConferidos:item.cortes};
}
module.exports={pedidoDeCortes,material,conferirEntrega};
