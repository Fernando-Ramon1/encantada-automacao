"""Desloca o conjunto de primeiro plano numa arte vertical com fundo quase liso."""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps


def prever_fundo(rgb, mascara):
    """Interpola nos dois eixos e dá mais peso ao par de bordas mais próximo."""
    ys, xs = np.where(mascara)
    if not ys.size:
        return rgb.copy()
    # Só a vizinhança do grupo exige estimativa. Mantém as bordas observadas.
    y0, y1 = max(0, ys.min()-1), min(rgb.shape[0], ys.max()+2)
    x0, x1 = max(0, xs.min()-1), min(rgb.shape[1], xs.max()+2)
    alvo = mascara[y0:y1, x0:x1]
    trecho = rgb[y0:y1, x0:x1]
    ys, xs = np.where(alvo)
    soma = np.zeros((len(xs), 3))
    pesos = np.zeros(len(xs))
    for eixo in (0, 1):
        indice = np.arange(alvo.shape[eixo], dtype=np.int32)
        pos = ys if eixo == 0 else xs
        grade = indice[:, None] if eixo == 0 else indice[None, :]
        anterior = np.maximum.accumulate(np.where(alvo, -1, grade), axis=eixo)[ys, xs]
        seguinte = np.flip(np.minimum.accumulate(np.flip(
            np.where(alvo, len(indice), grade), axis=eixo), axis=eixo), axis=eixo)[ys, xs]
        valido = (anterior >= 0) & (seguinte < len(indice))
        anterior = anterior.clip(0, len(indice)-1)
        seguinte = seguinte.clip(0, len(indice)-1)
        if eixo == 0:
            esquerda, direita = trecho[anterior, xs], trecho[seguinte, xs]
        else:
            esquerda, direita = trecho[ys, anterior], trecho[ys, seguinte]
        largura = np.maximum(1, seguinte-anterior)
        fracao = ((pos-anterior)/largura)[:, None]
        peso = valido / largura.astype(float)**2
        soma += ((1-fracao)*esquerda + fracao*direita)*peso[:, None]
        pesos += peso
    if not np.all(pesos):
        return None
    fundo = rgb.copy()
    fundo[y0+ys, x0+xs] = (soma/pesos[:, None]).round()
    return fundo


def conferir_fundo_visivel(rgb, mover, distancia):
    # Oculta amostras conhecidas junto à arte e testa a reconstrução sem
    # consultar essas cores. A área sob o grupo original não é observável.
    passo = max(1, min(rgb.shape[:2])//350)
    amostra = rgb[::passo, ::passo]
    ocupado = mover[::passo, ::passo]
    fundo = (~ocupado) & (distancia[::passo, ::passo] <= 22)
    erros = []
    altura = amostra.shape[0]
    salto = max(1, round(.12*altura))
    for direcao in (-1, 1):
        oculta = np.roll(ocupado, direcao*salto, axis=0) & fundo
        if direcao < 0:
            oculta[-salto:] = False
        else:
            oculta[:salto] = False
        if oculta.sum() < 32:
            continue
        # Exclui também o primeiro plano da interpolação para não usar
        # contornos e letras como amostras do fundo.
        resultado = prever_fundo(amostra, oculta | ~fundo)
        if resultado is not None:
            erros.extend(np.abs(resultado[oculta].astype(int)-amostra[oculta]).max(axis=1))
    if not erros:
        return {"amostras": 0}
    return {"amostras": len(erros), "erroP95Em255": float(np.percentile(erros, 95))}


def deslocar(entrada, destino):
    with Image.open(entrada) as arquivo:
        arte = ImageOps.exif_transpose(arquivo).convert("RGBA")
    if arte.getchannel("A").getextrema()[0] < 255:
        return {"pendencia": "A arte tem transparência e precisa de separação das camadas."}
    rgb = np.asarray(arte.convert("RGB"))
    altura, largura = rgb.shape[:2]
    if altura <= largura or largura < 96:
        return {"pendencia": "Confira qual composição precisa abrir espaço para o link."}
    amostra = rgb[::6, ::6].astype(int)
    base = np.median(amostra.reshape(-1, 3), axis=0).astype(int)
    distancia = np.max(np.abs(rgb.astype(np.int16) - base.astype(np.int16)), axis=2)
    if np.mean(distancia <= 12) < .84:
        return {"pendencia": "O fundo tem detalhes que dificultam separar todo o grupo."}
    primeiro_plano = distancia > 22
    linhas, colunas = np.where(primeiro_plano)
    if not linhas.size or min(linhas.min(), colunas.min(), largura-1-colunas.max()) < 5:
        return {"pendencia": "Confira os limites dos elementos a movimentar."}
    # Inclui antialiasing e o interior das formas fechadas, inclusive letras no botão.
    mascara = Image.fromarray(primeiro_plano).convert("L").filter(ImageFilter.MaxFilter(7))
    ImageDraw.floodfill(mascara, (0, 0), 127)
    mover = np.asarray(mascara) != 127
    ys, xs = np.where(mover)
    topo, fim = int(ys.min()), int(ys.max())+1
    deslocamento = min(round(.12*altura), topo-round(.08*altura))
    if deslocamento < round(.04*altura) or fim-topo < .12*altura or mover.mean() > .22:
        return {"pendencia": "A posição do grupo deixa pouca margem para um deslocamento seguro."}
    controle = conferir_fundo_visivel(rgb, mover, distancia)
    if controle.get("erroP95Em255", 255) > 10:
        return {"pendencia": "A reconstrução de áreas vizinhas deixou diferenças no fundo. Confira as camadas antes de mover o grupo.",
                "controleNoFundoVisivel": controle}
    resultado = prever_fundo(rgb, mover)
    if resultado is None:
        return {"pendencia": "O fundo atrás dos elementos precisa de conferência."}
    resultado[ys-deslocamento, xs] = rgb[ys, xs]
    permitido = mover.copy()
    permitido[ys-deslocamento, xs] = True
    Image.fromarray(resultado).save(destino, "PNG")
    with Image.open(destino) as gravada:
        final = np.asarray(gravada)
    mudou = np.any(final != rgb, axis=2)
    return {"deslocamentoParaCimaPx": int(deslocamento), "espacoInferiorAntesPx": altura-fim,
            "espacoInferiorDepoisPx": altura-fim+deslocamento,
            "controleNoFundoVisivel": controle,
            "grupoPreservado": bool(np.array_equal(final[ys-deslocamento, xs], rgb[ys, xs])),
            "pixelsAlterados": int(mudou.sum()), "pixelsAlteradosFora": int((mudou & ~permitido).sum())}


if __name__ == "__main__":
    print(json.dumps(deslocar(*sys.argv[1:])))
