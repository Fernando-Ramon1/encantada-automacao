import fs from "node:fs";
import path from "node:path";
import orientacoes from "./carteira-teste/orientacoes-redacao.cjs";
import {createHash} from "node:crypto";

const exemplos=new Set(["c5051545-04be-4c41-933b-221fb6ab5a2d","3a065a8b-e5ca-46ed-b03b-321336a01cb4"]);
function ler(p){try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){if(e.code==="ENOENT")return null;throw e}}
const link=(tipo,id)=>"/"+tipo+"?demanda="+encodeURIComponent(id)+(tipo==="trabalho"?"#entrega":"");
function versoesDoParecer(dir,id){
 const porMotivo=new Map(),arquivo=path.join(dir,"etapas.jsonl");
 if(!fs.existsSync(arquivo))return porMotivo;
 for(const linha of fs.readFileSync(arquivo,"utf8").split("\n")){
  if(!linha)continue;
  let e;try{e=JSON.parse(linha)}catch{continue}
  if(e.responsavel!=="Gerência de Marketing")continue;
  const m=/^Versão ([\da-f-]{36}) · Revisão necessária · ([\s\S]+)$/u.exec(e.acao);
  if(!m)continue;
  const registros=porMotivo.get(m[2])||[];
  registros.push({versao:m[1],em:e.em,url:"/trabalho?demanda="+id+"#parecer-"+m[1]});
  porMotivo.set(m[2],registros);
 }
 return porMotivo;
}

export function propostasRedacao(base,ator,apenasExemplos=false,incluirEquipe=false){
 const pasta=path.join(base,"pedidos-area-de-trabalho");
 if(!fs.existsSync(pasta))return [];
 const itens=[];
 for(const id of apenasExemplos?exemplos:fs.readdirSync(pasta)){
  if(!/^[a-f0-9-]{36}$/.test(id))continue;
  const dir=path.join(pasta,id),p=ler(path.join(dir,"pedido.json"));
  if(!p)continue;
  const compartilhado=p.ator==="Operador · perfil de ensaio"&&(exemplos.has(id)||ator==="Fernando");
  const supervisionado=incluirEquipe&&ator==="Fernando"&&["Aline","Bia"].includes(p.ator);
  if(p.ator!==ator&&!compartilhado&&!supervisionado)continue;
  const nomes=["parecer-gerencial-inicial.json","parecer-gerencial-rodada-1.json","parecer-gerencial-rodada-2.json","parecer-gerencial.json"];const pareceres=[...new Map(nomes.flatMap(n=>ler(path.join(dir,n))||[]).map(r=>[r.motivo,r])).values()];
  const ajustes=pareceres.filter(x=>x.ajuste&&x.motivo);
  if(!ajustes.length)continue;
  const versoes=versoesDoParecer(dir,id);
  for(const r of ajustes){
   const origem=versoes.get(r.motivo)||[];
   itens.push({chave:id+"/"+createHash("sha256").update(r.motivo).digest("hex"),clienteId:p.cliente,solicitante:p.ator,tipo:p.tipo,estado:"Proposta",titulo:"Ajuste pedido pela Gerência de Marketing",texto:r.motivo,cliente:p.nome,escopo:"Somente este pedido",autor:"Gerência de Marketing · IA",pedido:p.pedido,url:link("trabalho",id),versoesDeOrigem:origem,usos:[],em:origem.at(-1)?.em||p.em});
  }
 }
 return itens;
}

export function painelRedacao(base,ator,registros,demandas){
 const visiveis=new Map(demandas.filter(d=>ator==="Fernando"||d.solicitante===ator).map(d=>[d.id,d]));
 const itens=registros.filter(r=>visiveis.has(r.demanda)).map(r=>{
  const decisao=r.eventos.filter(e=>e.novo).at(-1),simulado=decisao?.autor==="Supervisão simulada · ensaio";
  const estado=r.estado==="confirmado"?(simulado?"Confirmação simulada":decisao?.autor&&["confirmar","restaurar"].includes(decisao.acao)?"Confirmado":"Confirmação sem autoria verificável"):r.estado==="hipótese"?"Proposta":r.estado;
  return {id:r.id,estado,titulo:r.metodo||"Parecer de origem",texto:r.parecer,autor:r.autor,decisao:decisao&&[decisao.autor,decisao.acao,decisao.motivo].filter(Boolean).join(" · "),cliente:r.cliente,escopo:r.alcance==="cliente"?"Cliente":"Somente este pedido",pedido:r.fonte.pedido,url:link("equipe",r.demanda),em:r.em,usos:[]};
 });
 const porId=new Map(itens.map(i=>[i.id,i])),log=path.join(base,"chamadas-equipe.jsonl");
 if(itens.length&&fs.existsSync(log))for(const linha of fs.readFileSync(log,"utf8").split("\n")){
  if(!linha)continue;let c;try{c=JSON.parse(linha)}catch{continue}
  if(c.estado!=="ok"||c.area!=="Marketing"||c.papel!=="Redação"||!visiveis.has(c.demanda))continue;
  for(const m of c.memorias||[]){const item=porId.get(m.id);if(item)item.usos.push({em:c.inicio,versao:m.versao,pedido:visiveis.get(c.demanda).pedido,url:link("equipe",c.demanda)})}
 }
 return [...itens,...cartoesDecisao(base,ator)].sort((a,b)=>String(b.em).localeCompare(String(a.em)));
}

