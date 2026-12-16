const limpar=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const palavras=s=>(limpar(s).match(/[a-z]{4,}/g)||[]);
const genericas=new Set("como quando antes depois essa esse isso para pela pelo pelas pelos cada voce voces equipe equipes reuniao reunioes trabalho conversa conversas lider lideres alguem fala falou disse disse que qual quais qual quem primeira primeiro depois entao tambem sobre foram onde houve ficou fica outra outro eram ainda elas eles mais mesmo mesma nenhuma nenhum tres vezes novo nova precisa gentes entre coisa apenas quem sera porque antes estava estavam durante tendo minha dele dela pode podem estao uma umas duas assim quase entao aqui onde acontece acontecer pergunta perguntar falou anotei manter manteve diga feita feito tenho sempre".split(" "));
function termosDaCena(achados){
 const termos=new Set();
 for(const a of achados.filter(a=>a.tipo==="cena repetida")){
   const base=new Set(palavras(a.referencia));
   for(const w of palavras(a.trecho)) if(base.has(w)&&!genericas.has(w)) termos.add(w);
 }
 return [...termos].sort((a,b)=>b.length-a.length).slice(0,8);
}
function textoPublico(f){return [f.titulo,f.gancho,f.arte,f.fala,f.legenda,f.story1,f.story2].filter(Boolean).join(" ")}
function planejarTroca({ai,obj,str,ficha,mes,achados,d,anterior}){
 const ideias=ai("Você planeja alternativas antes de redigir. Proponha dois recortes de trabalho incompatíveis entre si em local, incidente e decisão. O editor vai substituir uma pauta que repetiu uma cena. As frases conflitantes e assuntos existentes abaixo servem APENAS para exclusão. Descarte o episódio inteiro, seus objetos centrais e a ação antes de escolher outro. Para o novo episódio use um artefato de trabalho concreto, uma ação observável e uma decisão que a pessoa pode executar, respeitando o público, o formato e o briefing. Situações ilustrativas dispensam testemunho real. Sem redação final. "+JSON.stringify({briefing:d.brief,formato:ficha.formato,fonte:ficha.evidencia,excluir:achados.filter(a=>a.tipo==="cena repetida").map(a=>[a.trecho,a.referencia]),evitar:termosDaCena(achados),outros:mes.filter(x=>x.id!==ficha.id).map(x=>x.titulo),alternativaJaTentada:anterior?.titulo}),obj({opcoes:{type:"array",minItems:2,maxItems:2,items:obj({contexto:str,incidente:str,decisao:str})}}),"Alternativas para substituir a cena "+ficha.id);
 const evitar=termosDaCena(achados);
 const avaliada=ideias.opcoes.map(op=>({op,peso:evitar.filter(w=>palavras(Object.values(op).join(" ")).includes(w)).length})).sort((a,b)=>a.peso-b.peso);
 return {escolhida:avaliada[0].op,opcoes:ideias.opcoes,evitar};
}
function checarTroca({ai,obj,str,achados,candidata,plano}){
 const referencias=achados.filter(x=>x.tipo==="cena repetida");
 if(!referencias.length)return [];
 const problemas=[];
 const titulo=palavras(candidata.titulo),gancho=palavras(candidata.gancho);
 const foco=plano.evitar.filter(w=>titulo.includes(w)||gancho.includes(w));
 if(foco.length)problemas.push({tipo:"foco mantido",trecho:candidata.titulo,motivo:"A nova abertura ainda se apoia em detalhes da cena que o editor pediu para substituir: "+foco.join(", ")+". Escolha outro incidente."});
 const veredito=ai("Compare somente dois lados: as cenas conflitantes originais e a NOVA ficha proposta. Identifique separadamente o incidente concreto e a decisão do leitor de cada lado. Ao final diga se houve troca TANTO de incidente QUANTO de decisão. Mudanças de pessoa, tom e sinônimos não contam. Um tema geral comum pode permanecer. Confira conteúdo dos Stories ou roteiro, não apenas o título. "+JSON.stringify({originais:referencias.map(a=>[a.trecho,a.referencia]),nova:textoPublico(candidata)}),objDoComparador(),"Comparação das duas cenas "+candidata.id);
 function objDoComparador(){return obj({incidenteAnterior:str,acaoAnterior:str,incidenteNovo:str,acaoNova:str,outroIncidente:{type:"boolean"},outraDecisao:{type:"boolean"}})}
 if(!veredito.outroIncidente||!veredito.outraDecisao)problemas.push({tipo:"cena equivalente",trecho:candidata.titulo,motivo:JSON.stringify(veredito)});
 return problemas;
}
module.exports={termosDaCena,planejarTroca,checarTroca};
