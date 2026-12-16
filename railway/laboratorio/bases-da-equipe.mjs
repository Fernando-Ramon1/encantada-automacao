import fs from "node:fs";
import path from "node:path";
const raiz=process.env.PILOT_APRESENTACAO_DIR||"/data/apresentacao-dezembro";
const fontes=new Map([
 ["historico",{nome:"Janeiro histórico",arquivo:new URL("./apresentacao/historico.json",import.meta.url)}],
 ["revisado",{nome:"Janeiro com revisão de autoria e repetição",arquivo:path.join(raiz,"regressao-autoria-decisao-v1/mes.json")}],
 ["nova",{nome:"Janeiro gerado do zero",arquivo:path.join(raiz,"geracoes/8bc19c2e-f62b-4410-8cdb-6d989d52bee4/mes.json")}]
]);
export function baseDaEquipe(chave){
 const f=fontes.get(chave);if(!f)return null;
 try{const m=JSON.parse(fs.readFileSync(f.arquivo,"utf8"));if(!m.fim||m.pautas?.length!==10||(m.cliente&&m.cliente!==99708))return null;return m}catch{return null}
}
export function opcoesDeJaneiro(){
 return [...fontes].flatMap(([chave,f])=>{const m=baseDaEquipe(chave);return m?[{chave,nome:f.nome,calendario:m.pautas.map(({id,titulo,data,formato})=>({id,titulo,data,formato})),pendentes:m.conferencias?.filter(c=>c.estado==="Precisa de direção humana").map(c=>c.id)||[]}]:[]});
}
