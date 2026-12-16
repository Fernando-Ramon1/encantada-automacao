const campos=['titulo','abertura','corpo','final','laminas','telas'];
function alvo(pedido,formato){
 let s=pedido.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(formato==='email')s=s.replace(/\bassunto\b/g,'titulo').replace(/\b(?:preheader|previa da caixa de entrada)\b/g,'abertura');
 const m=s.match(/\b(?:so|somente|apenas) (?:n?[oa] )?(fechamento|final|abertura|titulo|corpo)\b/);
 if(!m)return null;
 const alvos=[m[1]],resto=s.slice(m.index+m[0].length);
 const lista=/\s*(?:,\s*(?:e\s+)?|e\s+)(?:n?[oa] )?(fechamento|final|abertura|titulo|corpo)\b/gy;
 for(let item;(item=lista.exec(resto));){
  if(/^\s+(?:nao|fica|ficam|deve|devem|permanece|permanecem|continua|continuam|sem|inalterad[oa]|igual|intact[oa])\b/u.test(resto.slice(lista.lastIndex)))break;
  alvos.push(item[1]);
 }
 const selecionados=[...new Set(alvos.map(c=>c==='fechamento'?'final':c))];
 return selecionados.length===1?selecionados[0]:selecionados;
}
function preservar(anterior,candidata,campo){
 const editaveis=new Set([campo].flat());
 const substituido=k=>editaveis.has(k)&&candidata[k]!=null;
 const conteudo={};
 for(const k of campos){
  const origem=substituido(k)?candidata:anterior;
  if(origem[k]!=null)conteudo[k]=origem[k];
 }
 const checks=[...(anterior.conferencia||[]).filter(c=>!substituido(c.field)),...(candidata.conferencia||[]).filter(c=>substituido(c.field))];
 const faltas=[...editaveis].filter(k=>!substituido(k)).map(k=>'A proposta de edição não entregou o campo solicitado: '+k+'.');
 return {...conteudo,...(anterior.formato==='email'?{formato:'email',pendencias:anterior.pendencias}:{}),conferencia:checks,fontes:[...new Set(checks.filter(c=>c.status==='sustentada').map(c=>c.id))],...(faltas.length?{falhasDeFormato:faltas}:{})};
}
function conferirRepeticao(peca,pedido,protegidas){
 const {expressoesRepetidas,frasesPedidasEmTodosOsBlocos,descreverRepeticao}=require('./parecer-da-versao.cjs');
 const pedidas=frasesPedidasEmTodosOsBlocos(pedido);
 const preservados={...peca};
 for(const campo of [peca.campoEditado].flat())delete preservados[campo];
 const fixos=expressoesRepetidas(preservados,protegidas,pedidas);
 return expressoesRepetidas(peca,protegidas,pedidas).map(item=>{
  const foraDoPedido=fixos.some(f=>f.vezes===item.vezes&&f.trecho===item.trecho);
  return descreverRepeticao(item)+(foraDoPedido?' A repetição está nos campos preservados. Ampliar a edição exige um novo pedido.':' Conferir o campo editado e conservar o sentido de cada etapa.');
 });
}
module.exports={alvo,preservar,conferirRepeticao};
