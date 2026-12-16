function mostrarFontesDaPergunta(div,consulta){
 if(!consulta?.fontes?.length&&!consulta?.identidadeDaConta)return;
 const criar=(tag,texto)=>{const e=document.createElement(tag);e.textContent=String(texto??'');return e};
 const det=document.createElement('details');det.append(criar('summary','O que foi consultado antes de perguntar'),criar('p',consulta.alcance));
 if(consulta.identidadeDaConta){const c=consulta.identidadeDaConta;det.append(criar('h4','Identidade da conta'),criar('p',c.nome+' · workspace '+c.workspace),criar('p',c.origem),criar('p',c.limite))}
 for(const f of (consulta.fontes||[])){const sec=document.createElement('section');sec.append(criar('h4',f.titulo||f.id));for(const [rotulo,valor] of [['Tipo',f.tipo],['Tarefa',f.tarefa],['Projeto',f.projeto],['Arquivo',f.arquivo],['Revisão no Dropbox',f.revisao],['Estado da coleta',f.coleta],['Limite',f.limite]])if(valor!==undefined)sec.append(criar('p',rotulo+': '+valor));const trecho=criar('pre',f.trechoConsultado);trecho.style.whiteSpace='pre-wrap';sec.append(trecho);det.append(sec)}
 div.append(det);
}
if(typeof module!=='undefined')module.exports={mostrarFontesDaPergunta};
