"""Recompõe uma chamada em fundo claro usando os pixels das palavras originais."""
import csv
import io
import json
import re
import subprocess
import sys
import unicodedata

import numpy as np
from PIL import Image, ImageOps


def normal(text):
    return re.sub(r"[^\w]+", "", unicodedata.normalize("NFC", text).casefold())


def ocorrencias(palavras, termos):
    for inicio in range(len(palavras)-len(termos)+1):
        if termos and palavras[inicio:inicio+len(termos)] == termos:
            yield inicio, inicio+len(termos)


def separar_palavras(binaria, palavra, termos):
    texto,x,y,xx,yy,confianca = palavra
    if not any(len(t)>=3 and t!=texto and t in texto for t in termos):
        return [palavra]
    faixa = binaria.crop((x,y,xx,yy))
    vazios = np.all(np.array(faixa)>0, axis=0).astype(int)
    transicoes = np.diff(np.pad(vazios, 1))
    espacos = [(int(a),int(b)) for a,b in zip(np.where(transicoes==1)[0], np.where(transicoes==-1)[0])
               if a>0 and b<faixa.width and b-a>=max(5,faixa.height*.25)]
    if not espacos:
        return [palavra]
    partes = list(zip([0]+[b for _,b in espacos], [a for a,_ in espacos]+[faixa.width]))
    ampliada = Image.new("L",(faixa.width+len(partes)*faixa.height+20,faixa.height+20),255)
    for i,(a,b) in enumerate(partes):
        ampliada.paste(faixa.crop((a,0,b,faixa.height)),(10+a+i*faixa.height,10))
    buffer=io.BytesIO()
    ampliada.save(buffer,"PNG")
    r=subprocess.run(["tesseract","stdin","stdout","-l","por","--psm","7","tsv"],
                     input=buffer.getvalue(),capture_output=True,check=True,timeout=35)
    itens=[row for row in csv.DictReader(io.StringIO(r.stdout.decode("utf-8")),delimiter="\t")
           if row["level"]=="5" and row["text"].strip()]
    if len(itens)!=len(partes) or "".join(normal(row["text"]) for row in itens)!=texto or any(float(row["conf"])<75 for row in itens):
        return [palavra]
    return [(normal(row["text"]),x+a,y,x+b,yy,min(confianca,float(row["conf"])))
            for row,(a,b) in zip(itens,partes)]

def ler(im, termos=()):
    pixels = np.asarray(im)
    binaria = Image.fromarray(np.uint8((pixels.min(axis=2) > 165) * 255))
    buffer = io.BytesIO()
    binaria.save(buffer, format="PNG")
    r = subprocess.run(["tesseract", "stdin", "stdout", "-l", "por", "--psm", "11", "tsv"],
                       input=buffer.getvalue(), capture_output=True, check=True, timeout=35)
    linhas = []
    ultima = None
    for row in csv.DictReader(io.StringIO(r.stdout.decode("utf-8")), delimiter="\t"):
        if row["level"] != "5" or not row["text"].strip():
            continue
        chave = tuple(row[k] for k in ("block_num", "par_num", "line_num"))
        if chave != ultima:
            linhas.append([])
            ultima = chave
        x, y, w, h = [int(row[k]) for k in ("left", "top", "width", "height")]
        palavra=(normal(row["text"]), x, y, x+w, y+h, float(row["conf"]))
        linhas[-1].extend(separar_palavras(binaria,palavra,termos))
    return linhas


