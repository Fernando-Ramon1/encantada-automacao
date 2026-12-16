const {units}=require('./work/multicliente/afirmacoes.cjs');
const {fonteDaPassagem}=require('./work/multicliente/provas-ficha.cjs');
const percentuais=texto=>Array.from(texto.matchAll(/(?<![\d.,])\d+(?:[.,]\d+)?\s*%/gu),m=>m[0].replace(/\s/g,'').replace('.',','));
function composta(item){
 return Boolean(item.formatoComposto||item.laminas?.length||item.telas?.length||/^(?:Lâmina|Tela) 1\r?\n/m.test(item.corpo||''));
}
function comStories(item,stories){
 if(!stories)return item;
 return {...item,formatoComposto:true,telas:stories.corpo,
  conferencia:[...(item.conferencia||[]),...(stories.conferencia||[]).map(c=>({...c,field:'telas'}))],fontes:[...new Set([...(item.fontes||[]),...(stories.fontes||[])])]};
}
function textoDaPeca(item){
 if(item.formato==='email')return [item.titulo&&'Assunto: '+item.titulo,item.abertura&&'Prévia: '+item.abertura,item.corpo,item.final].filter(Boolean).join('\n\n');
 const telas=Array.isArray(item.telas)?item.telas.join('\n\n'):item.telas;
 return [item.abertura,item.corpo,item.final,telas&&'Stories\n'+telas].filter(Boolean).join('\n\n');
}
function camposDeRevisao(item,campos){
 if(item.formato==='email'){
  const email=require('./work/multicliente/email.cjs');
  const operacao=email.separar(item.request).operacao;
  return {assunto:campos.titulo,previa:campos.abertura,mensagem:campos.corpo,encerramento:campos.final,
   orientacoesInternas:operacao,pendenciasDaVersao:item.pendencias||'',
   instrucaoDeLeitura:[
    'Revise o assunto, a prévia, a mensagem e o encerramento como o destinatário os verá. Confira se a chamada permite realizar a ação pedida e se o destino do botão precisa de confirmação.',
    'Confira na fonte qualquer afirmação sobre a situação atual do destinatário, a disponibilidade ou o prazo. Ter iniciado um processo, por si só, não comprova que ele continua disponível.',
    operacao.length?'As orientações internas abaixo acompanham a entrega para a equipe. Avalie separadamente se a configuração foi comprovada. Uma regra de segmentação registrada ali não precisa aparecer na mensagem ao destinatário. Ao apontar uma falha na redação, cite o trecho público e diga qual informação ele contradiz.':''
   ].filter(Boolean).join(' ')};
 }
 if(!campos.telas||campos.abertura||campos.corpo||campos.final)return campos;
 const {titulo,...publicos}=campos;
 publicos.instrucaoDeLeitura='A peça pública começa em Tela 1. Avalie sua primeira frase como abertura. Se pedir refação, cite a frase e explique a mudança necessária.';
 const convites=units(Array.isArray(campos.telas)?campos.telas.join('\n'):campos.telas).filter(require('./work/multicliente/pedido-formato.cjs').conviteExplicito);
 if(convites.length){
  publicos.convitesNoTexto=convites;
  publicos.instrucaoDeLeitura+=' Estes convites estão na peça. Avalie a pertinência da ação, sua segurança e a evidência de disponibilidade quando ela depende da instituição. Em caso de problema, identifique qual convite precisa mudar.';
 }
 const transcricoes=(item.conferencia||[]).filter(c=>c.field==='telas'&&c.status==='transcrita do anexo'&&c.id);
 if(transcricoes.length){
  publicos.transcricoesConferidas=transcricoes.map(c=>({dia:c.dia,fonte:c.id}));
  const blocos=Array.isArray(campos.telas)?campos.telas:campos.telas.split(/\n\s*\n/u);
  const telas=blocos.map((bloco,i)=>{
   const rotulo=/^Tela (\d+)\r?\n/u.exec(bloco);
   return rotulo&&Number(rotulo[1])===i+1?bloco.slice(rotulo[0].length):bloco;
  });
  if(transcricoes.every(c=>c.dia&&c.pergunta&&Array.isArray(c.alternativas))&&
     !require('./work/multicliente/conflito-enquete.cjs').conferirPreservacao(transcricoes,telas).length){
   publicos.instrucaoDeLeitura=publicos.instrucaoDeLeitura.replace('A peça pública começa em Tela 1. Avalie sua primeira frase como abertura.','A primeira pergunta do anexo abre a primeira sequência. Os cabeçalhos de data identificam o dia do evento histórico.');
   publicos.primeiraPerguntaConferida=transcricoes[0].pergunta;
   publicos.perguntasPorTela=transcricoes.map((c,i)=>({tela:i+1,dia:c.dia,pergunta:c.pergunta,quantidadeDeAlternativas:c.alternativas.length,fonte:c.id}));
   publicos.telasPorData=Object.fromEntries([...new Set(transcricoes.map(c=>c.dia))].map(dia=>[dia,transcricoes.filter(c=>c.dia===dia).length]));
   publicos.instrucaoDeLeitura+=' A distribuição em telasPorData foi conferida no anexo de origem e no texto final. As datas identificam a sequência a que cada pergunta pertence. Confira se há algum requisito adicional no pedido. Ao sugerir uma alteração a um original que a equipe pediu preservar, identifique a divergência e peça decisão sobre ela.';
  }
  publicos.instrucaoDeLeitura+=' As perguntas e opções indicadas como transcritas foram comparadas ao anexo. Preserve sua redação literal quando a equipe tiver pedido isso. Uma opção de enquete expressa uma possibilidade para votação. Registre eventuais dúvidas sobre o original à parte. Confira ordem, datas e abrangência do pedido.';
 }
 return publicos;
}
function conferirNumeros(item,refs){
 const checks=item.conferencia||[];
 const campos=['titulo','abertura','corpo','final','laminas','telas'];
 const problemas=[];
 for(const campo of campos){
  const valor=item[campo];
  const texto=Array.isArray(valor)?valor.join('\n'):String(valor||'');
  for(const trecho of units(texto))for(const numero of new Set(percentuais(trecho))){
   const fonte=checks.some(c=>{
    return c.field===campo&&c.status==='sustentada'&&fonteDaPassagem(refs,c)
      &&percentuais(c.quote).includes(numero)&&c.claim&&percentuais(c.claim).includes(numero)&&trecho.includes(c.claim);
   });
   if(!fonte)problemas.push({campo,numero,trecho:trecho.trim()});
  }
 }
 return problemas;
}
module.exports={conferirNumeros,composta,comStories,textoDaPeca,camposDeRevisao};
