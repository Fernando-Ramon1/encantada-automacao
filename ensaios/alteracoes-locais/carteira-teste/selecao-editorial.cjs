const {medidas}=require('./work/multicliente/medidas.cjs');
const {units}=require('./work/multicliente/afirmacoes.cjs');
const {garantiaSemResultadoDocumentado}=require('./work/multicliente/fidelidade.cjs');
const normal=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim();
function cenas(item){
 return String(item.corpo||'').split(/\n\s*\n(?=Cena \d+\b)/).map((bloco,i)=>{
  const m=bloco.match(/^Cena (\d+)\s*\nAção:\s*([\s\S]+?)\nFala:\s*([\s\S]+)$/u);
  if(!m||+m[1]!==i+1)throw Error('Estrutura de cena incompleta');
  return {acao:m[2].trim(),fala:m[3].trim()};
 });
}
function campos(item){
 const r={titulo:item.titulo,abertura:item.abertura||'',final:item.final||''};cenas(item).forEach((c,i)=>{r['acao'+(i+1)]=c.acao;r['fala'+(i+1)]=c.fala});return r;
}
function ritmoDoRoteiro(pedido,item){
 const texto=normal(pedido).toLowerCase();
 const candidatos=[...texto.matchAll(/\b(?:temos até|duração (?:total )?(?:de|máxima de)|(?:roteiro|vídeo|reels) (?:de|com até)|até|no máximo)\s+(\d{1,3})\s*(minutos?\b|min\b|segundos?\b|seg\b|s\b)(?:\s*(?:e\s+)?(\d{1,2})\s*(?:segundos?\b|seg\b|s\b))?/gu)];
 if(candidatos.length!==1)return;
 const m=candidatos[0],frase=texto.slice(0,m.index).split(/[.!?\n]/u).at(-1);
 if(/\b(?:cena|abertura|encerramento|vinheta|trecho|corte)\b/u.test(frase)&&!/(?:roteiro|vídeo|reels|tempo total|duração total)\b/u.test(frase+m[0]))return;
 if(/^\s*(?:(?:por|em cada|para cada) cena|(?:na|de) abertura|por fala)\b/u.test(texto.slice(m.index+m[0].length)))return;
 const segundos=m[2].startsWith('min')?Number(m[1])*60+Number(m[3]||0):Number(m[1]);
 if(!segundos)return;
 let sequencia;try{sequencia=cenas(item)}catch{return}
 const palavras=sequencia.reduce((n,c)=>n+(c.fala.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)||[]).length,0);
 if(require('./work/multicliente/roteiro-cenas.cjs').entrevistaAberta(pedido)&&sequencia.every(c=>c.fala.endsWith('?')))return {segundos,palavras,respostasEmAberto:true};
 return {segundos,palavras,palavrasPorMinuto:Math.ceil(60*palavras/segundos)};
}
function pendenciasTecnicas(item,refs,pedido=item.request||''){
 const {fonteDaPassagem}=require('./work/multicliente/provas-ficha.cjs');
 const entrevista=require('./work/multicliente/roteiro-cenas.cjs'),sequencia=cenas(item);
 const falhas=entrevista.problemasDaEntrevista(pedido,sequencia).map(p=>({...p,entrevista:true}));
 for(const a of entrevista.conferirDirecaoDaEntrevista(pedido,sequencia.map(c=>({acao:c.acao,pergunta:c.fala})),refs)){
  falhas.push({entrevista:true,campo:(a.campo==='acao'?'acao':'fala')+a.cena,problema:a.motivo,texto:a.trecho,pergunta:a.motivo+' · '+a.trecho});
 }
 for(const [campo,texto] of Object.entries(campos(item))){
  if(!/^(fala|acao)\d+$/.test(campo)||!texto)continue;
  for(const frase of units(texto)){
   if(!garantiaSemResultadoDocumentado('',frase))continue;
   const sustentada=(item.conferenciaPorCampo||item.conferencia||[]).some(c=>{
    const fonte=fonteDaPassagem(refs,c);
    const rotulo=campo.startsWith('fala')?/^Fala:\s*/iu:/^Ação:\s*/iu;
    return (c.field===campo||c.field==='corpo')&&normal(String(c.claim||'').replace(rotulo,''))===normal(frase)&&
     c.status==='sustentada'&&fonte&&!garantiaSemResultadoDocumentado(c.quote,frase);
   });
   if(!sustentada)falhas.push({campo,texto,pergunta:'Qual passagem comprova o resultado garantido nesta cena? '+frase});
  }
  for(const frase of units(texto))for(const dado of medidas(frase)){
   const cor=/reprodução de cor|fidelidade|cores (?:verdadeiras|fiéis)|cores é fiel/iu.test(frase);
  const comprovado=(item.conferenciaPorCampo||item.conferencia||[]).some(c=>{
   const fonte=fonteDaPassagem(refs,c);
   const rotulo=/^(Fala|Ação):\s*/iu.exec(c.claim||'');
   const compativel=!rotulo||campo.startsWith(rotulo[1].toLocaleLowerCase('pt-BR')==='fala'?'fala':'acao');
   const passagem=normal(rotulo?c.claim.slice(rotulo[0].length):c.claim);
   const pertence=(c.field===campo||c.field==='corpo'&&compativel)&&passagem===normal(frase)&&medidas(c.claim).some(m=>m.chave===dado.chave);
   return pertence&&c.status==='sustentada'&&fonte
    &&medidas(c.quote).some(m=>m.chave===dado.chave)
    &&(!cor||/\bIRC\b|\bCRI\b|índice de reprodução de cor/iu.test(c.quote));
  });
  if(!comprovado)falhas.push({campo,texto,pergunta:'Qual trecho da fonte técnica sustenta '+dado.texto+(cor?' e a afirmação sobre reprodução de cores':' nesta cena')+'?'});
  }
 }
 return falhas.sort((a,b)=>Number(b.campo.startsWith('fala'))-Number(a.campo.startsWith('fala')));
}
function avaliar(base,candidata,alvo){
 let a,b;
 try{a=campos(base);b=campos(candidata)}catch{return 'Estrutura de cena incompleta. Preservar a versão anterior.'}
 if(Object.keys(a).length!==Object.keys(b).length)return 'Mudou a quantidade de cenas.';
 const alterados=Object.keys(a).filter(k=>normal(a[k])!==normal(b[k]));
 if(!alterados.length)return 'Nenhuma mudança editorial.';
 const alvos=Array.isArray(alvo)?alvo:[alvo];
 if(alterados.some(k=>!alvos.includes(k)))return 'A alteração ultrapassou o trecho devolvido.';
 const semMudanca=alvos.filter(k=>!alterados.includes(k));
 if(semMudanca.length)return 'Uma passagem devolvida permaneceu igual. Confira: '+semMudanca.join(', ')+'.';
 for(const campo of alterados){
  const falha=avaliarCampo(a,b,candidata,campo);
  if(falha)return falha;
 }
 return null;
}
function avaliarCampo(a,b,candidata,alvo){
 const checks=(candidata.conferencia||[]).filter(c=>c.field===alvo);
 if(!checks.length)return 'Faltou conferir o campo alterado · '+b[alvo];
 const motivos=[];
 if(/^fala\d+$/u.test(alvo)){
  const {units}=require('./work/multicliente/afirmacoes.cjs');
  const literal=s=>normal(s).toLocaleLowerCase('pt-BR').replace(/^(?:a|o|as|os)\s+/u,'').replace(/[.!?…]+$/u,'');
  const anteriores=new Set(units(a[alvo]).map(literal));
  const novas=units(b[alvo]).map(literal).filter(s=>!anteriores.has(s)&&s.split(/\s+/u).length>=7);
  for(const [campo,texto] of Object.entries(b)){
   if(campo===alvo||!/^fala\d+$/u.test(campo))continue;
   const repetida=units(texto).find(frase=>novas.includes(literal(frase)));
   if(repetida)motivos.push('A nova fala repete a cena '+campo.slice(4)+' · '+repetida);
  }
 }
 const pendentes=checks.filter(c=>!['sustentada','editorial'].includes(c.status));
 if(pendentes.length)motivos.push('Conferir com a fonte antes de usar · '+pendentes.map(c=>c.claim+(c.motivo?' ('+c.motivo+')':'')).join(' | '));
 if(motivos.length)return motivos.join('\n');
 for(const c of checks){
  const verificavel=medidas(c.claim).length||/\b(?:a maioria|todos os|garante|comprova|torna|causa|provoca|certifica)\b/iu.test(c.claim||'');
  if(verificavel&&!(c.status==='sustentada'&&c.id&&c.quote))return 'Localizar o trecho documental que sustenta esta afirmação · '+c.claim;
 }
 return null;
}
module.exports={cenas,campos,avaliar,pendenciasTecnicas,ritmoDoRoteiro,medidas};
