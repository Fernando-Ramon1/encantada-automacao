const campos={tarefa:'Tarefa',publico:'Público',objetivo:'Objetivo',canal:'Canal',formato:'Formato',acao:'Ação esperada',copy:'Copy',roteiro:'Roteiro',imagem:'Direção de imagem',validar:'A validar'};
const palavras=valor=>String(valor||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
function possivelReuso(titulo,arquivo){
 const termos=s=>palavras(s).replace(/^(?:post|story|reels?|pauta)\s+\d+\s+/u,'').split(' ');
 const a=termos(titulo),b=termos(arquivo);
 // O cadastro pode trazer formato, número e editoria antes do título publicado.
 // Compare o enunciado após esses rótulos, sem usá-lo como vínculo de tarefa.
 const enunciados=s=>String(s||'').split(/[|:]/u).at(-1);
 if(enunciados(titulo)!==titulo||enunciados(arquivo)!==arquivo){
  const relevantes=s=>termos(enunciados(s)).filter(w=>w.length>=3&&!/^(?:com|das|dos|uma|uns|para|por|que|quem|como|faz|seus?|suas?|voce|precisa|saber|sobre|qual|quais|guia|dicas)$/u.test(w));
  const x=relevantes(titulo),y=relevantes(arquivo);
  let comuns=0;
  while(comuns<x.length&&comuns<y.length&&x[comuns]===y[comuns])comuns++;
  if(comuns>=3&&x.length-comuns<=1&&y.length-comuns<=1&&new Set(x.slice(0,comuns)).size>=3)return true;
 }
 if(a.length<4||a.length!==b.length)return false;
 const diferentes=a.map((v,i)=>[v,b[i]]).filter(([x,y])=>x!==y);
 if(!diferentes.length)return true;
 if(diferentes.length!==1)return false;
 const [menor,maior]=diferentes[0].sort((x,y)=>x.length-y.length);
 if(menor.length<6||maior.length!==menor.length+1||!/^[a-z]+$/u.test(maior+menor))return false;
 return [...maior].some((_,i)=>maior.slice(0,i)+maior.slice(i+1)===menor);
}
function paraleloHistorico(titulo,cadastro,descricao){
 if(possivelReuso(titulo,cadastro))return {campo:'Título da tarefa',trecho:cadastro};
 const rotulo=/(?:^|[\s|])(?:t[ií]tulo\s*\(capa\)|t[ií]tulo da capa|texto da capa|chamada de capa)\s*:\s*([^\n|]{1,400})/iu.exec(descricao||'');
 if(!rotulo)return;
 const chamada=rotulo[1].split(/\s+(?:l[âa]minas?|legenda|dire[cç][aã]o de arte|roteiro)\s*:/iu)[0].split(/(?<=[.!?])\s+/u)[0].trim();
 if(palavras(chamada).split(' ').length>=5&&possivelReuso(titulo,chamada))return {campo:'Chamada de capa registrada na tarefa',trecho:chamada};
}
function provaDoCronograma(c,packet){
 const indice=/^D([1-9]\d*)$/u.exec(c?.id||'');
 const doc=indice&&packet?.dropbox?.sources?.[Number(indice[1])-1];
 if(!doc?.excerpt||!doc.rev||doc.title!==c.arquivo||!packet.month)return;
 const {linhasDoCronograma}=require('./work/multicliente/calendario-etapas.cjs');
 const linhas=linhasDoCronograma({trecho:doc.excerpt},packet.month);
 const correspondentes=linhas.filter(l=>l.nome===c.nome&&l.publicacao===c.publicacao&&l.aprovacao===c.aprovacao&&l.continuacao===c.continuacao);
 if(correspondentes.length!==1)return;
 const originais=doc.excerpt.split(/\r?\n/u).filter(l=>l.split('\t').some(t=>t.trim()===c.nome));
 if(originais.length!==1)return;
 return {campo:'cronograma',afirmacao:'Peça prevista no cronograma · '+c.nome,fonte:c.id,documento:doc.title,revisao:doc.rev,trecho:originais[0]};
}
function situacaoNoEkyte(p,packet){
 const consulta=packet?.ekyte;
 if(!Array.isArray(consulta?.tasks)||(!consulta.tasks.length&&/indispon|falh|sem acesso/i.test(consulta.state||'')))return 'A consulta às tarefas deste cliente está pendente.';
 const projetos=consulta.projects||[];
 const projeto=p.project||p.projeto||(projetos.length===1?projetos[0].id:null);
 const indicada=p.tarefa&&consulta.tasks.find(t=>String(t.id)===String(p.tarefa));
 if(indicada&&projeto&&String(indicada.project)!==String(projeto))return 'A tarefa '+indicada.id+' consta em outro projeto da consulta. Confira o projeto da ficha antes de vinculá-la.';
 if(indicada&&Number(indicada.situation)===40)return 'A tarefa '+indicada.id+' consta como cancelada. Confira o histórico da peça antes de solicitar outra tarefa.';
 const tarefas=(consulta.tasks||[]).filter(t=>Number(t.situation)!==40&&(!projeto||String(t.project)===String(projeto)));
 const nome=t=>t.id+' · '+t.title;
 const vinculada=p.tarefa&&tarefas.find(t=>String(t.id)===String(p.tarefa));
 if(vinculada){
  const resumo='Tarefa indicada na ficha e localizada na consulta: '+nome(vinculada)+'.';
  const prevista=vinculada.veiculacaoPrevistaNoCadastro?.slice(0,10);
  if(!/^\d{4}-\d\d-\d\d$/u.test(prevista||''))return resumo;
  const prazo=vinculada.date?.slice(0,10);
  const exibir=s=>s.replace(/^(\d{4})-(\d\d)-(\d\d)$/u,'$3/$2/$1');
  const datas=[prazo&&'Prazo operacional '+exibir(prazo),'Veiculação prevista no cadastro '+exibir(prevista)].filter(Boolean);
  if(p.data&&p.data!==prevista)datas.push('A proposta indica '+exibir(p.data)+'. Confira o briefing e o cadastro da tarefa antes de confirmar a data');
  return resumo+' '+datas.join('. ')+'.';
 }
 const base=' '+palavras(p.cronograma?.nome||p.titulo)+' ';
 const candidatas=projeto?tarefas.filter(t=>{
  const especifico=palavras(String(t.title||'').split(/\s+[|–—]\s+/u).at(-1));
  return especifico.length>=12&&especifico.split(' ').filter(x=>x.length>=3).length>=2&&base.includes(' '+especifico+' ');
 }):[];
 if(candidatas.length)return candidatas.map(t=>{
  const data=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(t.date||''));
  return 'Possível correspondência pelo título: '+nome(t)+(data?' · prazo registrado '+data[3]+'/'+data[2]+'/'+data[1]:'')+'.';
 }).join('\n')+' Confira a peça e a data de veiculação na tarefa antes de vinculá-la.';
 return 'A consulta deste pedido não identificou uma tarefa vinculada a esta peça. '+(/parcial/iu.test(consulta.state||'')?'A busca no eKyte foi parcial. Confira o acervo e o projeto antes de solicitar a criação.':'Confira o projeto antes de solicitar a criação.');
}
function assinaturaDaPauta(p){
 return require('node:crypto').createHash('sha256').update(JSON.stringify([p.titulo,p.publico,p.objetivo,p.canal,p.formato,p.acao,p.copy,p.roteiro,p.imagem])).digest('hex');
}
function comparacoesDoCronograma(p,packet,parecer){
 const assinatura=assinaturaDaPauta(p);
 return (parecer?.comparacoes||[]).flatMap(c=>{
  if(c.numero!==p.numero||!c.linhas?.length||!c.trechoConferido||c.grau==='distinta'||c.assinaturaDaPauta!==assinatura)return [];
  const fonte=packet?.dropbox?.cronogramasAnteriores?.find(f=>f.path===c.arquivo&&f.revisao===c.revisao&&f.recibo===c.recibo&&f.revisaoRecibo===c.revisaoRecibo);
  if(!fonte||!c.linhas.every(l=>fonte.pautas.some(f=>f.linha===l&&[f.titulo,...(f.acoes||[])].some(t=>t.includes(c.trecho)))))return [];
  return [{...c,estadoFonte:fonte.estadoFonte}];
 });
}
function calendarioEntrega(plano,packet,parecer){
 const pecas=plano.pecas||[];
 const historicas=packet?.month?require('./work/multicliente/escopo.cjs').documentosEditoriais(packet).filter(d=>d.kind==='tarefa Dropbox'&&d.task&&d.rev&&/^\d{4}-\d\d-\d\d/u.test(d.date||'')&&d.date.slice(0,7)<packet.month):[];
 const fichas=pecas.map(p=>{
  const detalhes=Object.entries(campos).filter(([k])=>p[k]).map(([k,rotulo])=>({rotulo,texto:String(p[k])}));
  for(const c of comparacoesDoCronograma(p,packet,parecer)){
   const conclusao=c.campoConferido==='Chamada ao leitor'&&c.grau==='repetição material'?'Chamada repetida':c.grau;
   detalhes.push({rotulo:'Comparação com o cronograma anterior',texto:[c.origemHistorica+' · '+(c.linhas.length===1?'linha ':'linhas ')+c.linhas.join(', '),'No cronograma · '+c.trecho,c.trechoDaPautaAtual&&'Nesta pauta · '+c.trechoDaPautaAtual,[conclusao,c.grau==='a conferir'?null:c.comparacao].filter(Boolean).join(' · '),c.limite,c.estadoFonte,c.arquivo].filter(Boolean).join('\n')});
  }
  if(p.comparacaoComPlanoAnterior){
   const {origem,antes,depois,estado,parecer}=p.comparacaoComPlanoAnterior;
   const local=origem.linha?'cronograma de '+origem.periodo+' · projeto '+origem.projeto+' · linha '+origem.linha:'pasta de '+origem.periodo;
   detalhes.push({rotulo:'Título encontrado no planejamento anterior',texto:[origem.documento+' · '+local+' · revisão '+origem.revisao,origem.trecho,origem.etapaNaPlanilha&&'Etapa na planilha · '+origem.etapaNaPlanilha,origem.caminho,estado].filter(Boolean).join('\n')});
   if(depois)detalhes.push({rotulo:'Mudança de abordagem',texto:['Antes · '+antes.titulo,antes.acao,'Depois · '+depois.titulo,depois.acao].join('\n')});
   const recusada=p.comparacaoComPlanoAnterior.candidataRecusada;
   if(recusada)detalhes.push({rotulo:'Proposta devolvida pela conferência',texto:[recusada.titulo,recusada.acao].filter(Boolean).join('\n')||'A Redação devolveu os dois campos vazios.'});
   if(parecer)detalhes.push({rotulo:'Revisão da nova abordagem',texto:[parecer.trecho,parecer.motivo||'Parecer inconclusivo.'].filter(Boolean).join('\n')});
   for(const insumo of parecer?.insumos||[]){
    const f=insumo.fonte;
    detalhes.push({rotulo:'Material citado na proposta',texto:[insumo.descricao,insumo.estado,f&&[f.arquivo,f.revisao].filter(Boolean).join(' · '),f?.trecho].filter(Boolean).join('\n')});
   }
   const refacao=p.comparacaoComPlanoAnterior.refacao;
   if(refacao)detalhes.push({rotulo:'Refação após o parecer',texto:['Versão devolvida · '+refacao.anterior.titulo,refacao.anterior.acao,'Parecer · '+refacao.parecer.motivo,'Proposta seguinte · '+refacao.candidata.titulo,refacao.candidata.acao].join('\n')});
  }
  const citadas=new Set();
  const frasesDaCopy=historicas.length?[...new Set(require('./work/multicliente/afirmacoes.cjs').units(p.copy))].filter(frase=>(frase.match(/[\p{L}\p{N}]+/gu)||[]).length>=8):[];
  for(const d of historicas){
   const iguais=frasesDaCopy.filter(frase=>d.excerpt?.includes(frase));
   if(iguais.length)detalhes.push({rotulo:'Texto da copy encontrado no acervo',texto:'Tarefa '+d.task+' · '+d.title+' · revisão '+d.rev+'\n'+iguais.join('\n')+'\nConfira se o pedido prevê reutilizar esse texto.'});
   const paralelo=paraleloHistorico(p.titulo,d.title,d.excerpt);
   if(citadas.has(d.task)||!paralelo)continue;
   citadas.add(d.task);
   const conferida=d.conferenciaHistoricaNoEkyte;
   const situacao=({10:'ativa',20:'pausada',30:'concluída',40:'cancelada'})[conferida?.situacao];
   const ekyte=conferida?' eKyte · '+(situacao?'tarefa '+situacao+' no projeto '+conferida.projeto:conferida.estado)+'.':'';
   const cobertura=d.cobertura?.completaNoEscopo===false?' A coleta da tarefa tem cobertura parcial.':d.cobertura?.completaNoEscopo===true?' A matriz registra coleta completa no escopo conferido.':'';
   const chamada=paralelo.campo==='Título da tarefa'?'':' '+paralelo.campo+' · “'+paralelo.trecho+'”.';
   const relacionadas=pecas.filter(outra=>outra!==p&&paraleloHistorico(outra.titulo,d.title,d.excerpt));
   const consulta=relacionadas.map(f=>'Consulte também a pauta '+f.numero+' · '+f.titulo+', que remete à mesma tarefa histórica '+d.task+'. Compare o que cada uma acrescenta ao mês.').join(' ');
   detalhes.push({rotulo:'Possível retomada de pauta anterior',texto:['Tarefa '+d.task+' · '+d.title+' · prazo no Dropbox '+d.date.slice(0,10)+' · '+d.key+' · revisão '+d.rev+'.'+chamada+ekyte+cobertura+' Consulte a entrega anterior e confirme o que deve ser reaproveitado neste mês.',consulta].filter(Boolean).join(' ')});
  }
  if(p.materialInformado?.texto){
   detalhes.push({rotulo:'Informação enviada pela equipe',texto:p.materialInformado.texto});
   if(p.materialInformado.autor)detalhes.push({rotulo:'Quem informou o material',texto:p.materialInformado.autor});
   const bruto=p.materialInformado.bruto;
   if(p.materialInformado.origemDoBruto?.autor)detalhes.push({rotulo:'Quem indicou o arquivo',texto:[p.materialInformado.origemDoBruto.autor,p.materialInformado.origemDoBruto.pedido].filter(Boolean).join(' · ')});
   if(bruto)detalhes.push({rotulo:'Conferência do arquivo no Dropbox',texto:[bruto.estado,...(bruto.opcoes||[]),bruto.caminho,bruto.revisao&&'Revisão '+bruto.revisao].filter(Boolean).join('\n')});
   if(bruto?.legenda)detalhes.push({rotulo:'Legenda do bruto',texto:[bruto.legenda.estado,bruto.legenda.caminho,bruto.legenda.revisao&&'Revisão '+bruto.legenda.revisao,bruto.legenda.parcial&&'Leitura parcial da legenda.'].filter(Boolean).join('\n')});
  }
  for(const texto of p.repeticoesDeAcao||[])detalhes.push({rotulo:'Ação a revisar',texto});
  for(const texto of p.repeticoesNaCopy||[])detalhes.push({rotulo:'Trecho a revisar',texto});
  if(p.cronograma){
   const c=p.cronograma;
   detalhes.push({rotulo:'Peça no cronograma',texto:[c.nome,c.arquivo].filter(Boolean).join(' · ')});
   if(c.data)detalhes.push({rotulo:'Veiculação no cronograma',texto:[c.data,c.origem].filter(Boolean).join(' · ')});
   if(c.pautaBaseDaData){
    const base=pecas.find(item=>String(item.numero)===String(c.pautaBaseDaData));
    if(base)detalhes.push({rotulo:'A data depende de',texto:'Consulte a pauta '+base.numero+' · '+base.titulo+' · '+(base.tarefa?'tarefa '+base.tarefa:'tarefa sem vínculo confirmado')+'. Confira a data de veiculação dessa peça antes de agendar.'});
   }
   if(c.continuacao&&!c.origem?.includes(c.continuacao))detalhes.push({rotulo:'Complemento da linha no cronograma',texto:c.continuacao});
   if(c.aprovacao)detalhes.push({rotulo:c.colunaAprovacao||'Aprovação no cronograma',texto:c.aprovacao});
   if(c.observacoes?.length)detalhes.push({rotulo:'Observações do cronograma',texto:c.observacoes.join('\n')});
  }
  if(p.cronograma||p.tarefa||packet?.ekyte)detalhes.push({rotulo:'Conferência no eKyte',texto:situacaoNoEkyte(p,packet)});
  for(const n of p.dependencias||[]){
   const outra=pecas.find(item=>String(item.numero)===String(n));
   const alvo=outra?['Pauta '+n,outra.titulo,outra.tarefa?'tarefa '+outra.tarefa:'tarefa sem vínculo confirmado'].filter(Boolean).join(' · '):'Pauta '+n+' · vínculo a conferir';
   detalhes.push({rotulo:'Dependência',texto:'Consulte '+alvo+' antes de avaliar esta pauta.'});
  }
  const provas=(p.conferencia||[]).filter(c=>c.status==='sustentada'&&c.id&&c.quote).map(c=>{
   const indice=/^D([1-9]\d*)$/.exec(c.id);
   const candidato=indice?packet?.dropbox?.sources?.[Number(indice[1])-1]:/^S\d+$/u.test(c.id)?require('./work/multicliente/bruto-informado.cjs').legendasDaPauta(p,pecas).find(f=>f.id===c.id):undefined;
   const doc=!c.documento||candidato?.title===c.documento?candidato:undefined;
   const prova={campo:c.field,afirmacao:c.claim,fonte:c.id,documento:c.documento||doc?.title||'',revisao:doc?.rev||'',trecho:c.quote};
   if(doc?.type==='legenda transcrita'){
    const {trechosLegenda,sustentaPassagem}=require('./work/multicliente/trechos-legenda.cjs');
    prova.minutagens=trechosLegenda(doc.text).filter(t=>sustentaPassagem(c.claim,c.quote,t)).map(t=>t.inicio+' – '+t.fim);
   }
   return prova;
  });
  const pendencias=(p.conferencia||[]).filter(c=>c.status==='pendente'&&c.claim).map(c=>({campo:campos[c.field]||c.field,passagem:c.claim,motivo:c.motivo||'Conferir a evidência desta passagem.',...(c.fonteAnterior?{fonteAnterior:c.fonteAnterior}:{})}));
  const cronograma=provaDoCronograma(p.cronograma,packet);
  if(cronograma)provas.unshift(cronograma);
  const escolha=p.origemDoTema,relatorio=packet?.reportei;
  if(relatorio?.id&&escolha?.relatorio==='R'+relatorio.id){
   const post=require('./work/multicliente/leitura-relatorio.cjs').publicacoes(relatorio).find(x=>x.id===escolha.publicacao?.id&&x.trecho===escolha.publicacao.trecho&&x.canal===escolha.publicacao.canal&&x.url===escolha.publicacao.url);
   if(post)provas.push({campo:'origem do tema',afirmacao:'Referência indicada pela IA ao propor “'+escolha.tituloProposto+'”.',fonte:escolha.relatorio,documento:['Reportei',post.canal,relatorio.start,relatorio.end].filter(Boolean).join(' · '),trecho:post.trecho});
  }
  if(p.conferenciaDaReferencia){
   const c=p.conferenciaDaReferencia;
   const post=require('./work/multicliente/leitura-relatorio.cjs').referenciaConferida(relatorio,p);
   const motivoDaBusca=c.estado==='sem referência confirmada'&&!c.publicacao?c.motivo:'';
   detalhes.push({rotulo:'Conferência da referência do Reportei',texto:post?[c.estado,c.motivo].join(' · '):['Sem referência confirmada para desenvolver esta pauta.',motivoDaBusca].filter(Boolean).join(' ')});
   if(post)provas.push({campo:'referência para desenvolver a pauta',afirmacao:c.motivo,fonte:escolha.relatorio,documento:[post.id,post.canal,relatorio.start,relatorio.end].join(' · '),trecho:c.trecho});
  }
  if(pendencias.length){
   const origem=p.cronograma;
   const aguardaBruto=origem&&[origem.origem,origem.continuacao,...(origem.observacoes||[])].some(t=>/mediante a entrega do bruto|aguardando (?:o |material )?bruto/iu.test(t||''));
   const precisaMaterial=pendencias.some(item=>['Copy','Roteiro','Direção de imagem'].includes(item.campo));
   if(precisaMaterial){
    const pendencia=p.materialInformado?.pendencia;
    const pedido=aguardaBruto?'Qual bruto ou transcrição corresponde a “'+origem.nome+'”? Confira a identificação do arquivo e o trecho a usar antes de finalizar a peça.':'Informe a fonte do trecho apontado ou descreva o que a equipe conferiu para revisar esta pauta.';
    detalhes.push({rotulo:'Material a confirmar',texto:pendencia||pedido});
   }
  }
  const revisao=p.refacaoDocumental;
  const alteracoes=revisao?Object.entries(revisao.depois||{}).filter(([k,v])=>revisao.antes?.[k]!==v).map(([k,v])=>{
   const apontamentos=(revisao.conferencia||[]).filter(c=>c.field===k&&['pendente','ajuste de redação'].includes(c.status)&&c.claim&&c.motivo&&v.includes(c.claim))
    .map(c=>({estado:c.status,passagem:c.claim,motivo:c.motivo}));
   return {campo:campos[k]||k,antes:revisao.antes[k],depois:v,...(apontamentos.length?{apontamentos}:{})};
  }):[];
  return {numero:p.numero,data:p.data,horario:p.horario||'',titulo:p.titulo,canal:p.canal||'',formato:p.formato||'',detalhes,provas,
   ...(p.conferenciaDeUso?.pareceres?.length?{conferenciaDeUso:p.conferenciaDeUso}:{}),
   ...(pendencias.length?{pendenciasDocumentais:pendencias}:{}),...(revisao?{refacaoDocumental:{aplicada:revisao.aplicada,...(revisao.motivo&&{motivo:revisao.motivo}),alteracoes}}:{})};
 });
 const fontes=packet?.dropbox?.sources?require('./work/multicliente/escopo.cjs').documentosEditoriais(packet):[];
 const descricoesIdenticas=require('./work/multicliente/texto-formulario.cjs').descricoesEmOutrasTarefas(fontes);
 return {fichas,estrategia:plano.estrategia||'',leituraReportei:plano.leituraReportei||'',...(descricoesIdenticas.length?{descricoesIdenticas}:{})};
}
function textoCalendario({fichas,estrategia,leituraReportei,conferenciaDaEstrategia}){
 const cabecalho=f=>[f.data,f.horario,'Pauta '+f.numero,f.titulo].filter(Boolean).join(' · ');
 return [fichas.map(f=>[cabecalho(f),f.canal,f.formato].filter(Boolean).join(' · ')).join('\n'),estrategia,conferenciaDaEstrategia?.motivo,leituraReportei,...fichas.map(f=>[cabecalho(f),...f.detalhes.map(d=>d.rotulo+' — '+d.texto),...(f.pendenciasDocumentais||[]).map(p=>'A conferir · '+p.campo+' — '+p.passagem+'\n'+p.motivo)].join('\n'))].filter(Boolean).join('\n\n');
}
module.exports={calendarioEntrega,textoCalendario,possivelReuso,paraleloHistorico,assinaturaDaPauta,comparacoesDoCronograma};