function cartoesDecisao(base,ator){
 const db=orientacoes.abrir(base);try{
 const itens=[];
 for(const p of propostasRedacao(base,ator,false,true)){
  const ambientes=ator===orientacoes.ENSAIO?["ensaio"]:["equipe","ensaio"];
  for(const a of ambientes){
   const h=orientacoes.historico(db,p.chave,a),v=h.at(-1);
   if(a==="ensaio"&&!v&&ator!==orientacoes.ENSAIO)continue;
   if(a==="ensaio"&&ator!==orientacoes.ENSAIO&&!exemplos.has(p.chave.split("/")[0]))continue;
   const usos=db.prepare("SELECT * FROM usos WHERE chave=? AND ambiente=? ORDER BY em DESC").all(p.chave,a).flatMap(u=>{
    const meta=ler(path.join(base,"pedidos-area-de-trabalho",u.pedido,"pedido.json"));
    if(!meta||!(meta.ator===ator||ator==="Fernando"&&["Aline","Bia"].includes(meta.ator)||meta.ator===orientacoes.ENSAIO&&(ator==="Fernando"||aplicacaoCompartilhada(meta.id))))return [];
    const dir=path.join(base,"pedidos-area-de-trabalho",meta.id),resultado=ler(path.join(dir,"resultado.json"));
    const entrega=resultado?.versao&&/^[\w-]+$/.test(resultado.versao)&&ler(path.join(dir,"conferencia-orientacoes-"+resultado.versao+".json"));
    const textoDivergente=entrega?.hashTexto!==undefined&&(typeof resultado?.texto!=="string"||createHash("sha256").update(resultado.texto,"utf8").digest("hex")!==entrega.hashTexto);
    const leitura=!textoDivergente&&entrega?.versao===resultado?.versao&&entrega?.usos?.find(x=>x.chave===u.chave&&x.ambiente===a&&x.v===u.v);
    const trechos=leitura?.trechos||(leitura?.trecho?[leitura.trecho]:[]);
    const demonstrada=trechos.length>0&&trechos.every(t=>t&&!/^(?:Cena|Tela|Lâmina|Pauta|Semana)\s+\d+[:.]?$/iu.test(t.trim())&&resultado.texto?.includes(t));
    return [{pedido:meta.pedido,solicitante:meta.ator,em:u.em,versao:u.v,url:link("trabalho",meta.id),...(leitura?{versaoEntrega:entrega.versao}:{}),...(textoDivergente?{motivoDaPendencia:"O texto desta entrega mudou desde a conferência da orientação."}:{}),...(demonstrada?{trechos,motivo:leitura.motivo}:leitura?.motivoDaPendencia?{motivoDaPendencia:leitura.motivoDaPendencia}:{})}]
   });
   itens.push({...p,editavel:a===orientacoes.ambiente(ator)&&(p.solicitante===ator||p.solicitante===orientacoes.ENSAIO),versao:v?.v||0,orientacao:v?.texto||"",estado:v?.estado==="confirmado"?(a==="ensaio"?"Confirmação simulada":"Confirmado"):"Proposta",escopo:v?.estado==="confirmado"?"Próximos pedidos deste cliente · "+p.tipo:p.escopo,historico:h,decisao:v&&v.autor+" · v"+v.v,usos});
  }
 }return itens
 }finally{db.close()}
}
function aplicacaoCompartilhada(id){return exemplos.has(id)||id==="c93cad21-2ab0-4567-9e0c-1f0b2a790e2d"}
export function exemploComUso(base,id){
 if(!aplicacaoCompartilhada(id))return false;
 const db=orientacoes.abrir(base);try{return db.prepare("SELECT chave FROM usos WHERE ambiente='ensaio' AND pedido=?").all(id).some(u=>exemplos.has(u.chave.split("/")[0]))}finally{db.close()}
}
export async function decidirRedacao(req,res,base,ator){
 const send=(s,x)=>{res.writeHead(s,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(x))};
 try{
 if(req.method!=="POST"||!req.headers.origin||new URL(req.headers.origin).host!==req.headers.host||!req.headers["content-type"]?.startsWith("application/json"))return send(403,{});
 let corpo="";for await(const b of req){corpo+=b;if(corpo.length>24000)return send(413,{})}
 const x=JSON.parse(corpo),item=propostasRedacao(base,ator).find(p=>p.chave===x.chave);if(!item)return send(404,{});
 const db=orientacoes.abrir(base);try{const versao=orientacoes.salvar(db,item,x,ator);send(200,{versao})}finally{db.close()}
 }catch(e){send(409,{erro:e.message})}
}
