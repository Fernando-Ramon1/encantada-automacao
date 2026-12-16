import fs from 'node:fs';
import {createHash} from 'node:crypto';
export const belmonte=JSON.parse(fs.readFileSync(new URL('./belmonte.json',import.meta.url)));
const aluparts=JSON.parse(fs.readFileSync(new URL('./aluparts.json',import.meta.url)));
const flow={id:'c15',cliente:'Flow Iluminação',projeto:'10785244',briefing:fs.readFileSync(new URL('./briefing.txt',import.meta.url),'utf8'),fotos:[
 {arquivo:'0JV_8880.jpg',sha:'e426ca128dc7b14a9f940088213b49b9f9ba9e6234b3d17e1a65f57c1361cc44'},
 {arquivo:'0JV_8841.jpg',sha:'1b0f3a51c5fc99f07d522b3d923eb20e9ccc00d10d0ab732c1e8def74bd1d21b'},
 {arquivo:'0JV_8870.jpg',sha:'21710a4c54b86a06f6466dd9eb5645032b9c3233f5dbfe99c2332705b22636b2'}
]};
export const projetos=new Map([flow,belmonte,aluparts].map(p=>[p.id,p]));
export function projetoParaMontagem(id,autor){
 const p=projetos.get(id);
 if(p?.ensaio&&!['Operador · perfil de ensaio','Fernando · ensaio da equipe'].includes(autor))return null;
 return p;
}
export function opcoesDeMontagem(clientes,autor){
 const nomes={c15:'Reel Jetour Palmas',c17:'Visita à obra Outline'};
 return clientes.map(({id,nome})=>{
  const p=projetoParaMontagem(id,autor);
  return {id,nome,material:p?{projeto:p.projeto,titulo:p.titulo||nomes[id]||p.cliente,fotos:p.fotos.length}:null};
 });
}
export function conferirFoto(foto,bytes){
 if(createHash('sha256').update(bytes).digest('hex')!==foto.sha)throw Error('A foto '+foto.arquivo+' diverge do arquivo conferido para este projeto. Revise a fonte antes de montar.');
}
