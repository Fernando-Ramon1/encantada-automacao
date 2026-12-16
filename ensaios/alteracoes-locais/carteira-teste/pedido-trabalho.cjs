const fs=require("node:fs"),path=require("node:path");
const dir=process.argv[2],ler=n=>JSON.parse(fs.readFileSync(path.join(dir,n)));
const escrever=(n,x)=>{const p=path.join(dir,n);fs.writeFileSync(p+".tmp",JSON.stringify(n==='resultado.json'?{...x,execucao}:x));fs.renameSync(p+".tmp",p)};
process.env.TRILHA_DO_PEDIDO=dir;
const trilha=require("./work/multicliente/trilha-pedido.cjs");
const meta=ler("pedido.json");process.env.PILOT_STORE=dir;process.env.CICLO_CLIENTE=meta.cliente;process.env.CICLO_PEDIDO_ID=meta.id;process.env.CICLO_TIPO=meta.tipo;
process.env.PEDIDO_DA_EQUIPE=['Aline','Bia','Fernando'].includes(meta.ator)?'1':'0';
const execucao=require('./versao-execucao.cjs').registrar(dir,meta,process.env.RAILWAY_DEPLOYMENT_ID);
const st=require("./work/multicliente/store.cjs"),av=require("./work/multicliente/avulsa.cjs"),worker=require("./work/multicliente/worker.cjs"),fontes=require("./work/multicliente/fontes.cjs");
(async()=>{const db=st.open();try{
 if(meta.tipo==='historico'){
  const h=require('./historico-equipe.cjs');
  trilha.registrar('Edição de planejamento','Abriu a fonte e a versão selecionadas no pedido.');
  const resultado=h.executar(dir,meta,require('./work/multicliente/redacao-conta.cjs').writeWithAccount);
  trilha.registrar('Edição de planejamento',resultado.texto);
  escrever('resultado.json',{...resultado,fim:new Date().toISOString()});return;
 }
 const reservas=require('./reserva-editorial.cjs'),reserva=reservas.obter(meta.reserva,meta.cliente,meta.ator);
 if(reserva)process.env.RESERVA_EDITORIAL=meta.reserva;
if(meta.respondeA){
 const contexto=require('./midia-do-pedido.cjs').reconstruirContexto(meta,id=>{
  const pasta=path.join(path.dirname(dir),id);
  return {pedido:JSON.parse(fs.readFileSync(path.join(pasta,'pedido.json'))),resultado:JSON.parse(fs.readFileSync(path.join(pasta,'resultado.json')))};
 });
 meta.pedido=contexto.pedido;
 meta.instrucoes=contexto.instrucoes;
 meta.publicacao=contexto.publicacao;
 meta.pedidoSemPublicacao=contexto.pedidoSemPublicacao;
 meta.alinhamentoConfirmado=contexto.alinhamentoConfirmado;
}
 const perfil=st.profile(meta.cliente),mensal=meta.tipo==="mensal";
 const alinhamento=mensal&&require('./alinhamento-do-pedido.cjs').perguntarAlinhamento(meta.pedido,meta.alinhamentoConfirmado);
 if(alinhamento){
  trilha.registrar('Conferência de entrada',alinhamento.texto);
  escrever('resultado.json',{fim:new Date(),estado:'Aguardando informação',titulo:meta.nome,...alinhamento,fontes:[]});
  return;
 }
 if(reserva&&meta.publicacao&&!reservas.filtrarMemoria([meta.publicacao],reserva).length){
  const motivo='A publicação fornecida na continuação contém uma referência reservada para a comparação.';
  trilha.registrar('Conferência de entrada',motivo);
  escrever('resultado.json',{fim:new Date(),estado:'Ensaio retido',tipoPendencia:'referência presente na publicação informada',titulo:meta.nome,texto:motivo,fontes:[]});
  return;
 }
 const perguntaMidia=require('./midia-do-pedido.cjs').pendenciaMidia(meta.pedido);
 if(perguntaMidia){
  trilha.registrar("Conferência de entrada",perguntaMidia.texto);
  escrever('resultado.json',{fim:new Date(),estado:'Aguardando informação',titulo:meta.nome,...perguntaMidia,fontes:[]});
  return;
 }
 if(meta.publicacao)meta.pedido=meta.pedidoSemPublicacao;
 const {delegar}=await import('../motor.mjs');
 const area='Marketing',funcionario='Redação · funcionário de Marketing',gerente='Gerência de Marketing';
 const demanda={id:meta.id,pedidoAtual:1,versoes:[],cliente:meta.cliente,pedido:meta.pedido,briefing:''};
 let ordem=fs.existsSync(path.join(dir,'delegacao.json'))?ler('delegacao.json'):null;
 const novaDelegacao=!ordem;
 if(!ordem){
  trilha.registrar('Maestro de '+area,'Examinando o pedido e os critérios da agência');
  ordem=await delegar(demanda,area);
  escrever('delegacao.json',ordem);
 }
 if(ordem.situacao==='aguardando contexto'){
  const pergunta='Qual peça ou tarefa você quer trabalhar e o que precisa mudar nela?';
  trilha.registrar('Maestro de '+area,pergunta);
  escrever('resultado.json',{fim:new Date(),estado:'Aguardando informação',tipoPendencia:'contexto',titulo:meta.nome,texto:pergunta,fontes:[]});return;
 }
 if(novaDelegacao){
  trilha.registrar('Maestro de '+area,'Delegou a '+funcionario+' sob revisão da '+gerente+'. '+ordem.celula+' · '+ordem.criterio+' · '+ordem.conferir);
 }
 process.env.DELEGACAO_EDITORIAL=JSON.stringify({area,funcionario,gerente,criterio:ordem.criterio,conferir:ordem.conferir});
 process.env.FUNCIONARIO_EDITORIAL=funcionario;
 const baseMemoria=path.dirname(path.dirname(dir)),memoria=require("./orientacoes-redacao.cjs");
 const lista=reservas.filtrarMemoria(fs.existsSync(path.join(dir,"orientacoes.json"))?ler("orientacoes.json"):memoria.carregar(baseMemoria,meta),reserva);
 escrever("orientacoes.json",lista);process.env.ORIENTACOES_REDACAO=JSON.stringify({lista,base:baseMemoria,id:meta.id});
 const fonte=async(p,m,b)=>{
  const {pacote:packet,retomada}=await require('./fontes-do-pedido.cjs').obter(dir,meta,p,m,b,async()=>{
   trilha.registrar("Busca de referências","Consultando as fontes do cliente");
   const coletado=await fontes.collect(p,m,b,false,meta.tipo);
   if(!reserva)return coletado;
   const filtrado=reservas.filtrar(coletado,reserva);
   const contagens=p=>({Dropbox:p.dropbox?.sources?.length||0,eKyte:p.ekyte?.tasks?.length||0,'Projetos eKyte':p.ekyte?.projects?.length||0,'Read.ai':p.read_ai?.excerpts?.length||0,Reportei:p.reportei?.sources?.length||0,'Publicações do Reportei':(p.reportei?.sources||[]).reduce((n,s)=>n+(s.posts?.length||0),0)});
   const prova={tarefa:reserva.tarefa,tarefasProtegidas:reserva.tarefasReservadas,antes:contagens(coletado),depois:contagens(filtrado)};
   escrever('reserva-aplicada.json',prova);
   trilha.registrar('Conferência de entrada','Aplicou o filtro da tarefa reservada '+reserva.tarefa+' e trechos coincidentes com as referências de ensaio.',{tarefasProtegidas:prova.tarefasProtegidas.join(', '),itensExcluidos:Object.entries(prova.antes).map(([k,n])=>k+': '+(n-prova.depois[k])).join(' · ')});
   return filtrado;
  });
  if(retomada)trilha.registrar('Busca de referências','Retomou as fontes preservadas deste pedido · '+packet.at);
  require('./fontes-do-pedido.cjs').registrarConsultas(packet,retomada,trilha.registrar);
  for(const item of packet.ekyte?.verificacoesDeTarefa||[]){
   const situacao=({10:'ativa',20:'pausada',30:'concluída',40:'cancelada'})[item.situacao];
   trilha.registrar('Busca de referências','eKyte · tarefa '+item.id+' · projeto '+item.projeto+' · '+(situacao?'situação '+situacao:item.estado));
  }
  if(mensal)for(const item of packet.dropbox?.excluidos||[]){
   if(item.rev&&item.razao)trilha.registrar('Busca de referências','Histórico mensal · '+item.titulo+' ficou fora da comparação. '+item.razao);
  }
  if(mensal)for(const item of packet.dropbox?.sources||[]){
   if(item.kind==='Público no documento citado')trilha.registrar('Busca de referências',item.title+' · Aproveitou as linhas de público. '+item.limite);
  }
  return meta.publicacao?{...packet,publicacoesInformadas:[meta.publicacao]}:packet;
 };
 let j=st.list(db,"jobs",meta.cliente)[0];
 if(!j){
  const anterior=require('./base-da-refacao.cjs').importarBase(db,dir,meta);
  if(anterior)trilha.registrar('Histórico do pedido','Versão escolhida para a refação',mensal?trilha.plano(anterior.plan,anterior.packet):trilha.texto(anterior));
  const entrada={client:meta.cliente,request:meta.pedido,instrucoes:meta.instrucoes,publicacao:meta.publicacao,parent:anterior?.id};
  j=mensal?st.queue(db,{...entrada,month:meta.mes},meta.ator,{test:true,replay:false}):av.queue(db,{...entrada,kind:meta.tipo,ensaio:true},meta.ator);
 }
 if(!j.version&&!j.piece&&!j.semEntrega){
   if(mensal){
    db.prepare("UPDATE jobs SET state='aguardando' WHERE id=? AND state IN ('em execução','pendente')").run(j.id);
    const anteriores=require('./meses-do-pedido.cjs').anteriores(dir,meta);
    trilha.registrar('Busca de referências','Planejamentos anteriores deste perfil no piloto · '+anteriores.length);
    const conferirHistorico=async(p,packet,pecas,reserva)=>{
     if(!p.dossier||!fs.existsSync('/data/conectores/auth.json')){
      trilha.registrar('Busca de referências','Comparação histórica limitada às fontes já recuperadas');return;
     }
     try{
      const encontrados=await fontes.conferirHistoricoDasPautas(p,packet,pecas,reserva);
      packet.dropbox.sources=[...(packet.dropbox.sources||[]),...encontrados.sources];
      const detalhes=Object.fromEntries(encontrados.sources.map(s=>['Tarefa '+s.task,s.title+' · revisão '+s.rev]));
      trilha.registrar('Busca de referências','Conferiu os títulos propostos com as pastas do Dropbox · '+encontrados.sources.length+' referências históricas adicionais',detalhes);
      if(encontrados.notes.length)trilha.registrar('Busca de referências','Alguns dossiês históricos ficaram sem leitura completa');
     }catch{
      trilha.registrar('Busca de referências','Busca histórica complementar indisponível · conferência restrita às fontes já recuperadas');
     }
    };
    await worker.run(j.id,fonte,anteriores,reserva,conferirHistorico);
   }
   else{
    const consultarPercurso=async(p,m,b)=>{
     const recibo=await require('./fontes-do-pedido.cjs').obter(dir,meta,p,m,b,async()=>{
      let box={sources:[],state:'Consulta complementar ao Dropbox indisponível · usando o acervo da versão'};
      if(fs.existsSync('/data/conectores/auth.json')){
       try{box=await fontes.consultarDropboxDaRefacao(p,b)}catch{box.notes=['A leitura complementar não terminou.'];}
      }
      const consulta={client:p.id,month:m,at:new Date().toISOString(),dropbox:box};
      return reserva?reservas.filtrar(consulta,reserva):consulta;
     });
     return recibo.pacote;
    };
    await av.execute(db,{...j,recuperacao:true},perfil,fonte,undefined,consultarPercurso,reserva);
   }
 }
 j=st.read(db,"jobs",meta.cliente,j.id);
 if(j.semEntrega){
  trilha.registrar('Conferência editorial automática',j.semEntrega);
  escrever('resultado.json',{fim:new Date(),estado:j.pergunta?'Aguardando informação':'Revisão necessária',tipoPendencia:j.pergunta?(j.tipoPendencia||'contexto'):undefined,titulo:meta.nome,texto:j.pergunta||j.semEntrega,pendencias:j.pergunta?[]:j.falhasDeFormato,fontes:j.fonteDaPergunta?[j.fonteDaPergunta]:[]});return;
 }
 let v=st.read(db,mensal?"versions":"pieces",meta.cliente,j.version||j.piece);
 if(!v)throw Error("Versão indisponível");
 if(meta.revisa&&meta.tipo==='copy'&&!v.revisaoSite){
  const edicao=require('./edicao-localizada.cjs'),campo=edicao.alvo(meta.instrucoes??meta.pedido,v.formato);
  if(campo){
   const anterior=st.read(db,'pieces',meta.cliente,meta.versaoBase);
   const pronta=st.list(db,'pieces',meta.cliente).find(p=>p.propostaDeEdicao===v.id&&JSON.stringify(p.campoEditado)===JSON.stringify(campo));
   v=pronta||st.create(db,'pieces',meta.cliente,{...edicao.preservar(anterior,v,campo),parent:anterior.id,propostaDeEdicao:v.id,campoEditado:campo,kind:'copy',author:'IA',packet:v.packet,test:v.test,request:meta.pedido});
   trilha.registrar(funcionario,'Conservou os campos protegidos e selecionou a alteração de '+[campo].flat().join(' e '),trilha.texto(v));
   if(v.reconferenciasDosCamposMantidos?.length){
    const rotulos={sustentada:'com evidência',pendente:'precisa de conferência',editorial:'orientação editorial'};
    const descrever=c=>c?[rotulos[c.status]||c.status,c.id,c.quote,c.motivo].filter(Boolean).join(' · '):'Sem parecer registrado para esta passagem';
    trilha.registrar('Conferência editorial automática','Atualizou o parecer sobre passagens cujo texto foi mantido',
     Object.fromEntries(v.reconferenciasDosCamposMantidos.map((r,i)=>['Passagem '+(i+1)+' · '+r.campo,[r.passagem,'Antes · '+descrever(r.antes),'Agora · '+descrever(r.depois)].join('\n')])));
   }
  }
 }
 const {calendarioEntrega,textoCalendario}=require('./calendario-entrega.cjs');
 const entregaCopy=require('./entrega-copy.cjs');
 if(meta.tipo==='copy'&&j.stories){
  const stories=st.read(db,'pieces',meta.cliente,j.stories);
  if(!stories||stories.parent!==j.piece)throw Error('As telas vinculadas à entrega não foram recuperadas.');
  v=entregaCopy.comStories(v,stories);
 }
 const calendario=mensal?calendarioEntrega(v.plan,v.packet,v.audit):undefined;
 let texto=mensal?textoCalendario(calendario):entregaCopy.textoDaPeca(v);
 const fontesUsadas=mensal?[...new Set([...v.plan.pecas.flatMap(p=>p.fontes||[]),...calendario.fichas.flatMap(f=>f.provas.filter(p=>p.campo==='cronograma').map(p=>p.fonte))])]:v.fontes||[];
 const refs=v.revisaoSite&&v.fontesSite?v.fontesSite:require("./work/multicliente/afirmacoes.cjs").sources(v.packet,mensal?v.packet.brief||meta.pedido:meta.pedido);
 if(mensal)refs.push(...v.plan.pecas.map(require('./work/multicliente/bruto-informado.cjs').fonteDaLegenda).filter(Boolean));
 const identificarFontes=ids=>{
  const itens=mensal?v.plan.pecas:[v];
  const checks=itens.flatMap(p=>p.conferencia||[]);
  const rotulos=[];
  for(const id of new Set(ids)){
   const candidatas=refs.filter(s=>s.id===id);
   const usadas=candidatas.length<2?candidatas:candidatas.filter(s=>checks.some(c=>c.id===id&&c.status==='sustentada'&&require('./work/multicliente/provas-ficha.cjs').fonteDaPassagem(candidatas,c)===s));
   for(const s of usadas)rotulos.push(s.id+" · "+s.title);
  }
  return [...new Set(rotulos)];
 };
 let rotulos=identificarFontes(fontesUsadas);
 trilha.registrar(gerente,'Revisando a entrega do funcionário em relação ao briefing, às fontes e ao critério delegado');
 const {ask,object,string}=require('./work/consulta-editorial.cjs');
 const retomada=fs.existsSync(path.join(dir,"resultado-anterior.json"))&&ler("parecer-gerencial-inicial.json");
 const itens=mensal?v.plan.pecas:[v],pareceres=[];
 const revisaoDeLegenda=meta.tipo==='copy'&&v.formato!=='email'&&!v.revisaoSite&&!v.campoEditado&&!entregaCopy.composta(v)&&v.corpo?.trim()&&!meta.revisa;
 for(const item of (revisaoDeLegenda?[]:itens)){
  if(retomada&&meta.tipo==="roteiro"){pareceres.push(retomada[0]);continue}
  const campos=mensal?trilha.plano({pecas:[item]}):entregaCopy.camposDeRevisao(item,trilha.texto(item));
  if(meta.tipo==='roteiro'&&!item.cortes)campos.conferenciaDeDuracao=require('./selecao-editorial.cjs').ritmoDoRoteiro(meta.pedido,item);
  const apontamentos=[...(item.conferencia||[]).filter(c=>c.status==='pendente').map(c=>c.claim),...(item.bloqueioOperacional?.motivos||[]),...(item.falhasDeFormato||[]),...(item.repeticoesNaCopy||[]),...(item.repeticoesDeAcao||[])];
  if(item.campoEditado&&meta.tipo==='copy'&&!entregaCopy.composta(item)){
   apontamentos.push(...require('./edicao-localizada.cjs').conferirRepeticao(item,meta.pedido,[meta.nome]));
  }
  if(item.materialInformado?.pendencia)apontamentos.push(item.materialInformado.pendencia);
  if(item.cortes){
   campos.conferenciaDosCortes=require('./work/multicliente/cortes-do-video.cjs').conferirEntrega(item,require('./work/multicliente/escopo.cjs').documentosEditoriais(item.packet));
   if(campos.conferenciaDosCortes.problema)apontamentos.push(campos.conferenciaDosCortes.problema);
  }
  const gerencia=require('./recibo-gerencia.cjs');
  const origem={pedido:meta.id,cliente:meta.cliente,ator:meta.ator,versao:v.id,ficha:item.numero||null,gerente};
  const edicaoDeLegenda=item.campoEditado&&meta.tipo==='copy'&&item.formato!=='email'&&!entregaCopy.composta(item);
  const percurso=edicaoDeLegenda?require('./work/multicliente/fases-do-pedido.cjs').percursoPedido(meta.pedido):[];
  const opcoesDeTrecho=mensal?gerencia.trechosDaPropriaFicha(item,v.plan.pecas):[];
  const esquema=object({decisao:{type:'string',enum:['seguir para revisão humana','pedir ajuste']},parecer:string,...(mensal?{trechoDaFicha:string,chaveDoTrecho:{type:'string',enum:['outro',...opcoesDeTrecho.map(t=>t.chave)]}}:item.formato==='email'?{trechoDoEmail:string,conferenciaAntesDoDisparo:string}:edicaoDeLegenda?{trechoDaEdicao:string}:{}),...(percurso.length?{trechoDaOrigem:string,trechoDoDestino:string}:{})});
  const insumos={briefing:meta.pedido,criterio:ordem.criterio,verificar:ordem.conferir,fontePrevistaPeloMaestro:ordem.fontePrevista,campos,apontamentos,fontes:refs.filter(s=>(item.fontes||[]).includes(s.id)).slice(0,4).map(s=>[s.title,s.text?.slice(0,550)])};
  if(meta.tipo==='roteiro')insumos.criterioDaEntrevista=require('./work/multicliente/roteiro-cenas.cjs').criterioDeEntrevista(meta.pedido);
  if(meta.tipo==='copy'&&entregaCopy.composta(item)){
   insumos.conferenciaDaPeca={
    passagensConferidas:gerencia.evidenciasDaFicha(item,refs),
    passagensParaComparar:gerencia.trechosDosFormulariosParaConferir(entregaCopy.textoDaPeca(item),refs),
    orientacao:'Separe a existência de uma passagem documentada, a conclusão que ela sustenta e a aprovação da peça. Em cada objeção factual, cite as palavras do texto atual que ultrapassam o trecho. Um trecho transcrito do formulário está documentado mesmo quando sua aprovação é desconhecida. Confira o alcance, a negação, a frase anterior e as condições. A aprovação da redação nova pertence à etapa humana. Para uma pergunta ao público, avalie se ela é pertinente ao briefing e se contém premissa factual. A existência de uma pauta documentada sobre outro assunto não comprova que a entrega atende ao briefing atual.'
   };
  }
  if(edicaoDeLegenda)insumos.edicaoPedida={camposAlterados:[item.campoEditado].flat(),orientacao:'Copie em trechoDaEdicao a passagem atual que fundamenta a avaliação da mudança. Quando a equipe pede para retirar algo, confira se isso continua no texto final. Separe qualquer problema encontrado nos campos preservados.'};
  if(edicaoDeLegenda){
   insumos.evidenciasDaEdicao=gerencia.evidenciasDaFicha(item,refs).filter(e=>insumos.edicaoPedida.camposAlterados.includes(e.campo));
   if(percurso.length)insumos.percursoPedido={origem:percurso[0],destino:percurso[1],orientacao:'Que ação liga os dois pontos na versão final? Copie em trechoDaOrigem e trechoDoDestino as passagens dos campos editados que explicam a operação em cada ponta. Se faltar uma, deixe seu trecho vazio e peça ajuste. Uma lista de locais ou uma sugestão de visita não explica o percurso. Avalie as afirmações com as evidências da edição.'};
  }
  const criterioDoRoteiro=item.cortes?'Para este roteiro de edição, avalie se os trechos escolhidos respondem ao pedido, se a ordem de montagem faz sentido e se a conferência de fala e minutagem localizou divergências. Só exija direção de novas cenas se a equipe a solicitou.':'Em roteiro confira cenas, ações, falas e duração.';
  const instrucao='Você é o gerente de Marketing. Leia a peça final do funcionário e confira o briefing e o critério do maestro à luz das evidências. '+criterioDoRoteiro+' Registre uma observação específica e indique se precisa de ajuste antes de seguir para avaliação humana. Se uma métrica futura não pode ser verificada aqui, diga isso. Não atribua aprovação humana.';
  if(mensal){
   if(v.plan.pecas.some(p=>p.materialInformado?.pedido===meta.id))insumos.briefing=v.packet.brief;
   if(item.materialInformado)insumos.informacaoDaEquipe={...item.materialInformado,limite:'Informação dada pela pessoa que fez o pedido. A referência a um arquivo não demonstra seu conteúdo.'};
   insumos.passagensDaFicha=opcoesDeTrecho;
   insumos.fichaAvaliada={numero:item.numero,titulo:item.titulo,data:item.data};
   const paralelosDoCronograma=require('./calendario-entrega.cjs').comparacoesDoCronograma(item,v.packet,v.audit);
   if(paralelosDoCronograma.length)insumos.comparacoesDoCronograma={paralelos:paralelosDoCronograma,orientacao:'Compare os dois trechos citados para decidir se a peça atual oferece outra contribuição. Um título ou um tema em comum pode caber na campanha. Se reconhecer repetição da ação, confira se a retomada foi pedida no briefing ou decorre de uma regra confirmada. Quando apontar necessidade de refação, identifique a mudança que o leitor deve perceber.'};
   if(item.comparacaoComPlanoAnterior)insumos.conferenciaDeReuso={...item.comparacaoComPlanoAnterior,orientacao:'Compare a ação anterior com a peça final. Avalie se o público ganha um enfoque diferente ou se a retomada é um compromisso atual documentado. Mudar só a redação do título é insuficiente. A presença da peça no arquivo anterior não demonstra que foi publicada ou aprovada. Confira se alguma menção a mês, campanha ou evento anterior foi tratada como atual.'};
   insumos.contextoDoPlanejamento=gerencia.contextoDoPlanejamento(v,ordem.conferir,item);
   insumos.evidenciasDaFicha=gerencia.evidenciasDaFicha(item,refs);
   insumos.dependencias=v.plan.pecas.filter(p=>(item.dependencias||[]).includes(p.numero)).map(p=>({numero:p.numero,titulo:p.titulo,data:p.data}));
  }
  const instrucoesFicha=' Avalie exclusivamente a ficha identificada. Escolha em chaveDoTrecho a passagem de passagensDaFicha que fundamenta seu parecer e explique a ligação. Se usar outra passagem, escolha outro e copie em trechoDaFicha um único trecho literal de um único campo. A passagem identifica a ficha avaliada. A comprovação dos fatos depende das fontes. Se faltar uma informação, cite o trecho que precisa ser completado. Outras peças citadas nas fontes ou dependências são contexto. Um critério sobre a coerência do conjunto não exige que cada publicação cite os outros episódios. Diferencie obrigação expressa no briefing ou na fonte, interpretação do critério do maestro e sugestão editorial. Aponte o trecho que fundamenta a obrigação quando disser que falta um item obrigatório. Os resumos das fontes são parciais. Consulte também as evidências literais de cada afirmação. Para depoimentos, diferencie orientação para gravar, fala efetivamente registrada e material bruto ainda necessário. Só afirme o que a pessoa falou se houver fala identificada. Se faltar a gravação, indique que falta conferir seu conteúdo. Métricas de resultado futuro só afetam a decisão quando o texto as apresenta como alcançadas ou garantidas.';
  const instrucaoEmail=' Em parecer, avalie exclusivamente o texto público final. Examine o convite no conjunto: uma única chamada pode atender à ação solicitada. Em trechoDoEmail copie a passagem literal da versão final que fundamenta o parecer. Se apontar uma omissão, cite a passagem que precisaria mudar. Em conferenciaAntesDoDisparo liste apenas preparativos de configuração, destino ou segmentação a conferir pela equipe; deixe vazio quando não houver. Avalie a decisão editorial mesmo quando a configuração ainda estiver pendente.';
  const prompt=instrucao+(mensal?instrucoesFicha:item.formato==='email'?instrucaoEmail:'')+' '+JSON.stringify(insumos);
  const revisarFicha=(p,s)=>{
   if(mensal)trilha.registrar(gerente,'Revisando a pauta '+item.numero+' · '+item.titulo);
   const leitura=ask(p,s,{papel:gerente});
   const citacao=opcoesDeTrecho.find(t=>t.chave===leitura.chaveDoTrecho);
   return citacao?{...leitura,trechoDaFicha:citacao.texto}:leitura;
  };
  let {parecer,retomado}=gerencia.conferir(dir,origem,prompt,esquema,revisarFicha);
  if(insumos.conferenciaDaPeca){
   const textoPublico=entregaCopy.textoDaPeca(item);
   const divergencia=gerencia.chamadaOmitidaNoParecer(parecer.parecer,textoPublico);
   if(divergencia){
    trilha.registrar(gerente,'Reabriu o parecer sobre a chamada da peça',{'Parecer anterior':parecer.parecer,'Motivo':divergencia});
    const nova=gerencia.conferir(dir,origem,prompt+' '+divergencia,esquema,revisarFicha);
    parecer=nova.parecer;retomado=nova.retomado;
    if(gerencia.chamadaOmitidaNoParecer(parecer.parecer,textoPublico)){
     trilha.registrar(gerente,'A releitura ainda divergiu da chamada visível',{'Segundo parecer':parecer.parecer});
     parecer={decisao:'pedir ajuste',parecer:'Parecer inconclusivo. '+divergencia};
    }
   }
  }
  if(edicaoDeLegenda){
   const conferir=require('./edicao-localizada.cjs').divergenciaNoParecer;
   const divergencia=conferir(parecer,item,percurso);
   if(divergencia){
    trilha.registrar(gerente,'Devolveu o parecer para conferir o texto entregue',{'Parecer anterior':parecer.parecer,'Motivo':divergencia});
    const nova=gerencia.conferir(dir,origem,prompt+' '+divergencia+' Releia os campos alterados e registre um novo parecer.',esquema,revisarFicha);
    parecer=nova.parecer;retomado=nova.retomado;
    const restante=conferir(parecer,item,percurso);
    if(restante)parecer={...parecer,decisao:'pedir ajuste',parecer:'Parecer inconclusivo. '+restante};
   }
  }
  const conferirFormato=m=>require('./work/multicliente/conflito-enquete.cjs').conflitoNoParecer(meta.pedido,m,campos);
  const conflitoDeFormato=campos.transcricoesConferidas&&(conferirFormato(parecer.parecer)||
   (parecer.decisao==='pedir ajuste'&&campos.telasPorData&&
    'O anexo e a entrega já coincidem em perguntas, alternativas, ordem e datas. Confira o motivo da devolução. Identifique a exigência do pedido que ainda falta e a tela correspondente. Se a dúvida for sobre a redação do próprio anexo, registre-a à parte para decisão da equipe. Se houver outro problema de fato, mantenha a devolução e explique-o.'));
  if(conflitoDeFormato){
   trilha.registrar(gerente,'Devolveu o parecer para conferir o formato solicitado',{'Pedido da equipe':meta.pedido,'Parecer anterior':parecer.parecer,'Motivo':conflitoDeFormato});
   const transcricao=campos.perguntasPorTela?.length;
   const novaInstrucao=transcricao?'Faça uma conferência independente da transcrição antes da avaliação humana. A conferência literal já comparou cada pergunta, cada alternativa, a ordem e o dia entre o original e a entrega. Cada linha identifica a fonte e a quantidade real de alternativas daquela tela. Use o pedido integral para verificar se há outra exigência. Se pedir ajuste, cite em exigencia a passagem exata do pedido ou do critério que ficou sem atendimento e em parecer explique o problema na entrega. Para exigir a alteração de um trecho fiel ao anexo, identifique a instrução da equipe que autoriza a mudança. A fonte prevista pelo maestro informa onde comprovar o indicador da agência. Uma ocorrência em outra entrega do cliente exige um registro dessa entrega. Encaminhar leva a peça à equipe para revisão. '+JSON.stringify({pedido:meta.pedido,criterio:ordem.criterio,verificar:ordem.conferir,fontePrevista:ordem.fontePrevista,telasConferidasComOAnexo:campos.perguntasPorTela,distribuicaoPorDia:campos.telasPorData,entrega:campos.telas,apontamentos}):prompt+' '+conflitoDeFormato;
   const esquemaDaLeitura=transcricao?object({...esquema.properties,exigencia:string}):esquema;
   const novo=gerencia.conferir(dir,origem,novaInstrucao,esquemaDaLeitura,revisarFicha);
   parecer=novo.parecer;retomado=novo.retomado;
   const semBase=transcricao&&parecer.decisao==='pedir ajuste'&&(!parecer.exigencia?.trim()||![meta.pedido,ordem.conferir,ordem.criterio].some(s=>s?.includes(parecer.exigencia.trim())));
   const divergencia=conferirFormato(parecer.parecer);
   if(divergencia||semBase){
    trilha.registrar(gerente,'Segunda leitura ainda diverge do formato confirmado',{'Segundo parecer':parecer.parecer,'Exigência citada':parecer.exigencia||'',motivo:divergencia||'O parecer não localizou a exigência no pedido ou no critério do maestro.'});
    parecer={decisao:'pedir ajuste',parecer:'Parecer inconclusivo sobre o formato. Conferir as telas com a resposta da equipe.'};
   }
  }
  const envioAlegado=gerencia.envioAtribuidoAoEnsaio(parecer.parecer,meta.ator);
  if(envioAlegado){
   trilha.registrar(gerente,'Solicitou nova leitura do parecer sobre o ensaio privado',{'Parecer anterior':parecer.parecer,'Trecho sobre envio':envioAlegado});
   const nova=gerencia.conferir(dir,origem,prompt+' Esta versão está em ensaio privado. Reavalie exclusivamente a entrega atual. O histórico da tarefa original pertence a outra versão. Aponte problemas da peça com seus trechos e preserve os que continuar encontrando. Nenhuma pessoa enviou ou aprovou esta versão durante o ensaio.',esquema,revisarFicha);
   parecer=nova.parecer;retomado=nova.retomado;
   if(gerencia.envioAtribuidoAoEnsaio(parecer.parecer,meta.ator)){
    trilha.registrar(gerente,'Registrou divergência sobre o envio',{'Segundo parecer':parecer.parecer});
    parecer={decisao:'pedir ajuste',parecer:'Parecer inconclusivo. A gerência atribuiu um envio ou aprovação a esta versão privada. Conferir o parecer.'};
   }
  }
  const falha=mensal&&gerencia.falhaDeIdentificacao(parecer,item,v.plan.pecas);
  if(falha){
   trilha.registrar(gerente,'Devolveu o parecer para conferir a ficha '+item.numero,{'Motivo da devolução':falha,'Parecer anterior':parecer.parecer,'Trecho apontado':parecer.trechoDaFicha});
   const nova=gerencia.conferir(dir,origem,prompt+' '+falha,esquema,revisarFicha);
   parecer=nova.parecer;
   retomado=nova.retomado;
   if(!gerencia.correspondeAFicha(parecer,item,v.plan.pecas)){
    trilha.registrar(gerente,'Segunda conferência da ficha '+item.numero+' requer revisão humana',{'Parecer anterior':parecer.parecer,'Trecho apontado':parecer.trechoDaFicha});
    parecer={decisao:'pedir ajuste',parecer:'Parecer inconclusivo. Conferir a ficha '+item.numero+' · '+item.titulo+' e seu trecho antes de avaliar a entrega.'};
   }
  }
  const medicaoAusente=mensal&&gerencia.conclusaoSemMedicao(parecer,insumos.contextoDoPlanejamento);
  if(mensal&&item.comparacaoComPlanoAnterior?.precisaConferir)apontamentos.push('Conferir a retomada de '+item.comparacaoComPlanoAnterior.origem.documento+' · '+(item.comparacaoComPlanoAnterior.parecer?.motivo||'A nova abordagem ainda não foi diferenciada da anterior.'));
  if(medicaoAusente){
   trilha.registrar(gerente,'Conferência da justificativa estratégica da pauta '+item.numero,{'Parecer recebido':parecer.parecer,'Conferir':medicaoAusente});
   apontamentos.push(medicaoAusente);
  }
  let detalhesEmail;
  if(item.formato==='email'){
   const passagem=parecer.trechoDoEmail?.trim();
   const localizada=require('./work/multicliente/email.cjs').localizarCitacao(item,passagem);
   detalhesEmail={'Versão do e-mail':v.id,'Parecer editorial original':parecer.parecer,'Trecho citado pela gerência':passagem||'Sem citação','Correspondência na versão final':localizada?'Localizada':'Conferência pendente','Orientações de disparo recebidas da equipe':campos.orientacoesInternas.join('\n'),'Conferência operacional apontada pela gerência':parecer.conferenciaAntesDoDisparo||'Nenhuma registrada neste parecer'};
   if(!localizada)parecer={...parecer,decisao:'pedir ajuste',parecer:'Parecer inconclusivo. A passagem citada pela gerência precisa ser localizada na versão final do e-mail.'};
  }
  if(!parecer.parecer.trim())parecer.parecer='Parecer inconclusivo. Solicitar conferência humana.';
  const ajuste=parecer.decisao==='pedir ajuste'||apontamentos.length>0||parecer.parecer.startsWith('Parecer inconclusivo');
  const parcial=item.revisaoSite&&item.pendenciasDeOrigem;
  const revisaoPublica=parcial?require('./work/multicliente/originais-site.cjs').parecerParcial(parecer.parecer,parcial):parecer.parecer;
  const apontamentosPublicos=apontamentos.filter(a=>a!==parcial);
  const motivo=(mensal?'Pauta '+item.numero+' · ':'')+revisaoPublica+(apontamentosPublicos.length?' · '+apontamentosPublicos.length+' apontamento(s) para conferência: '+apontamentosPublicos.join(' | '):'');
  if(mensal){
   const ficha=calendario.fichas.find(f=>f.numero===item.numero);
   ficha.parecerGerencial={gerente,versao:v.id,celula:ordem.celula,criterio:ordem.criterio,conferir:ordem.conferir,
    trecho:parecer.trechoDaFicha,parecer:revisaoPublica,estado:ajuste?'Revisão necessária':'Para revisão humana'};
  }
  pareceres.push({ajuste,motivo});trilha.registrar(gerente,(retomado?'Retomou o parecer registrado · ':'')+(ajuste?'Revisão necessária · ':'Encaminhou para avaliação humana · ')+motivo,parcial?{'Parecer original da gerência':parecer.parecer,'Escopo conferido':parcial}:detalhesEmail);
 }
 let estruturado=meta.tipo==="roteiro"&&/^Cena 1\r?\nAção:/m.test(v.corpo);
 if(estruturado){
  try{require('./selecao-editorial.cjs').cenas(v)}catch{
   estruturado=false;pareceres[0]={ajuste:true,motivo:'Estrutura de cena incompleta. Conferir as ações e falas na versão preservada.'};
  }
 }
 if(estruturado){
  const faltas=require('./selecao-editorial.cjs').pendenciasTecnicas(v,refs,meta.pedido);
  if(faltas.length)pareceres[0]={ajuste:true,motivo:faltas.map(p=>p.campo+' · '+p.pergunta).join(' ')};
 }
 if(estruturado&&pareceres[0]?.ajuste){
  if(!fs.existsSync(path.join(dir,"parecer-gerencial-inicial.json")))escrever("parecer-gerencial-inicial.json",pareceres);
  const {item,parecer}=require("./refacao-gerencial.cjs").ciclo({db,meta,v,ordem,refs,inicial:pareceres[0],registrarParecer:(p,n)=>{
   escrever("parecer-gerencial-rodada-"+n+".json",[p]);trilha.registrar(gerente,(p.ajuste?"Revisão necessária":"Encaminhou para avaliação humana")+" · rodada "+n+" · "+p.motivo)
  }});
  v={...item};pareceres[0]=parecer;texto=[v.abertura,v.corpo,v.final].filter(Boolean).join("\n\n");rotulos=identificarFontes(v.fontes||[]);
  v.pendencias=parecer.ajuste?parecer.motivo:"Aguardar avaliação humana.";
 }
 if(revisaoDeLegenda){
  const revisao=require('./revisao-legenda.cjs').revisar({v,meta,refs,db,st,trilha,gerente,funcionario,inicial:ordem.criterio});
  v={...revisao.v,estado:revisao.falhas.length?'Revisão necessária':'Para revisão humana'};
  escrever('conferencia-final-legenda.json',{versao:v.id,dados:revisao.dados,pendencias:revisao.falhas,parecer:revisao.parecer,etapas:revisao.conferenciaDasEtapas});
  if(revisao.pergunta){
   escrever('parecer-gerencial.json',[{ajuste:true,motivo:revisao.pergunta}]);
   const fontesComprovadas=identificarFontes(revisao.ids);
   escrever('resultado.json',{fim:new Date(),estado:'Aguardando informação',tipoPendencia:'contexto',titulo:meta.nome,texto:revisao.pergunta,versao:v.id,fontes:fontesComprovadas,detalhesDasFontes:documentosUtilizados(fontesComprovadas),etapasConferidas:revisao.conferenciaDasEtapas});
   return;
  }
  v.pendencias=revisao.falhas.join(' ')||'Aguardar avaliação humana.';
  pareceres.splice(0,pareceres.length,{ajuste:!!revisao.falhas.length,motivo:v.pendencias});
  texto=[v.abertura,v.corpo,v.final].filter(Boolean).join('\n\n');
  rotulos=identificarFontes(revisao.ids);
 }else if(v.revisaoSite){
  const {conferirNumeros}=require('./entrega-copy.cjs');
  for(const pagina of v.revisaoSite){
   const faltas=conferirNumeros({corpo:pagina.depois,conferencia:v.conferencia.filter(c=>c.pagina===pagina.pagina)},refs.filter(f=>f.id===pagina.fonte));
   if(faltas.length)pareceres.push({ajuste:true,motivo:'Conferir os dados do texto revisado em '+pagina.pagina+' · '+faltas.map(f=>f.trecho).join(' | ')});
  }
 }else if(meta.tipo==='copy'){
  const {conferirNumeros}=require('./entrega-copy.cjs');
  let faltas=conferirNumeros(v,refs);
  if(faltas.length&&v.formato!=='email'&&!v.campoEditado&&!entregaCopy.composta(v)){
   const ledger=require('./work/multicliente/afirmacoes.cjs'),redator=require('./work/consulta-editorial.cjs');
   const contexto=ledger.select(refs,meta.pedido,5);
   trilha.registrar(gerente,'Devolveu a legenda. O número '+faltas.map(f=>f.numero).join(', ')+' carece de evidência para a população citada.');
   let candidata=st.list(db,'pieces',meta.cliente).find(p=>p.parent===v.id&&p.revisaoNumerica===1);
   if(!candidata){
    const campos=redator.escrever('Reescreva a legenda atendendo ao briefing. Quando números estiverem em dúvida, você pode resolver o pedido com orientações práticas documentadas e omitir as estatísticas. Nunca deduza mecanismos ou causas a partir de uma diferença observada entre grupos. Ao usar um indicador, identifique a fonte e preserve o escopo. Responda à questão da abertura com uma orientação concreta sustentada pelo material disponível. Use linguagem natural. Não inclua notas internas no texto. '+JSON.stringify({pedido:meta.pedido,anterior:trilha.texto(v),fontes:contexto.map(s=>[s.id,s.text.slice(0,s.task&&meta.pedido.includes(String(s.task))?7600:1100)])}),object({titulo:string,abertura:string,corpo:string,final:string}));
    const checks=ledger.inspect(campos,contexto);
    candidata=st.create(db,'pieces',meta.cliente,{...campos,revisaoNumerica:1,parent:v.id,author:'IA',kind:'copy',test:v.test,packet:v.packet,request:meta.pedido,conferencia:checks,fontes:ledger.ids(checks)});
   }
   const campos=trilha.texto(candidata),checks=candidata.conferencia;
   trilha.registrar(funcionario,'Refação da legenda após a conferência dos números',trilha.texto(candidata));
   const ok=campos.corpo.trim()&&checks.length&&checks.every(c=>['sustentada','editorial'].includes(c.status))&&!conferirNumeros(candidata,contexto).length;
   if(ok){
    const revisao=ask('Avalie se a nova legenda cumpre o briefing, responde à abertura e pode seguir para revisão humana. Solicite ajuste se a afirmação central perdeu a fonte, virou generalização ou o texto ficou vazio de conteúdo. '+JSON.stringify({briefing:meta.pedido,candidata:campos,conferencia:checks}),object({decisao:{type:'string',enum:['seguir para revisão humana','pedir ajuste']},parecer:string}));
    if(revisao.decisao==='seguir para revisão humana'&&revisao.parecer.trim()){
     v=candidata;v.pendencias='Aguardar avaliação humana.';texto=[v.abertura,v.corpo,v.final].filter(Boolean).join('\n\n');rotulos=identificarFontes(v.fontes);
     faltas=[];pareceres.splice(0,pareceres.length,{ajuste:false,motivo:revisao.parecer});trilha.registrar(gerente,'Encaminhou a refação para avaliação humana · '+revisao.parecer,trilha.texto(v));
    }else trilha.registrar(gerente,'Candidata pendente · '+revisao.parecer);
   }
  }
  if(faltas.length){
   const numeros=[...new Set(faltas.map(f=>f.numero))].join(', ');
   const pergunta='Qual documento sustenta '+numeros+' no contexto desta legenda? A proposta completa está no histórico para conferência.';
   trilha.registrar(gerente,'Retirou a legenda da entrega para conferir a afirmação: '+faltas.map(f=>f.trecho).join(' '),trilha.texto(v));
   pareceres.push({ajuste:true,motivo:pergunta});texto=pergunta;
   v={...v,pendencias:'Conferir o dado e a população a que ele se refere antes de usar a legenda.'};
  }
 }
 let direcaoDeArte;
 const direcao=require('./direcao-da-copy.cjs');
 if(meta.tipo==='copy'&&v.id&&direcao.solicitaDirecao(meta.pedido)){
  const arquivo='direcao-da-copy-'+v.id+'.json';
  try{
   if(fs.existsSync(path.join(dir,arquivo)))direcaoDeArte=ler(arquivo);
   else{
    const {chamar}=await import('../motor.mjs');
    direcaoDeArte=await direcao.preparar(demanda,{id:v.id,titulo:v.titulo,texto,legendaPendente:pareceres.some(p=>p.ajuste)},{delegar,chamar,registrar:trilha.registrar});
    escrever(arquivo,direcaoDeArte);
   }
  }catch{
   direcaoDeArte={versao:v.id,estado:'Revisão necessária',parecer:'A Criação não concluiu a conferência do direcionamento.'};
   trilha.registrar('Executor',direcaoDeArte.parecer);
  }
  if(direcaoDeArte.estado==='Revisão necessária')pareceres.push({ajuste:true,motivo:direcaoDeArte.parecer});
 }
 if(mensal){
  const periodo=require('./recibo-gerencia.cjs').conferirPeriodoDaEstrategia(v);
  if(periodo){
   calendario.conferenciaDaEstrategia=periodo;
   texto=textoCalendario(calendario);
   pareceres.push({ajuste:true,motivo:periodo.motivo,versao:v.id,escopo:'estratégia mensal'});
   trilha.registrar(gerente,'Período do indicador da estratégia a conferir',{'Passagem da estratégia':periodo.passagem,'Conferência':periodo.motivo});
  }
 }
 escrever("parecer-gerencial.json",pareceres);
 if(lista.length&&v.id&&texto&&(!pareceres.some(p=>p.ajuste)||meta.tipo==='roteiro'&&/^Cena 1\r?\nAção:/m.test(texto))){
  try{
   const usos=memoria.conferirEntrega(lista,texto,ask,v.conferencia,pareceres);
   const hashTexto=require('node:crypto').createHash('sha256').update(texto,'utf8').digest('hex');
   escrever('conferencia-orientacoes-'+v.id+'.json',{versao:v.id,hashTexto,usos});
  }catch(e){trilha.registrar(gerente,'Não foi possível conferir a aplicação das orientações nesta versão.')}
 }
 function documentosUtilizados(usados){return (v.packet?.dropbox?.sources||[]).flatMap((d,i)=>{
  const rotulo='D'+(i+1)+' · '+d.title;
  if(!usados.includes(rotulo))return [];
  const c=d.cobertura;
  const matriz=c?.matriz&&c.consultadoEm?'Matriz de '+c.consultadoEm.slice(0,10)+' · '+((c.completaNaMatriz??c.completaNoEscopo)?'cobertura comprovada no escopo então visível':c.situacao==='sem registro'?'tarefa ausente naquela matriz':'cobertura integral pendente naquela matriz'):'';
  const recente=c?.ultimaVerificacao?.inventario||c?.ultimaVerificacao;
  const inventario=recente?.data?'Inventário de '+recente.data+' · '+[recente.situacao,recente.limite].filter(Boolean).join(' · '):'';
  return [{rotulo,arquivo:d.path,revisao:d.rev,tarefa:d.task,projeto:d.project,...require('./work/multicliente/texto-formulario.cjs').estadosDaFonte(d),cadastradoPor:d.cadastradoPor,metodoDeLeitura:d.metodoDeLeitura,coleta:[d.limiteDaColeta||d.limite,inventario,matriz].filter(Boolean).join('\n'),autoria:d.autoria}];
 }).concat(require('./work/multicliente/reunioes.cjs').falasUtilizadas(v.packet?.read_ai?.excerpts,usados))}
 const detalhesDasFontes=documentosUtilizados(rotulos);
 for(const fonte of refs.filter(f=>f.type==='material informado pela equipe')){
  const rotulo=fonte.id+' · '+fonte.title;
  if(rotulos.includes(rotulo))detalhesDasFontes.push({rotulo,metodoDeLeitura:'Conteúdo fornecido por '+fonte.informadoPor+' na resposta '+fonte.pedidoDeOrigem+'.',coleta:'Trecho informado pela equipe. A publicação externa permanece sem conferência direta.'});
 }
 if(mensal)for(const fonte of refs.filter(f=>f.type==='legenda transcrita')){
  const rotulo=fonte.id+' · '+fonte.title;
  if(rotulos.includes(rotulo))detalhesDasFontes.push({rotulo,arquivo:fonte.caminho,revisao:fonte.rev,coleta:'Legenda com minutagem lida no Dropbox.'});
 }
 let conferenciaDosCortes;
 if(meta.tipo==='roteiro'&&v.cortes&&texto===v.corpo){
  const fontesDosCortes=require('./work/multicliente/escopo.cjs').documentosEditoriais(v.packet);
  const leitura=require('./work/multicliente/cortes-do-video.cjs').conferirEntrega(v,fontesDosCortes);
  if(leitura.problema)pareceres.push({ajuste:true,motivo:leitura.problema,versao:v.id});
  else conferenciaDosCortes={...leitura,versao:v.id};
 }
 const ritmo=estruturado&&!v.cortes?require('./selecao-editorial.cjs').ritmoDoRoteiro(meta.pedido,v):undefined;
 escrever("resultado.json",{fim:new Date(),estado:require('./recibo-gerencia.cjs').estadoDaEntrega(v.estado,pareceres),titulo:v.titulo||meta.nome,versao:v.id,texto,calendario,formatoDaFicha:mensal?3:undefined,ritmo,conferenciaDosCortes,direcaoDeArte,pendencias:v.pendencias||v.plan?.pendencias||"",fontes:rotulos,detalhesDasFontes});
 }finally{db.close()}})().catch(e=>{
  if(meta.reserva&&meta.ator==='Operador · perfil de ensaio'&&['BASE_EXPOSTA_A_RESERVA','ENTRADA_EXPOSTA_A_RESERVA'].includes(e.code)){
   const tipoPendencia=e.code==='ENTRADA_EXPOSTA_A_RESERVA'?'referência presente na entrada da Redação':'referência presente na versão de origem';
   escrever('resultado.json',{fim:new Date(),estado:'Ensaio retido',tipoPendencia,titulo:meta.nome,texto:e.message});
   return;
  }
  if(meta.reserva&&meta.ator==='Operador · perfil de ensaio'&&e.code==='PROPOSTA_COINCIDENTE_COM_RESERVA'){
   escrever('resultado.json',{fim:new Date(),estado:'Ensaio retido',tipoPendencia:'coincidência com referência reservada',titulo:meta.nome,
    texto:'As duas tentativas de redação coincidiram com trechos da referência reservada. A conferência reteve a entrega. Os campos afetados estão no histórico.'});
   return;
  }
  console.error(e.message);trilha.registrar('Executor','Interrompido · '+e.message.slice(0,250));
  escrever('resultado.json',{fim:new Date(),estado:'Interrompido',erro:'O executor não concluiu este pedido. O briefing foi preservado.'});process.exitCode=1;
 });

