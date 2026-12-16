import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
import {dados} from './dados.mjs';
import {lerLegendas} from './legendas.mjs';
import {distribuirFotos} from './tempos-montagem.mjs';
export const filmDir=path.join(dados,'montagens');
import {projetos,conferirFoto} from './projetos.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function montar(d,v){
 const projeto=projetos.get(d.cliente);if(!projeto||projeto.projeto!==d.projeto)throw Error('Fontes não conferidas para este projeto');
 const fontes=projeto.fotos.map(f=>f.arquivo);
 const tmp=await fs.promises.mkdtemp(path.join(os.tmpdir(),'flow-'));
 const linhas=v.texto.split(/\n+/u).map(s=>s.trim()).filter(Boolean);
 if(!linhas.length || linhas.some(s=>s.length>250))throw Error('Revise o comprimento dos textos antes da montagem.');
 const duracoes=linhas.map(s=>Math.max(3,Math.ceil(s.length/13)));
 const total=duracoes.reduce((a,b)=>a+b,0);
 const stamp=sec=>new Date(sec*1000).toISOString().slice(11,23).replace('.',',');
 try{
 let t=0;
 const legendas=linhas.map((s,i)=>{const inicio=t;t+=duracoes[i];return (i+1)+'\n'+stamp(inicio)+' --> '+stamp(t)+'\n'+s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'\n'}).join('\n');
 fs.writeFileSync(path.join(tmp,'copy.srt'),legendas);
 const frames=total*24;
 const pedidoAtual=d.historico?.findLast(e=>e.acao==='Solicitou ajuste')?.motivo||d.pedido||'';
 const observacaoPorTela=/\b(?:em cada tela|por tela)\b/iu.test(pedidoAtual)&&/\b(?:foto|fotos|imagem|imagens)\b/iu.test(pedidoAtual);
 const tempos=distribuirFotos(duracoes,fontes.length,d.modo==='A'||observacaoPorTela);
 const hashes=projeto.fotos.map(f=>f.sha);
 const cenas=tempos.grupos?.map(g=>g.map(i=>hashes[i]));
 const args=['-hide_banner','-loglevel','error','-filter_complex_threads','1'];
 const filtros=[];
 for(const [i,f] of fontes.entries()){
  const n=tempos.quadros[i];
  const bytes=await fs.promises.readFile(path.resolve('fotos',f));
  conferirFoto(projeto.fotos[i],bytes);
  const imagem=path.join(tmp,'foto-'+i+path.extname(f));
  await fs.promises.writeFile(imagem,bytes);
  args.push('-i',imagem);
  filtros.push('['+i+':v]scale=720:840:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(840-ih)/2+60:color=0x162926,zoompan=z=1+0.035*on/'+n+':x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d='+n+':s=720x1280:fps=24,setsar=1[v'+i+']');
 }
 const entradas=fontes.map((_,i)=>'[v'+i+']').join('');
 filtros.push(entradas+'concat=n='+fontes.length+":v=1:a=0,drawbox=x=0:y=918:w=iw:h=ih-918:color=0x162926:t=fill,subtitles=copy.srt:force_style='FontName=DejaVu Sans,FontSize=10,PrimaryColour=&H00FFFFFF,Outline=0,Shadow=0,MarginL=16,MarginR=16,MarginV=16,Alignment=2'[out]");
 const file=path.join(tmp,'video.mp4');
 await exec('ffmpeg',[...args,'-filter_complex',filtros.join(';'),'-map','[out]','-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart',file],{cwd:tmp,timeout:180000});
 const {stdout}=await exec('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,nb_frames:format=duration','-of','json',file]);
 const meta=JSON.parse(stdout);
 if(meta.streams[0]?.codec_name!=='h264'||Number(meta.streams[0].nb_frames)!==frames)throw Error('Conferência de exportação falhou');
 await exec('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
 const bytes=fs.readFileSync(file),hash=sha(bytes);
 const leitura=await lerLegendas(file,duracoes,linhas,tmp);
 fs.mkdirSync(filmDir,{recursive:true});
 const staged=path.join(filmDir,'.'+randomUUID());
 fs.writeFileSync(staged,bytes);fs.renameSync(staged,path.join(filmDir,hash+'.mp4'));
 return {hash,versao:v.n,rodada:d.pedidoAtual,copy:v.texto,fontes,hashesDasFotos:hashes,cenas,leitura,segundos:total,quadros:frames,largura:720,altura:1280,checagem:'H.264, duração e decodificação integral',criado:new Date().toISOString(),aprovacao:null};
 }finally{await fs.promises.rm(tmp,{recursive:true,force:true})}
}
