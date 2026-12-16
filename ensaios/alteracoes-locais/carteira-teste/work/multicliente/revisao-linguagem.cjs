const {ask,object,string}=require('../consulta-editorial.cjs');
const guide='Escreva para quem vai ler a publicação. Prefira sujeito e verbo direto. Diga quem faz o quê com palavras naturais, preserve o sentido técnico, os critérios e os limites da atuação. Quando o documento descreve o acompanhamento de uma verificação, respeite esse papel. Evite construções impessoais, substantivos em sequência e linguagem de relatório. Os registros de trabalho ficam na conferência separada. Preserve a atribuição pública de dados e as citações que a peça exige, sujeitas à conferência documental. Retire códigos internos e notas de produção do texto para publicação.';
function issues(text,ids=[]){
 const s=String(text||''), reasons=[];
 if(/\b(?:(?:atend\w*|cumpr\w*|observ\w*)\s+(?:integralmente\s+)?[aà]s?\s+premissas?|(?:premissas?|requisitos?|diretrizes?)\s+(?:definid[ao]s?|estabelecid[ao]s?|previ[st]+[ao]s?)\s+(?:em|no|pelo)\s+(?:projeto|plano|documento)|(?:aderência|conformidade)\s+(?:com\s+|[aà]s?\s+)(?:as\s+)?premissas?)\b/i.test(s))reasons.push('Use palavras de conversa para ligar o item observado ao documento usado na comparação. Mantenha o nome do documento e os termos que identificam o item técnico.');
 if(/\b(?:busc\w*|vis\w*|pretend\w*|procur\w*|tem por finalidade|tem como objetivo)\s+(?:a\s+)?(?:assegurar|garantir)\s+(?:(?:o|a)\s+)?(?:cumprimento|conformidade|atendimento|aderência)\b/i.test(s))reasons.push('Substitua a finalidade abstrata pela ação da equipe e pelo critério com que ela compara o item observado.');
 if(require('./fidelidade.cjs').repetitions(s.split(/\n\s*\n/)).size)reasons.push('Varie a abertura dos parágrafos sem mudar o sentido técnico.');
 if(ids.some(id=>/^[A-Z]+\d+$/.test(id)&&new RegExp('\\b'+id+'\\b').test(s))||/\b(?:conforme|segundo|de acordo com) (?:a |o )?(?:fonte|briefing|documento interno)\b|\b(?:fonte|referência)s?\s*[:#]\s*(?:briefing|acervo|Dropbox|eKyte|documento interno|(?:[DTRM]\d+)\b)|\[(?:[DTRM]\d+|fonte[^\]]*)\]/i.test(s))reasons.push('Referência interna no texto de publicação');
 if(/\b(?:ocorre|realiza-se|efetua-se|procede-se|é realizada?|é efetuada?)\s+(?:(?:a|à|uma?|o)\s+)?(?:vistoria|verificação|avaliação|análise|inspeção)|\b(?:acompanha|verifica|avalia|realiza)-se\b|\b(?:com o (?:objetivo|intuito) de|para fins de|visando [aà] realização|no que (?:tange|concerne) a)\b/i.test(s))reasons.push('Construção impessoal ou burocrática');
 if(/\b(?:com o acompanhamento (?:do|da)|conforme os normativos|para garantir que .* sejam cumprid[ao]s|atendimento (?:integral )?ao projeto estabelecido)\b/i.test(s))reasons.push('Use uma formulação direta e concreta para o público');
 return reasons;
}
function rotulosDoRoteiro(texto){
 const secoes={cierre:'Fechamento',apertura:'Abertura',desarrollo:'Desenvolvimento'};
 return texto.replace(/^([ \t]*)(cierre|apertura|desarrollo)(?=(?:[ \t]+emocional)?[ \t]*:)/gimu,(_,espaco,palavra)=>espaco+secoes[palavra.toLowerCase()]);
}
function revise(fields,ids,infer=ask,pendencias){
 const changes={};
 for(const [field,value] of Object.entries(fields)){
  if(typeof value!=='string')continue;
  const ortografia=String(value||'').replace(/\b(?:constróem|constrôem)\b/giu,p=>p===p.toUpperCase()?'CONSTROEM':p[0]==='C'?'Constroem':'constroem');
  const corrigido=field==='roteiro'?rotulosDoRoteiro(ortografia):ortografia;
  const reasons=issues(corrigido,ids);
  if(corrigido!==value&&!reasons.length){const motivos=[];if(ortografia!==value)motivos.push('Grafia do verbo construir na terceira pessoa do plural.');if(corrigido!==ortografia)motivos.push('Rótulo de seção do roteiro em português.');changes[field]={antes:value,depois:corrigido,motivos};fields[field]=corrigido;continue}
  if(!reasons.length)continue;
  const {texto}=infer(guide+' Reescreva somente o texto recebido. Mantenha datas, estrutura, formato, instruções de cena e fatos. '+JSON.stringify({texto:corrigido,problemas:reasons}),object({texto:string}));
  if(!texto.trim()||issues(texto,ids).length){
   if(!pendencias)throw Error('Revisão editorial pendente no campo '+field+'. A nova versão ainda contém linguagem burocrática ou referência interna.');
   pendencias.push({campo:field,antes:value,tentativa:texto,motivos:reasons,conferencia:issues(texto,ids),estado:'revisão editorial pendente'});
   continue;
  }
  changes[field]={antes:value,depois:texto,motivos:reasons};fields[field]=texto;
 }
 return changes;
}
function dadosEmAberto(copy){
 return [...new Set(Array.from(String(copy||'').matchAll(/\[([^\]\n]{2,80})\]/g),m=>m[1].trim()).filter(t=>/\b(?:descrição|unidade|data|prazo|forma|item|finalidade|período|local|nome|telefone|endereço|canal|valor|inserir|informar|confirmar)\b/iu.test(t)))];
}
function aberturaAposCorte(anterior,nova){
 if(typeof anterior!=='string'||typeof nova!=='string')return nova;
 const par=anterior.trim().match(/^(\p{L}+)\b[^.!?]*[.!?]\s+(E\s+\1\s+[^.!?]+[.!?]?)$/iu);
 if(!par||nova.trim()!==par[2])return nova;
 return par[2].replace(/^E\s+(\p{L})/iu,(_,letra)=>letra.toLocaleUpperCase('pt-BR'));
}
module.exports={guide,issues,revise,dadosEmAberto,rotulosDoRoteiro,aberturaAposCorte};
