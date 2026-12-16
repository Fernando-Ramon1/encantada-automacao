"""Localiza um recorte lateral sobre fundo branco quando a remoção é solicitada."""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from margem_texto import intervalos


def recompor(original, destino, fotografia=None):
    with Image.open(original) as im:
        if im.mode == "RGBA" and im.getchannel("A").getextrema() == (255, 255):
            im = im.convert("RGB")
        if im.mode != "RGB":
            return {"pendencia": "Conferir o fundo e a transparência da composição."}
        rgb = np.array(im)
    altura, largura = rgb.shape[:2]
    branco = (rgb.min(axis=2) >= 245)
    if branco.mean() < .38:
        return {"pendencia": "O fundo não oferece área branca suficiente para a recomposição."}
    def borda(lado):
        return branco[:,lado].mean(axis=1) <= .65
    faixa = max(4, largura//180)
    esquerda = borda(slice(0,faixa)).mean()
    direita = borda(slice(-faixa,None)).mean()
    if min(esquerda,direita) > .10 or max(esquerda,direita) < .28:
        return {"pendencia":"Indique qual elemento lateral pode sair da lâmina."}
    inverter = esquerda > direita
    if inverter:
        branco = branco[:,::-1]
    limites = np.full(altura,largura)
    for y, linha in enumerate(branco):
        if linha[-faixa:].mean() > .65:
            continue
        espacos = [(i,j) for i,j in intervalos(linha) if j-i >= max(8,largura//95)]
        if espacos:
            limites[y] = espacos[-1][1]
    # Linhas divisórias podem encontrar a fotografia e interromper o contorno.
    # A mediana das vizinhas preserva o trecho de divisor já visível no original.
    janela = max(7, 2*(altura//320)+1)
    suavizados = np.median(np.lib.stride_tricks.sliding_window_view(
        np.pad(limites,janela//2,mode="edge"),janela),axis=1).astype(int)
    # Recupera fios e detalhes coloridos ligados ao objeto pela própria imagem.
    cromatico = (rgb.max(axis=2).astype(int)-rgb.min(axis=2)) > 16
    if inverter:
        cromatico = cromatico[:,::-1]
    guia = Image.fromarray(cromatico).convert("L").filter(ImageFilter.MaxFilter(5))
    ImageDraw.Draw(guia).line((largura-1,0,largura-1,altura-1),fill=255)
    ImageDraw.floodfill(guia,(largura-1,0),128)
    ligado = (np.asarray(guia) == 128) & cromatico
    extremos = np.where(ligado.any(axis=1),ligado.argmax(axis=1),largura)
    suavizados = np.minimum(suavizados,extremos)
    if suavizados.min() < .39*largura or (np.abs(np.diff(suavizados)) > largura*.12).sum()>2:
        return {"pendencia":"O contorno da imagem se confunde com outros elementos."}
    alvo = np.arange(largura)[None,:] >= np.maximum(suavizados[:,None]-2,0)
    if inverter:
        alvo = alvo[:,::-1]
    if not .06 <= alvo.mean() <= .4:
        return {"pendencia":"A área localizada precisa de conferência."}
    saida=rgb.copy()
    saida[alvo]=255
    if fotografia:
        return reenquadrar(rgb, saida, alvo, inverter, fotografia, destino)
    Image.fromarray(saida).save(destino)
    return {"lado":"esquerdo" if inverter else "direito","pixelsAlterados":int(np.any(saida!=rgb,axis=2).sum()),
            "pixelsAlteradosFora":int(np.any(saida[~alvo]!=rgb[~alvo],axis=1).sum()),"dimensoes":[largura,altura]}


def reenquadrar(original, limpo, alvo, esquerda, fotografia, destino):
    # A correspondência exige uma parte visível da mesma fotografia. Sem ela
    # a equipe continua com o arquivo disponível para compor manualmente.
    with Image.open(fotografia) as im:
        if "A" not in im.getbands():
            return {"pendencia": "A fotografia precisa de separação do fundo para a montagem automática."}
        caixa = im.getchannel("A").getbbox()
        if not caixa:
            return {"pendencia": "A fotografia não tem um elemento visível."}
        elemento = im.convert("RGBA").crop(caixa)
    dados = np.asarray(elemento)
    pigmento = alvo & (original.min(axis=2) < 200)
    ys, xs = np.where(pigmento)
    if len(xs) < 500 or len(np.unique(original[ys[::8], xs[::8]], axis=0)) < 32:
        return {"pendencia": "Faltam detalhes para reconhecer a fotografia na lâmina."}
    # Buscar a mesma cor em toda a fonte. Uma grade esparsa pode encontrar
    # só uma das duas cópias quando elas têm deslocamentos diferentes.
    provas = np.linspace(0, len(xs)-1, 400, dtype=int)
    x, y = xs[provas], ys[provas]
    candidatos = set()
    for k in np.linspace(0, len(x)-1, 12, dtype=int):
        cor = original[y[k], x[k]]
        posicoes = []
        for linha in range(0, elemento.height, 192):
            bloco = dados[linha:linha+192]
            iguais = (bloco[:, :, 3]==255) & (bloco[:, :, :3]==cor).all(axis=2)
            if np.count_nonzero(iguais) + len(posicoes)>16:
                posicoes.clear()
                break
            sy, sx = np.where(iguais)
            posicoes.extend(zip(sx-x[k], sy+linha-y[k]))
        candidatos.update(posicoes)
        if posicoes:
            break
    correspondencias = []
    for dx, dy in candidatos:
        sx, sy = x+dx, y+dy
        dentro = (sx>=0) & (sy>=0) & (sx<elemento.width) & (sy<elemento.height)
        amostra = dados[sy[dentro], sx[dentro]]
        acertos = (amostra[:, 3]==255) & (amostra[:, :3]==original[y[dentro], x[dentro]]).all(axis=1)
        if acertos.sum() >= .98*len(x):
            correspondencias.append((dx, dy))
    if len(correspondencias) != 1:
        return {"pendencia": "Não foi possível confirmar uma correspondência única entre a foto e o elemento cortado."}
    dx, _ = correspondencias[0]
    if (esquerda and dx <= 0) or (not esquerda and elemento.width <= original.shape[1]+dx):
        return {"pendencia": "A fotografia não recupera a lateral que ficou fora da lâmina."}
    largura, altura = xs.max()-xs.min()+1, ys.max()-ys.min()+1
    quadro = elemento.copy()
    quadro.thumbnail((int(largura), int(altura)), Image.Resampling.LANCZOS)
    x0 = xs.min() if esquerda else xs.max()+1-quadro.width
    y0 = ys.max()+1-quadro.height
    area = np.s_[y0:y0+quadro.height, x0:x0+quadro.width]
    opaco = np.asarray(quadro)[:, :, 3]>0
    if np.any(opaco & ~alvo[area] & (original[area].min(axis=2)<250)):
        return {"pendencia": "O reenquadramento cobriria outros elementos da arte."}
    composto = Image.fromarray(limpo)
    composto.paste(quadro, (int(x0), int(y0)), quadro)
    permitido = alvo.copy()
    permitido[area] |= opaco
    mudou = (np.asarray(composto)!=original).any(axis=2)
    if not mudou.any() or (mudou & ~permitido).any():
        return {"pendencia": "A comparação da área editada precisa de conferência."}
    composto.save(destino)
    return {"correspondenciaConferida": True, "pixelsAlterados": int(mudou.sum()),
            "pixelsAlteradosFora": 0, "dimensoesDaFonteSemMargens": list(elemento.size),
            "quadro": [int(x0), int(y0), quadro.width, quadro.height]}


if __name__ == "__main__":
    print(json.dumps(recompor(*sys.argv[1:]), ensure_ascii=True))