const meses='janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const efemerides=new Map([
 ['dia mundial da fisioterapia',{mes:9,dia:8,referencia:{id:'World Physiotherapy',url:'https://www.world.physio/wptday',trecho:'World PT Day takes place every year on 8 September.'}}],
 ['dia mundial de prevencao ao suicidio',{mes:9,dia:10,referencia:{id:'Organização Mundial da Saúde',url:'https://www.who.int/campaigns/world-suicide-prevention-day',trecho:'10 September is World Suicide Prevention Day'}}]
]);
const normal=t=>String(t||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function divergenciaDoMesAtual(frase,data){
 if(!/^\d{4}-(?:0[1-9]|1[0-2])-\d{2}$/u.test(data||''))return;
 // Perguntar ao leitor sobre o presente situa a própria publicação no mês.
 const m=/^(?:como (?:está|estão|vai|vão|anda|andam)|como você (?:está|se sente))(?=\s)[^.!?:;“”"\n]{0,120}?\b(?:ness[ae]|nest[ae]) (?:reta final|começo|início|fim) de (\p{L}+)\s*\?/iu.exec(String(frase||'').trim());
 const mes=meses[Number(data.slice(5,7))-1],citado=m?.[1].toLocaleLowerCase('pt-BR');
 if(citado&&meses.includes(citado)&&citado!==mes)return 'A pergunta situa o leitor em '+citado+', mas a pauta está agendada para '+mes+'. Ajuste a referência temporal ao contexto do pedido.';
}

function conferirComemoracao(frase,data,fontes){
 if(!/^\d{4}-\d{2}-\d{2}$/u.test(data||''))return null;
 const m=/(?:^|[.!]\s+)(?:hoje (?:é|celebramos|comemoramos)|neste dia celebramos)\s+(?:o\s+)?(dia (?:mundial|internacional|nacional|estadual|municipal)\s+(?:de|d[oa]s?)\s+[\p{L}][\p{L} -]*?)(?=\s+[—–-]\s|[.!?,:;\n]|$)/iu.exec(String(frase||'').trim());
 if(!m||m.input[m.index+m[0].length]==='?')return null;
 const nome=m[1].trim(),[ano,mes,dia]=data.split('-'),d=Number(dia),mm=Number(mes);
 if(!meses[mm-1])return null;
 const extenso='0?'+d+' de '+normal(meses[mm-1]);
 const diaMes='(?:'+extenso+'|0?'+d+'/0?'+mm+')';
 const absoluta='(?:'+extenso+' de '+ano+'|0?'+d+'/0?'+mm+'/'+ano+'|'+data+')';
 // Require a direct association. A publication date elsewhere in an old plan
 // is insufficient, even if the name of the occasion appears on the same page.
 const nomeNormal=normal(nome);
 const efemeride=efemerides.get(nomeNormal);
 if(efemeride){
  const {referencia}=efemeride;
  if(mm===efemeride.mes&&d===efemeride.dia)return {nome,data,fonte:referencia};
  return {nome,data,referencia,motivo:'A '+referencia.id+' situa a comemoração em '+efemeride.dia+' de '+meses[efemeride.mes-1]+'. A pauta está marcada para '+[dia,mes,ano].join('/')+'. Retire a associação da pauta com a efeméride ou proponha outra data à equipe. '+referencia.url};
 }
 const prefixo='(?:^|^em )',separador='(?:\\s*[-–—:]\\s*|\\s+(?:é|e|celebra-se|comemora-se) (?:o )?)';
 const ocorrencia=new RegExp(prefixo+absoluta+separador+nomeNormal+'(?:[.!;]|$)|^'+nomeNormal+'\\s*[-–—:]\\s*'+absoluta+'(?:[.!;]|$)|^'+nomeNormal+' (?:e celebrado|e comemorado|ocorre) (?:todos os anos|anualmente) em '+diaMes+'(?:[.!;]|$)','u');
 for(const f of fontes||[]){
  for(const linha of String(f.texto||'').split(/\r?\n/u)){
   if(ocorrencia.test(normal(linha)))return {nome,data,fonte:{id:f.id,trecho:linha.trim()}};
  }
 }
 return {nome,data,motivo:'A pauta situa “'+nome+'” em '+[dia,mes,ano].join('/')+'. Falta uma fonte que vincule a comemoração a esse dia.'};
}
function conferirNotaDeCalendario(frase,data,fontes){
 const m=/^a data (?:prevista|proposta)\s*(?:\((\d{2})\/(\d{2})\/(\d{4})\))?\s*está alinhada ao calendário oficial (?:do|da) (dia (?:mundial|internacional|nacional|estadual|municipal)\s+(?:de|d[oa]s?)\s+[\p{L}][\p{L} -]*?)(?=,|\.|$)/iu.exec(frase.trim());
 if(!m||frase.trim().endsWith('?'))return;
 return conferirComemoracao('Hoje é '+m[4],m[1]?[m[3],m[2],m[1]].join('-'):data,fontes);
}
module.exports={conferirComemoracao,conferirNotaDeCalendario,divergenciaDoMesAtual};