def reagrupar(im, frase):
    termos = [normal(t) for t in frase.split()]
    linhas = ler(im,termos)
    palavras = [(i, t) for i, linha in enumerate(linhas) for t in linha]
    hits = [palavras[i:j] for i,j in ocorrencias([w[0] for _,w in palavras],termos)]
    if len(hits) != 1 or min(w[-1] for _, w in hits[0]) < 75:
        raise ValueError("A leitura da arte não localizou uma única ocorrência nítida da expressão.")
    primeiro, ultimo = hits[0][0][0], hits[0][-1][0]
    if primeiro == ultimo:
        raise ValueError("A expressão já aparece em uma só linha na leitura da arte.")
    if ultimo != primeiro+1:
        raise ValueError("A expressão atravessa mais de duas linhas; conferir o arquivo editável.")
    a, b = linhas[primeiro], linhas[ultimo]
    altura = max(w[4]-w[2] for w in a+b)
    topo = min(w[2] for w in a)
    if abs(a[0][1]-b[0][1]) > altura*.35 or not altura*.8 < min(w[2] for w in b)-topo < altura*2.2:
        raise ValueError("As duas linhas não têm alinhamento compatível para a recomposição.")
    inicio = primeiro
    while inicio and abs(linhas[inicio-1][0][1]-a[0][1]) < altura*.35 and 0 < min(w[2] for w in linhas[inicio])-max(w[4] for w in linhas[inicio-1]) < altura*.65:
        inicio -= 1
    grupo = linhas[inicio:ultimo+1]
    todos = [w for linha in grupo for w in linha]
    x0 = min(w[1] for w in todos)-4
    y0 = min(w[2] for w in todos)-4
    x1 = max(w[3] for w in todos)+4
    y1 = max(w[4] for w in todos)+4
    if min(x0,y0)<0 or x1>im.width or y1>im.height:
        raise ValueError("A chamada está junto à borda da lâmina.")
    base = np.asarray(im)
    bloco = base[y0:y1,x0:x1].copy()
    tinta = np.zeros(bloco.shape[:2], dtype=bool)
    for _,x,y,xx,yy,_ in todos:
        tinta[y-y0-3:yy-y0+3,x-x0-3:xx-x0+3] = True
    fundo = bloco[~tinta]
    if not fundo.size or np.min(fundo)<235:
        raise ValueError("A chamada contém elementos ou fundo que exigem edição por camada.")
    cor = tuple(map(int,np.median(fundo,axis=0)))
    n = sum(i==ultimo for i,_ in hits[0])
    fim = b[n-1]
    espacos = [w2[1]-w1[3] for linha in grupo for w1,w2 in zip(linha,linha[1:])]
    espaco = max(6,round(float(np.median(espacos))))
    dx = a[-1][3]+espaco-b[0][1]
    largura = max(x1-x0, fim[3]+dx-x0+4)
    escala = min(1,(x1-x0)/largura)
    if escala<.85:
        raise ValueError("Unir a expressão reduziria demais o tamanho da chamada.")
    tela = Image.new("RGB",(largura,y1-y0),cor)
    dy = a[-1][4]-fim[4]
    for linha in grupo:
        for k,w in enumerate(linha):
            _,x,y,xx,yy,_ = w
            deslocar = linha is b and k<n
            mover = dx if deslocar else b[0][1]-b[n][1] if linha is b else 0
            pos = (x-x0-3+mover,y-y0-3+(dy if deslocar else 0))
            tela.paste(im.crop((x-3,y-3,xx+3,yy+3)),pos)
    final=im.copy()
    final.paste(cor,(x0,y0,x1,y1))
    nova=tela.resize((round(largura*escala),round(tela.height*escala)),Image.Resampling.LANCZOS)
    final.paste(nova,(x0,y0+(tela.height-nova.height)//2))
    leitura=ler(final.crop((x0,y0,x1,y1)),termos)
    textos=[[w[0] for w in linha] for linha in leitura]
    if [w for linha in textos for w in linha]!=[w[0] for w in todos] or not any(
            list(ocorrencias(linha,termos)) for linha in textos):
        raise ValueError("A leitura da prévia não confirmou todas as palavras e a expressão na mesma linha.")
    diferenca=np.any(np.asarray(final)!=base,axis=2)
    total=int(diferenca.sum())
    diferenca[y0:y1,x0:x1]=False
    if not total or diferenca.any():
        raise ValueError("A comparação com a arte original reprovou a edição.")
    return final,dict(expressao=frase,area=[x0,y0,x1,y1],escala=escala,pixelsAlterados=total,pixelsAlteradosFora=0,mesmaLinhaConferida=True)


if __name__=="__main__":
    try:
        with Image.open(sys.argv[1]) as origem:
            final,medidas=reagrupar(ImageOps.exif_transpose(origem).convert("RGB"),sys.argv[3])
        final.save(sys.argv[2],"PNG")
    except (ValueError, subprocess.SubprocessError) as exc:
        medidas={"pendencia":str(exc)}
    print(json.dumps(medidas))
