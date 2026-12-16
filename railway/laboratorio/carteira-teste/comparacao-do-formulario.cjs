const normal=s=>s.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/gu,' ').trim();

function comparaPerguntasSemPrometer(frase,perguntas,destinatarios=[]){
 const inicial=perguntas?.considerados,final=perguntas?.destinatarios;
 if(!inicial?.formulario||inicial.formulario!==final?.formulario||!inicial.tarefa||inicial.tarefa!==final.tarefa||inicial.campo==null||final.campo==null||inicial.campo===final.campo)return false;
 const partes=[inicial.texto,final.texto];
 if(!partes.every(t=>typeof t==='string'&&/^Quem\s+[^.!?:;,\n]+\?$/iu.test(t)))return false;
 if(partes.some(t=>/\b(?:garant\p{L}*|assegur\p{L}*|sempre|automaticamente|para que|de modo que|faz com que)\b/iu.test(t)))return false;
 let instrucao=normal(frase).replace(/\.$/u,'');
 const publico=normal(destinatarios.join(' e '));
 if(publico&&instrucao.startsWith(publico+', '))instrucao=instrucao.slice(publico.length+2);
 const verbo=/^(?:comparem?|confrontem?|cruzem?|cotejem?|contrastem?) /u.exec(instrucao);
 return Boolean(verbo&&instrucao.slice(verbo[0].length)===partes.map(t=>normal(t.slice(0,-1))).join(' com '));
}
module.exports={comparaPerguntasSemPrometer};
