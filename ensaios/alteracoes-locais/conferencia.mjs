import {mesmaLegenda} from './legendas.mjs';
const normal=s=>s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const quantidades={uma:1,duas:2,dois:2,'tres':3,quatro:4,cinco:5,seis:6};
export function leituraDoArquivo(video){
 if(!Array.isArray(video?.leitura)||!video.leitura.length)return null;
 const linhas=typeof video.copy==='string'?video.copy.trim().split(/\n+/):[];
 if(linhas.length!==video.leitura.length||!video.leitura.every((l,i)=>l?.confere===true&&mesmaLegenda(l.texto,linhas[i])))return null;
 return video.leitura.map(l=>l.texto).join('\n');
}
export function requisitosDoPedido(pedido){
 return pedido.split(/(?<=[.!?])\s+|,\s*(?=passe\b)|\s+e\s+(?=(?:termine|finalize|encerre)\b)/iu).map(x=>x.trim()).filter(Boolean);
}
export function conferirPedido(pedido,video,projeto){
 const linhas=video.copy.split(/\n+/).map(s=>s.trim()).filter(Boolean);
 const ultima=linhas.at(-1)||'';
 const itens=requisitosDoPedido(pedido);
 return itens.map(requisito=>{
  const r=normal(requisito);
  const fotos=r.match(/^(?:use|usar|utilize|utilizar|inclua|incluir) (?:as )?(uma|duas|tres|quatro|cinco|seis|[1-6]) (?:fotos|imagens) (?:da obra|do projeto)[.!]?$/u);
  if(fotos&&projeto?.fotos?.length){
   const total=quantidades[fotos[1]]||Number(fotos[1]);
   const previstas=projeto.fotos.map(f=>f.sha),montadas=video.hashesDasFotos||[],cenas=video.cenas?.flat()||[];
   if(previstas.length===total&&new Set(previstas).size===total&&previstas.every(h=>/^[a-f0-9]{64}$/u.test(h))&&
      montadas.length===total&&new Set(cenas).size===total&&previstas.every(h=>montadas.includes(h)&&cenas.includes(h))){
    return {requisito,trecho:'',situacao:'fontes da montagem conferidas',motivo:'As '+total+' imagens identificadas no projeto constam nas cenas deste MP4.'};
   }
  }
  const numero=r.match(/\b(uma|duas|dois|tres|quatro|cinco|seis|[1-6])\s+(frases|textos|telas)\b/);
  if(numero){
   const alvo=quantidades[numero[1]]||Number(numero[1]);
   const unidades=numero[2]==='frases'?linhas.flatMap(l=>l.split(/(?<=[.!?])\s+/)):linhas;
   return {requisito,trecho:video.copy,situacao:unidades.length===alvo?'contagem confere':'pendente',motivo:unidades.length+' '+numero[2]+' na copy. Demais aspectos pedem leitura.'};
  }
  const citado=r.match(/\b(?:termine|encerre|finalize)\s+(?:mencionando|citando)\s+(?:(?:o|a|os|as)\s+)?([\p{L}\d-]+)/u);
  if(citado){
   const palavras=normal(ultima).split(/[^a-z0-9-]+/);
   let presente=palavras.includes(citado[1]);
   if(video.leitura){
    const equivalentes={luz:['luzes','iluminacao'],iluminacao:['luz','luzes']};
    presente ||= palavras.some(p=>equivalentes[citado[1]]?.includes(p));
    const lugar=r.slice(citado.index+citado[0].length).match(/^\s+(?:no|na|nos|nas)\s+([a-z\d-]+)/);
    if(lugar)presente &&= palavras.includes(lugar[1]);
   }
   return {requisito,trecho:ultima,situacao:presente?'termo localizado':'pendente',motivo:presente?'Referência localizada no fechamento.':'Referência solicitada incompleta no fechamento.'};
  }
  const ref=(video.requisitos||[]).find(x=>normal(x.requisito)===r && x.trecho?.trim()&&video.copy.includes(x.trecho));
  return {requisito,trecho:ref?.trecho||'',situacao:'conferência humana',motivo:'Julgar a intenção no vídeo e no briefing.'};
 });
}

