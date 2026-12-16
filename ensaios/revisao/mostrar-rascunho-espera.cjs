function rotuloDoRascunho(campo){
 const nomes={titulo:'Título',abertura:'Abertura',corpo:'Legenda',final:'Encerramento',telas:'Stories',laminas:'Carrossel'};
 const tela=/^story(\d+)$/.exec(campo),lamina=/^lamina(\d+)$/.exec(campo);
 return nomes[campo]||(tela?'Story — tela '+(Number(tela[1])+1):lamina?'Carrossel — lâmina '+(Number(lamina[1])+1):'Trecho do rascunho');
}
function mostrarRascunhoEmEspera(div,r){
 if(!r?.campos||!Object.keys(r.campos).length)return;
 const criar=(tag,texto)=>{const e=document.createElement(tag);e.textContent=String(texto??'');return e};
 const sec=document.createElement('section');sec.setAttribute('aria-label','Rascunho aguardando informação');
 sec.append(criar('h3','Rascunho preservado'),criar('p','Este texto está incompleto e não foi aprovado. Responda à pergunta para a IA continuar a revisão.'));
 for(const [campo,texto] of Object.entries(r.campos)){const t=criar('p',texto);t.style.whiteSpace='pre-wrap';sec.append(criar('h4',rotuloDoRascunho(campo)),t)}
 const detalhes=document.createElement('details');detalhes.append(criar('summary','Parecer e identificação desta versão'));
 if(r.parecer?.resumo){const p=criar('p',r.parecer.resumo);p.style.whiteSpace='pre-wrap';detalhes.append(p)}
 detalhes.append(criar('p','Versão do rascunho: '+r.versao));sec.append(detalhes);div.append(sec);
}
if(typeof module!=='undefined')module.exports={rotuloDoRascunho,mostrarRascunhoEmEspera};
