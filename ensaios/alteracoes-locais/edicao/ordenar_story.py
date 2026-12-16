"""Reordena blocos de uma lâmina vertical com fundo uniforme e uma única foto."""
import json
import sys

import numpy as np
from PIL import Image, ImageOps
from reposicionar_grupo import prever_fundo


def intervalos(indices, salto):
    if not len(indices):
        return []
    return [(int(g[0]), int(g[-1])+1) for g in
            np.split(indices, np.flatnonzero(np.diff(indices) > salto)+1)]


def reorganizar(entrada, destino):
    with Image.open(entrada) as img:
        original = np.array(ImageOps.exif_transpose(img).convert("RGB"))
    h, w = original.shape[:2]
    if h <= w or min(h, w) < 300:
        return {"pendencia": "Confira a orientação da lâmina."}
    bordas = np.concatenate((original[:, :w//32], original[:, -w//32:]), axis=1)
    base = np.median(bordas, axis=1)[:, None, :]
    distancia = np.abs(original-base).max(2)
    if np.percentile(np.abs(bordas-base), 99) > 18:
        return {"pendencia": "O cenário exige camadas separadas."}
    linhas = np.flatnonzero((distancia > 36).sum(1) > w*.009)
    densas = intervalos(np.flatnonzero((distancia>36).sum(1) > .45*w), max(2,int(.008*h)))
    fotos = [(a,b) for a,b in densas if b-a>.28*h]
    if len(fotos)!=1:
        return {"pendencia": "Confira qual é a fotografia principal."}
    fy,fb = fotos[0]
    bandas = intervalos(linhas, max(2,round(.003*h)))
    correspondencia = [(a,b) for a,b in bandas if a<=fy and b>=fb]
    if len(correspondencia)!=1:
        return {"pendencia": "Confira os limites da fotografia."}
    fy,fb = correspondencia[0]
    bordas_da_chamada = [(a,b) for a,b in densas if a>fb and b-a<.012*h]
    if len(bordas_da_chamada)!=2:
        return {"pendencia": "Confira o quadro da chamada abaixo da foto."}
    cy = bordas_da_chamada[0][0]
    trechos = [linhas[linhas<fy],linhas[(linhas>=fy)&(linhas<fb)],
               linhas[(linhas>=fb)&(linhas<cy)],linhas[linhas>=cy]]
    if any(not len(t) for t in trechos):
        return {"pendencia": "Confira os limites entre marca, fotografia, texto e chamada."}
    grupos = [(int(t.min()), int(t.max())+1) for t in trechos]
    caixas = []
    for y, fim in grupos:
        xs = np.where(distancia[y:fim] > 36)[1]
        caixas.append((int(xs.min())-4, y-4, int(xs.max())+5, fim+4))
    if any(x<1 or y<1 or r>=w or b>=h for x,y,r,b in caixas):
        return {"pendencia": "Há elementos encostados na borda."}
    marca, foto, pergunta, chamada = caixas
    if (foto[3]-foto[1] < .28*h or marca[2]-marca[0] > .5*w or
            np.mean(distancia[foto[1]:foto[3], foto[0]:foto[2]] > 36) < .7):
        return {"pendencia": "Não foi possível distinguir a marca e a fotografia."}
    partes = []
    mascara = np.zeros((h,w), bool)
    for x,y,r,b in caixas:
        partes.append(original[y:b,x:r].copy())
        margem=max(6,round(.009*w))
        mascara[max(0,y-margem):min(h,b+margem),max(0,x-margem):min(w,r+margem)] = True
    fundo = prever_fundo(original, mascara)
    if fundo is None:
        return {"pendencia": "Confira a reconstrução do fundo."}
    anomalia=(np.abs(fundo-base).max(2)>28)&mascara
    if np.any(anomalia):
        fundo[anomalia]=np.broadcast_to(base,original.shape)[anomalia]
    tela = Image.fromarray(fundo)
    y = round(.085*h)
    limites = []
    def colar(bloco, escala, centralizar=True):
        nonlocal y
        im = Image.fromarray(bloco)
        if escala != 1:
            im = im.resize((round(im.width*escala),round(im.height*escala)),Image.Resampling.LANCZOS)
        x = (w-im.width)//2 if centralizar else marca[0]
        tela.paste(im,(x,y))
        limites.append([x,y,x+im.width,y+im.height])
        y += im.height
    colar(partes[0], .85, False)
    y += round(.02*h)
    x0,y0,x1,y1 = pergunta
    leitura = distancia[y0:y1,x0:x1] > 36
    texto = intervalos(np.flatnonzero(leitura.sum(1)>w*.008), max(3,round(.009*h)))
    if not 1 <= len(texto) <= 5:
        return {"pendencia": "Confira as linhas da pergunta."}
    for a,b in texto:
        xs=np.where(leitura[a:b])[1]
        colar(partes[2][max(0,a-3):b+3,max(0,int(xs.min())-3):int(xs.max())+4],1)
        y += round(.008*h)
    y += round(.009*h)
    espaco_link = int(np.ceil(.12*h))
    intervalo_chamada = round(.02*h)
    altura_disponivel = h-y-intervalo_chamada-partes[3].shape[0]-espaco_link
    escala_foto = min(1,altura_disponivel/partes[1].shape[0])
    if escala_foto < .65:
        return {"pendencia": "O texto e a chamada exigem reduzir muito a foto. Confira a composição."}
    colar(partes[1],escala_foto)
    y += intervalo_chamada
    botao=partes[3]
    bh,bw=botao.shape[:2]
    interior=np.zeros((bh,bw), bool)
    topo, lado=round(bh*.16),round(bw*.04)
    bc,by,br,bb=chamada
    interior[topo:-topo,lado:-lado]=distancia[by+topo:bb-topo,bc+lado:br-lado]>36
    linhas_botao=intervalos(np.flatnonzero(interior.sum(1)>5),max(3,round(.004*h)))
    if not 1<=len(linhas_botao)<=3:
        return {"pendencia":"Confira o texto dentro da chamada."}
    recortes=[]
    apagar=np.zeros_like(interior)
    for a,b in linhas_botao:
        xs=np.where(interior[a:b])[1]
        l,r=int(xs.min())-3,int(xs.max())+4
        a,b=a-3,b+3
        apagar[a:b,l:r]=True
        recortes.append((a,botao[a:b,l:r].copy()))
    centralizado=prever_fundo(botao,apagar)
    if centralizado is None:
        return {"pendencia":"Confira o fundo da chamada."}
    for a,linha in recortes:
        lh,lw=linha.shape[:2]
        l=(bw-lw)//2
        centralizado[a:a+lh,l:l+lw]=linha
    colar(centralizado,1)
    if h-y < .12*h:
        return {"pendencia": "Faltou espaço para inserir o link."}
    tela.save(destino, "PNG")
    return {"blocosAntes":caixas,"blocosDepois":limites,"linhasDaPergunta":len(texto),
            "escalaDaFoto":escala_foto,"espacoParaLinkPx":h-y,"largura":w,"altura":h}


if __name__ == "__main__":
    print(json.dumps(reorganizar(*sys.argv[1:])))
