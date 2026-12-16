/** Valida o fundamento do parecer da IA antes de devolver uma montagem. */
export function motivoParaReverCoordenacao(parecer,requisitos,legendas,pendencias=[],provas=[]){
 const nota=parecer.parecer||'';
 if(/\b(?:conferência|revisão|avaliação) humana (?:não )?(?:identificou|confirmou|aprovou|reprovou|apontou|verificou)\b/iu.test(nota))return 'O parecer atribui uma avaliação a uma pessoa sem registro dessa avaliação.';
 if(parecer.decisao!=='refazer'||pendencias.length)return '';
 if(!requisitos.includes(parecer.requisito))return 'O parecer precisa indicar a exigência específica que motivou a devolução.';
 const ausencia=parecer.expressaoAusente?.trim();
 if(ausencia&&ausencia===parecer.requisito&&!/[“"].+[”"]/u.test(parecer.requisito)){
  return 'A alegação de ausência cita o comando do briefing inteiro. Confira a entrega que ele solicita. A equipe não pediu para exibir esse comando na tela.';
 }
 const contagem=provas.find(p=>p.requisito===parecer.requisito&&p.situacao==='contagem confere');
 if(contagem&&/\b(?:não (?:atende|cumpre|contém|apresenta)|faltam?)\s+(?:(?:às|as|aos|os)\s+)?(?:duas|dois|três|quatro|cinco|seis|[2-6])\s+(?:frases|textos|telas)\b/iu.test(nota)){
  return 'A contagem no MP4 já foi conferida: '+contagem.motivo+' Se o problema for o sentido de uma frase, identifique a tela e explique o que nela diverge do pedido.';
 }
 const trecho=parecer.trechoDoMP4?.trim();
 if(trecho&&legendas.some(l=>l.includes(trecho))&&nota.trim())return '';
 const termo=parecer.expressaoAusente?.trim();
 if(termo&&parecer.requisito.toLocaleLowerCase('pt-BR').includes(termo.toLocaleLowerCase('pt-BR'))&&!legendas.join(' ').toLocaleLowerCase('pt-BR').includes(termo.toLocaleLowerCase('pt-BR')))return '';
 return 'A devolução precisa de uma passagem localizada no MP4 ou de uma expressão exigida literalmente no pedido.';
}

export function pendenciaDaCoordenacao(parecer,linhas){
 const trecho=parecer.trechoDoMP4?.trim();
 const indicadas=trecho?linhas.flatMap((l,i)=>l.includes(trecho)?[i+1]:[]):[];
 return {tipo:'parecer da coordenação',requisito:parecer.requisito,trecho,motivo:parecer.parecer,...(indicadas.length===1?{tela:indicadas[0]}:{})};
}