const palavras=s=>' '+normal(s).replace(/[^a-z0-9]+/gu,' ').trim()+' ';
export function ausenciaContradita(parecer,copy){
 const alegacao=parecer.expressaoAusente?.trim()||parecer.parecer.match(/\bnão (?:há (?:menção|referência)(?: explícita)? (?:de|a)|menciona)\s+([^,.!?;\n]+)/iu)?.[1];
 if(!alegacao||parecer.decisao!=='refazer')return '';
 return palavras(copy).includes(palavras(alegacao))?alegacao:'';
}
export function concordarSiglasDaObra(texto,pedido,projeto){
 for(const nome of projeto?.identificacaoDocumentada||[]){
  if(!/^[A-Z]{2,}$/u.test(nome))continue;
  const artigos=new Set([...pedido.matchAll(new RegExp('\\b(d[ao])\\s+'+nome+'\\b','giu'))].map(m=>m[1].toLowerCase()));
  if(artigos.size!==1)continue;
  const [forma]=artigos;
  texto=texto.replace(new RegExp('\\b(d[ao])(?=\\s+'+nome+'\\b)','giu'),m=>m===m.toUpperCase()?forma.toUpperCase():m[0]==='D'?'D'+forma[1]:forma);
 }
 return texto;
}
export function identificacaoPedida(pedido,projeto){
 if(!projeto?.identificacaoDocumentada||!/(?:apresentar|apresente|identificar|identifique)\b/iu.test(pedido))return [];
 const frases=pedido.split(/[.!?;\n]/u).map(palavras);
 if(frases.some(f=>/\b(?:sem (?:identificar|citar|mencionar)|nao (?:identifique|cite|mencione)) (?:a obra|o (?:local|projeto)|o nome da obra)\b/u.test(f)))return [];
 return projeto.identificacaoDocumentada.filter(nome=>{
  const termo=palavras(nome);
  return frases.some(f=>f.includes(termo)&&/\b(?:apresentar|apresente|identificar|identifique)\b/u.test(f))&&
   !frases.some(f=>f.includes(termo)&&/\b(?:omita|exceto|sem (?:citar|mencionar)|nao (?:cite|mencione|inclua|identifique))\b/u.test(f));
 });
}
export function conferirIdentificacao(pedido,projeto,texto){
 const faltam=identificacaoPedida(pedido,projeto).filter(nome=>!palavras(texto).includes(palavras(nome)));
 return faltam.length?[{tipo:'identificação da obra',tela:1,requisito:pedido,termos:faltam,situacao:'pendente',motivo:'A legenda precisa identificar a obra apresentada. Falta na leitura do MP4: '+faltam.join(', ')+'.'}]:[];
}

export function alegacaoDeContagemRefutada(motivo,pedido,copy){
 const admissao=/^a copy segue o pedido vigente, mantendo [^.!?]+\. no entanto, /u;
 const razao=normal(motivo).replace(admissao,'').replace(/[.!?]+$/u,'').trim();
 const quantidade=razao.match(/(?:reduzir|encurtar|limitar|dividir|resumir|reduzida|ter) (?:a |o )?(?:copy |texto )?(?:para |em |a )?(duas|dois|tres|quatro|cinco|seis|[2-6]) frases$/u);
 if(!quantidade||/[,;]|\be (?:ainda|tambem|nao|falta|precisa)\b/u.test(razao))return false;
 const alvo=quantidades[quantidade[1]]||Number(quantidade[1]);
 const prova=conferirPedido(pedido,{copy}).find(x=>x.situacao==='contagem confere'&&x.motivo.startsWith(alvo+' frases'));
 return Boolean(prova);
}
