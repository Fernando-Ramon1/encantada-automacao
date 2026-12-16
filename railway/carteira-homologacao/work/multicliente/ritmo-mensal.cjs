const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function monthlyPatterns(pieces){
 const groups=[
  {name:'Pedir ao leitor a próxima pauta ou uma dúvida',matches:(action,copy)=>/qual (?:informacao|assunto|tema|desses assuntos|deles|dessas frentes).{0,90}(?:gostaria|merece|aprofund|conhecer melhor)|(?:pergunta|duvida).{0,45}gostaria de ver abordad|(?:votar|votar no repertorio|escolher uma prioridade).{0,55}(?:gostaria de ler|frentes de conteudo)|(?:comentar|enviar|deixar|deixe) (?:uma |sua )?(?:pergunta|duvida)/.test(action+' '+copy)},
  {name:'Observar ou apontar o destaque visual de um projeto',matches:action=>/(?:detalhe de luz|do plano geral ao recorte|do conjunto ao detalhe|em dois enquadramentos|observar nas imagens|iluminacao mais chama atencao|onde a luz chama atencao)/.test(action)}
 ];
 return groups.flatMap(g=>{
  const found=pieces.filter(p=>g.matches(normalize(p.acao),normalize(p.copy).replace(/\s+/g,' ')));
  return found.length>=3?[{nome:g.name,pautas:found.map(p=>({numero:p.numero,acao:p.acao})),orientacao:'Confira se as pautas têm finalidades distintas ou se a recorrência faz parte de uma série combinada.'}]:[];
 });
}
function confirmedGroups(plan,suggestions,mandates=[]){
 const groups=[];
 for(const g of suggestions||[]){
  const evidence=new Map();
  for(const e of g.pautas){
   const p=plan.pecas.find(p=>p.numero===e.numero);
   if(p&&e.trecho.trim().length>=8&&[p.acao,p.copy,p.roteiro].some(t=>t?.includes(e.trecho)))evidence.set(e.numero,{numero:e.numero,acao:e.trecho});
  }
  if(evidence.size>=3)groups.push({nome:g.finalidade,pautas:[...evidence.values()],orientacao:g.avaliacao,recorrenciaPedida:!!(g.combinadoLiteral?.trim().length>=12&&mandates.some(t=>t?.includes(g.combinadoLiteral)))});
 }
 return groups;
}
module.exports={monthlyPatterns,confirmedGroups};
