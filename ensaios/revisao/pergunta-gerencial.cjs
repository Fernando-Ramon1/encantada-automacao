function aguardar(resultado,pareceres){
 const perguntas=[...new Set(pareceres.flatMap(p=>p.analise?.perguntasEssenciais||[]).map(p=>p.trim()).filter(Boolean))];
 if(!perguntas.length)return null;
 if(!resultado.versao||typeof resultado.texto!=='string')throw Error('A pergunta deve preservar a versão e seu texto');
 return {...resultado,estado:'Aguardando informação',tipoPendencia:'contexto',pareceresGerenciais:structuredClone(pareceres),perguntaGerencial:{versao:resultado.versao,perguntas},pendencias:perguntas.join('\n')};
}
function baseDaResposta(anterior,atual){
 if(!anterior?.resultado?.perguntaGerencial)return null;
 const r=anterior.resultado;
 if(r.estado!=='Aguardando informação'||!r.versao||r.perguntaGerencial.versao!==r.versao||anterior.cliente!==atual.cliente||anterior.tipo!==atual.tipo||anterior.ator!==atual.ator||(atual.tipo==='mensal'&&anterior.mes!==atual.mes))throw Error('A resposta não corresponde à versão que aguarda informação');
 return anterior;
}
module.exports={aguardar,baseDaResposta};
