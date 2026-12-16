const {dadosEmAberto}=require('./revisao-linguagem.cjs');
function recebimentoDoMaterial(frase){
 const texto=String(frase||'').toLocaleLowerCase('pt-BR');
 if(!/\b(?:bruto|brutos|material|materiais|arquivos?|fotos?|filmagens?)\b/u.test(texto))return '';
 const verbo=/\b(?:(?:já |ainda )?(?:não\s+)?(?:foi|foram)\s+(?:recebid[oa]s?|entregues?)|(?:ainda\s+)?(?:não\s+)?recebemos)\b/u.exec(texto);
 if(!verbo||/\?\s*$/u.test(texto)||/\bse\b[^.!?;]{0,100}$/u.test(texto.slice(0,verbo.index)))return '';
 return verbo[0].includes('não')?'pendente':'recebido';
}
function situacoesDoMaterial(validar){
 return String(validar||'').split(/(?<=[.!?;])\s+|\n+/u).filter(recebimentoDoMaterial);
}
function vigenciasDoMaterial(validar){
 const afirmacoes=[];
 for(const frase of String(validar||'').split(/(?<=[.!?;])\s+|\n+/u)){
  for(const trecho of frase.split(/,?\s+(?:mas|porém|contudo)\s+/iu)){
   if(!/\b(?:acervo|referências?|materia(?:l|is)|autorizaç(?:ão|ões)|licenças?|imagens|imagem|fotos?)\b/iu.test(trecho))continue;
   const verbo=/\b(?:est[áã]o?|continua[m]?|permanece[m]?)\s+(?:vigentes?|v[áa]lid[oa]s?|autorizad[oa]s?)\b/iu.exec(trecho);
   if(verbo&&!trecho.trimEnd().endsWith('?')&&!/\b(?:se|caso|quando)\b[^.!?;]*$/iu.test(trecho.slice(0,verbo.index)))afirmacoes.push(trecho.trim());
  }
 }
 return afirmacoes;
}
function conferirResumoDoMaterial(pendencias,documentos){
 return pendencias.map(linha=>{
  const estado=/^(?:o\s+)?(material bruto|arquivos? brutos?|gravaç(?:ão|ões)|filmagens?)\s+(?:(?:está|estão|continua|continuam)\s+)?(?:ainda\s+)?pendentes?\s+(para|d[oa]s?)\s+(.+)$/iu.exec(linha.trim());
  if(!estado)return linha;
  // Uma comprovação nominal precisa vincular o estado à mesma peça. Uma
  // condição do cronograma ou o material de outro episódio não basta.
  const escopo=estado[3].replace(/\s*\([^)]*\)\s*[.!]?$/u,'').replace(/[.!]$/u,'').trim();
  const normal=s=>String(s||'').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();
  const busca=normal(linha.slice(0,linha.indexOf(estado[3]))+escopo);
  const fonte=documentos.find(d=>d.id&&String(d.trecho||'').split(/[\n\r]+/u).some(s=>normal(s).replace(/[.!]$/u,'')===busca));
  if(fonte)return 'Conferir a situação atual. '+fonte.id+' registrou “'+linha.slice(0,linha.indexOf(estado[3]))+escopo+'”.';
  return 'Confirmar o recebimento de '+estado[1].toLocaleLowerCase('pt-BR')+' para '+estado[3];
 });
}
function periodoDocumentado(prova,data){
 if(!/^\d{4}-\d{2}-\d{2}$/u.test(data||''))return false;
 const diaISO=s=>{
  const m=/^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(s);
  const iso=m?[m[3],m[2],m[1]].join('-'):s;
  const dia=new Date(iso+'T00:00:00Z');
  return Number.isFinite(dia.getTime())&&dia.toISOString().slice(0,10)===iso?iso:null;
 };
 if(!diaISO(data))return false;
 const texto=prova.toLocaleLowerCase('pt-BR').trim().replace(/[.!]$/u,'');
 if(/[?;]|\b(?:exceto|salvo|desde que|somente se|apenas se|prorrog|revog|a confirmar)\b/u.test(texto))return false;
 const formato='(\\d{2}/\\d{2}/\\d{4}|\\d{4}-\\d{2}-\\d{2})';
 const intervalo=new RegExp('\\bde '+formato+' (?:até|a) '+formato+'$','u').exec(texto);
 if(intervalo){
  const inicio=diaISO(intervalo[1]),fim=diaISO(intervalo[2]);
  return !!inicio&&!!fim&&inicio<=data&&data<=fim;
 }
 const pontual=new RegExp('\\b(?:para|no dia|para o dia|para a publicação de) '+formato+'$','u').exec(texto);
 if(pontual)return diaISO(pontual[1])===data;
 const mes=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(data+'T00:00:00Z'));
 return new RegExp('\\b(?:para|durante|para o mês de|para a publicação de|durante o mês de) '+mes+'$','u').test(texto);
}
function conferirPendencias(registros,validar,data){
 const dependeDeConfirmacao=String(validar||'').split(/[.!?\n]/u).some(t=>/necessidade|itens?\b/iu.test(t)&&/depend.{0,25}confirma|precisa.{0,16}confirm|deve.{0,16}confirm|a confirmar|ainda.{0,14}confirm|sem confirma|conferir|validar|confirmar/iu.test(t));
 return registros.map(r=>{
  if(r.field==='vigenciaDoMaterial'){
   const prova=String(r.quote||'');
   const mencionaAutorizacao=vigenciasDoMaterial(prova).length>0||/\b(?:autorizamos|autorizo|permitimos|uso autorizado|licença válida)\b/iu.test(prova);
   if(r.status==='sustentada'&&mencionaAutorizacao&&!/\b(?:não|sem|revogad[oa]|expirad[oa])\b/iu.test(prova)&&periodoDocumentado(prova,data))return r;
   return {...r,status:'pendente',motivo:'Conferir a vigência ou autorização de uso deste material para a peça e o período. '+(r.motivo||'')};
  }
  if(r.field==='situacaoDoMaterial'){
   const estado=recebimentoDoMaterial(r.claim);
   if(estado&&r.status==='sustentada'&&recebimentoDoMaterial(r.quote)===estado)return r;
   return {field:r.field,claim:r.claim,status:'pendente',motivo:'O cronograma pode exigir o material bruto. Confirme o recebimento desta peça em um registro antes de declarar a situação.',parecerAnterior:r};
  }
  if(r.field!=='copy'||r.creditoEmAberto)return r;
  const texto=r.claim||'',lacunas=dadosEmAberto(texto);
  const declaraNecessidade=/(?:^|[.!;:]\s*)(?:nesta semana,?\s*|neste mês,?\s*|hoje,?\s*|atualmente,?\s*)?(?:há (?:uma )?necessidade|existe (?:uma )?necessidade|[oa]\s+[^,.!?]{1,65}\s+(?:precisa|necessita) de\b)|\bhá clareza sobre a necessidade real/iu.test(texto);
  if(!lacunas.length&&(!dependeDeConfirmacao||!declaraNecessidade||texto.trim().endsWith('?')))return r;
  const motivo=lacunas.length?'O texto público contém dados ainda por confirmar: '+lacunas.join(', ')+'.':'A copy afirma uma necessidade atual que a própria ficha deixa para confirmação.';
  return {field:r.field,claim:r.claim,status:'pendente',motivo,parecerAnterior:r};
 });
}
function bloqueioDaFicha(validar){
 const frases=String(validar||'').split(/(?<=[.!?])\s+|\n+/u);
 const pendente=/não há confirma|(?:necessita|requer|depende d[ae]|aguarda)\s+(?:de\s+)?confirma|(?:deve|precisa)\s+(?:estar|ser)\s+confirmad|sem (?:confirmação|validação documental)|ainda (?:está |estão )?pendente|a confirmar/iu;
 const operacao=/necessidade|disponibilidade|desconto|oferta|vigência|atração|realização|localização|evento|inscriç|estoque|funcionamento|recesso|unidade beneficiada|canal operacional/iu;
 return frases.filter(f=>pendente.test(f)&&operacao.test(f)).map(f=>f.trim());
}
function conferirMesDaPauta(p,briefing){
 const meses=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
 const planejado=meses[Number(String(p.data).slice(5,7))-1];
 if(!planejado)return [];
 const titulo=String(p.titulo||'').toLocaleLowerCase('pt-BR');
 const copy=String(p.copy||'').toLocaleLowerCase('pt-BR');
 if(/retrospectiva|relembre|recorde|em preparação para|contagem regressiva|inscrições para|previsto para|programe-se|antecipação|balanço d[eo]/iu.test(titulo))return [];
 return meses.filter(m=>m!==planejado&&new RegExp('\\bem '+m+'\\b','u').test(titulo)&&new RegExp('\\b'+m+'\\b','u').test(copy)&&!new RegExp('\\b'+m+'\\b','iu').test(briefing||''))
  .map(m=>'A publicação está marcada para '+planejado+' e apresenta '+m+' no título e na copy. Conferir o recorte temporal com o briefing.');
}
function conferirEdicaoEvento(p,referencias,cliente){
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').replace(/\b(expo[\p{L}\d-]+) em (20\d{2})\b/gu,'$1 $2').trim();
 const ano=String(p.data||'').slice(0,4);
 if(!/^20\d{2}$/.test(ano))return [];
 const edicoes=new Set();
 const campos=['titulo','objetivo','acao','copy','roteiro','imagem','validar'];
 const incerta=t=>/se houver|se a participacao for confirmada|possivel participacao|a confirmar|sem confirmacao|aguardando confirmacao|confirmar (?:a |o )?(?:data|edicao|participacao)|(?:precisa|deve|tem de) ser confirmad|ainda nao confirmad/.test(t);
 for(const campo of campos){
  const texto=norm(p[campo]);
  if(!/feira|evento|congresso|expo|seminario|conferencia/.test(texto))continue;
  for(const trecho of texto.split(/[.!?\n]/)){
   if(incerta(trecho))continue;
   const re=/\b(?:evento|feira|congresso|seminario|conferencia)\s+(?:da\s+|de\s+|do\s+)?([\p{L}\d-]+(?:\s+[\p{L}-]+){0,4})\s+(20\d{2})\b/gu;
   for(const m of trecho.matchAll(re))if(m[2]===ano)edicoes.add(m[1]+' '+m[2]);
   for(const m of trecho.matchAll(/\b(expo[\p{L}\d-]+) (20\d{2})\b/gu))if(m[2]===ano)edicoes.add(m[1]+' '+ano);
  }
 }
 const comprovada=(ed,detalhe=()=>true)=>referencias.some(s=>(String(s.text||'').match(/[^.!?;\n]+[.!?]?/g)||[]).map(norm).some(frase=>{
  if(frase.endsWith('?')||incerta(frase)||!frase.includes(ed)||!detalhe(frase)||/pendente|nao confirmad|cancelad|hipotese|nao ha confirmacao|ainda sem data/.test(frase))return false;
  return s.type!=='instrução da equipe'||/confirmad|participaremos|estaremos presentes/.test(frase);
 }));
 const motivos=[];
 for(const ed of edicoes){
  if(!comprovada(ed)){
   motivos.push('Conferir a edição do evento antes de usar a pauta · '+ed+'. A referência histórica não comprova esta edição.');
   continue;
  }
  for(const campo of campos){
   for(const frase of String(p[campo]||'').split(/[.!?\n]/).map(norm)){
    if(!frase.includes(ed)||incerta(frase))continue;
    const presenca=/\b(?:presenca(?: fisica)?|participacao) (?:da|do) ([\p{L}\d-]+) (?:na|no) /u.exec(frase);
    if(presenca){
     const nome=presenca[1]==='equipe'&&cliente?norm(cliente):presenca[1];
     const literal=nome.replace(/[.*+?^$()|[\]\\{}]/gu,'\\$&');
     const vinculo=new RegExp('\\b(?:'+literal+' (?:participara|estara presente|confirmou (?:sua |a )?(?:presenca|participacao))|(?:presenca(?: fisica)?|participacao) (?:da|do) '+literal+'\\b[^.!?;]{0,110}\\bconfirmad[ao])\\b','u');
     if(!comprovada(ed,f=>vinculo.test(f)&&!/\b(?:nao|sem)\b[^.!?;]{0,45}\b(?:participara|estara presente|confirmad[ao])\b/u.test(f)))motivos.push('Conferir a participação de '+nome+' em '+ed+'. O calendário do evento, sozinho, só comprova a edição.');
    }
    for(const m of frase.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/g)){
     const [,dia,mes,explicito]=m;
     if(explicito&&explicito!==ano)continue;
     const meses=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
     const data=new RegExp('\\b(?:0?'+Number(dia)+'/0?'+Number(mes)+'(?:/'+ano+'|(?!/))|'+Number(dia)+' de '+meses[Number(mes)-1]+'(?: de '+ano+'|(?! de 20\\d{2})))\\b');
     if(!comprovada(ed,f=>data.test(f)))motivos.push('Conferir a data '+m[0]+' atribuída a '+ed+' antes de usar a pauta.');
    }
   }
  }
 }
 return [...new Set(motivos)];
}
module.exports={conferirPendencias,bloqueioDaFicha,conferirMesDaPauta,conferirEdicaoEvento,situacoesDoMaterial,vigenciasDoMaterial,conferirResumoDoMaterial};
