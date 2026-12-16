"""Ajusta a cor de letras em linhas reconhecíveis, mantendo a composição original."""
import json
import sys

import numpy as np
from PIL import Image, ImageFilter

from margem_texto import intervalos


def luminancia(rgb):
    s = rgb / 255
    linear = np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
    return linear @ np.array([.2126, .7152, .0722])


def dilatar(mask, tamanho):
    return np.asarray(Image.fromarray(mask).convert("L").filter(ImageFilter.MaxFilter(tamanho))) > 0


def ajustar(original, destino):
    with Image.open(original) as im:
        if "A" in im.getbands() or "transparency" in im.info:
            return {"pendencia": "Conferir o contraste nas áreas com transparência."}
        rgb = np.array(im.convert("RGB"))
    r, g, b = rgb.astype(np.int32).transpose(2, 0, 1)
    rosa = (r > 140) & (r-g > 40) & (b-g > 20) & (r-b > 20)
    if not rosa.any():
        return {"pendencia": "A cor indicada precisa ser localizada na lâmina."}
    # A diferença entre canais tolera a granulação de luminosidade da arte.
    pares = (r-g)*256+(b-g)
    dominante = np.bincount(pares[rosa]).argmax()
    tinta = rosa & (abs(r-g-dominante//256) <= 2) & (abs(b-g-dominante%256) <= 2)
    miolo = np.asarray(Image.fromarray(tinta).convert("L").filter(ImageFilter.MinFilter(5))) > 0
    letras = dilatar(miolo, 5) & tinta
    altura, largura = rosa.shape
    linhas = []
    alvo = np.zeros_like(rosa)
    for y, fim in intervalos(letras.any(axis=1)):
        if not .015*altura <= fim-y <= .14*altura:
            continue
        linha = letras[y:fim]
        partes = intervalos(linha.any(axis=0))
        if len(partes) < 3 or partes[-1][1]-partes[0][0] < .16*largura:
            continue
        if max(x2-x for x,x2 in partes) > .23*largura:
            continue
        linhas.append([int(partes[0][0]),int(y),int(partes[-1][1]),int(fim)])
        alvo[y:fim] = linha
    if len(linhas) < 2 or alvo.sum() < .002*alvo.size or alvo.sum() > .20*alvo.size or alvo.sum() < .94*letras.sum():
        return {"pendencia":"Conferir em quais letras aplicar o ajuste de contraste."}

    # Limita o acabamento à vizinhança dos traços detectados.
    mascara = dilatar(alvo, 3) & tinta
    entorno = dilatar(alvo, 11) & ~dilatar(alvo, 5)
    fundo = luminancia(rgb[entorno])
    def contraste(tom):
        return float(np.quantile((np.maximum(fundo,tom)+.05)/(np.minimum(fundo,tom)+.05),.25))

    antes = contraste(float(np.median(luminancia(rgb[mascara]))))
    neutras = rgb[(rgb.max(axis=2)-rgb.min(axis=2) < 5) & ((r < 25) | (r > 230))]
    if len(neutras) < 100:
        return {"pendencia":"Escolher uma cor de leitura compatível com a paleta desta peça."}
    tons, freq = np.unique(neutras,axis=0,return_counts=True)
    frequentes = tons[freq >= max(100,.001*alvo.size)]
    if not len(frequentes):
        return {"pendencia":"Confirmar a cor de leitura na paleta da peça."}
    cor = max(frequentes,key=lambda c:contraste(luminancia(c)))
    depois = contraste(luminancia(cor))
    if depois < 3 or depois < antes*1.25:
        return {"pendencia":"A alteração disponível não melhorou suficientemente a leitura."}
    saida = rgb.copy()
    saida[mascara] = cor
    Image.fromarray(saida).save(destino)
    return {"linhas":linhas,"cor":cor.tolist(),"contrasteAntes":round(antes,2),
            "contrasteDepois":round(depois,2),"medida":"Quartil inferior do contraste contra a vizinhança dos traços",
            "pixelsAlterados":int(np.any(rgb!=saida,axis=2).sum()),
            "pixelsAlteradosFora":int(np.any(rgb[~mascara]!=saida[~mascara],axis=1).sum())}


if __name__ == "__main__":
    print(json.dumps(ajustar(*sys.argv[1:3]),ensure_ascii=False))
