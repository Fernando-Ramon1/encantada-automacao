import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export function mesmaLegenda(lida,prevista){
 const normalizar=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[“”]/gu,'"').replace(/[‘’]/gu,"'");
 return typeof lida==='string'&&typeof prevista==='string'&&!!prevista.trim()&&normalizar(lida)===normalizar(prevista);
}
export async function lerLegendas(file,duracoes,linhas,tmp){
 let inicio=0;
 const leitura=[];
 for(const [i,duracao] of duracoes.entries()){
  const segundo=inicio+duracao/2;
  inicio+=duracao;
  const quadro=path.join(tmp,'legenda-'+i+'.png');
  let texto='';
  // Montagens anteriores da Flow usavam uma área de legenda mais alta.
  for(const topo of [918,780]){
  await exec('ffmpeg',['-y','-loglevel','error','-ss',String(segundo),'-i',file,'-frames:v','1','-vf','crop=iw:ih-'+topo+':0:'+topo+',format=gray,lut=y=if(gte(val\\,200)\\,0\\,255)','-threads','1',quadro],{timeout:20000});
  const {stdout}=await exec('tesseract',[quadro,'stdout','-l','por','--psm','6'],{timeout:20000});
  texto=stdout.trim().replace(/\s+/g,' ');
   if(mesmaLegenda(texto,linhas[i]))break;
  }
  leitura.push({segundo,texto,confere:mesmaLegenda(texto,linhas[i])});
 }
 return leitura;
}
