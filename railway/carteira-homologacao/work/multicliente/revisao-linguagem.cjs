const {ask,object,string}=require('../consulta-editorial.cjs');
const guide='Escreva para quem vai ler a publicação. Prefira sujeito e verbo direto. Diga quem faz o quê com palavras naturais, preserve o sentido técnico, os critérios e os limites da atuação. Quando o documento descreve o acompanhamento de uma verificação, respeite esse papel. Evite construções impessoais, substantivos em sequência e linguagem de relatório. As referências ficam na conferência separada, inclusive quando o briefing pede citações. Não insira códigos, atribuições ao briefing, notas ou bibliografia na legenda.';
function issues(text,ids=[]){
 const s=String(text||''), reasons=[];
 if(/\b(?:(?:atend\w*|cumpr\w*|observ\w*)\s+(?:integralmente\s+)?[aà]s?\s+premissas?|(?:premissas?|requisitos?|diretrizes?)\s+(?:definid[ao]s?|estabelecid[ao]s?|previ[st]+[ao]s?)\s+(?:em|no|pelo)\s+(?:projeto|plano|documento)|(?:aderência|conformidade)\s+(?:com\s+|[aà]s?\s+)(?:as\s+)?premissas?)\b/i.test(s))reasons.push('Use palavras de conversa para ligar o item observado ao documento usado na comparação. Mantenha o nome do documento e os termos que identificam o item técnico.');
 if(/\b(?:busc\w*|vis\w*|pretend\w*|procur\w*|tem por finalidade|tem como objetivo)\s+(?:a\s+)?(?:assegurar|garantir)\s+(?:(?:o|a)\s+)?(?:cumprimento|conformidade|atendimento|aderência)\b/i.test(s))reasons.push('Substitua a finalidade abstrata pela ação da equipe e pelo critério com que ela compara o item observado.');
 if(require('./fidelidade.cjs').repetitions(s.split(/\n\s*\n/)).size)reasons.push('Varie a abertura dos parágrafos sem mudar o sentido técnico.');
 if(ids.some(id=>/^[A-Z]+\d+$/.test(id)&&new RegExp('\\b'+id+'\\b').test(s))||/\b(?:conforme|segundo|de acordo com) (?:a |o )?(?:fonte|briefing|documento interno)\b|\b(?:fonte|referência)s?\s*[:#]|\[(?:[DTRM]\d+|fonte[^\]]*)\]/i.test(s))reasons.push('Referência interna no texto de publicação');
 if(/\b(?:ocorre|realiza-se|efetua-se|procede-se|é realizada?|é efetuada?)\s+(?:(?:a|à|uma?|o)\s+)?(?:vistoria|verificação|avaliação|análise|inspeção)|\b(?:acompanha|verifica|avalia|realiza)-se\b|\b(?:com o (?:objetivo|intuito) de|para fins de|visando [aà] realização|no que (?:tange|concerne) a)\b/i.test(s))reasons.push('Construção impessoal ou burocrática');
 if(/\b(?:com o acompanhamento (?:do|da)|conforme os normativos|para garantir que .* sejam cumprid[ao]s|atendimento (?:integral )?ao projeto estabelecido)\b/i.test(s))reasons.push('Use uma formulação direta e concreta para o público');
 return reasons;
}
function revise(fields,ids,infer=ask){
 const changes={};
 for(const [field,value] of Object.entries(fields)){
  const reasons=issues(value,ids);
  if(!reasons.length)continue;
  const {texto}=infer(guide+' Reescreva somente o texto recebido. Mantenha datas, estrutura, formato, instruções de cena e fatos. '+JSON.stringify({texto:value,problemas:reasons}),object({texto:string}));
  if(!texto.trim()||issues(texto,ids).length)throw Error('Revisão editorial pendente no campo '+field+'. A nova versão ainda contém linguagem burocrática ou referência interna.');
  changes[field]={antes:value,depois:texto,motivos:reasons};fields[field]=texto;
 }
 return changes;
}
module.exports={guide,issues,revise};
