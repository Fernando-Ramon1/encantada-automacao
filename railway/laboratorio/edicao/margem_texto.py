"""Abre espaço dentro de uma lista de formas com texto claro em fundo uniforme."""
import json
import sys

import numpy as np
from PIL import Image, ImageOps


def intervalos(mascara):
    extremos = np.diff(np.r_[False, mascara, False].astype(int))
    return list(zip(np.where(extremos == 1)[0], np.where(extremos == -1)[0]))


def localizar_lista(rgb):
    altura, largura, _ = rgb.shape
    grupos = []
    # Amostrar o preenchimento em cada linha evita confundir as letras com a forma.
    for inicio, fim in ((.15,.85),(.2,.8)):
        amostras = rgb[:,int(largura*inicio):int(largura*fim):8,:]
        brilho = amostras.sum(axis=2)
        referencia = np.percentile(brilho,25,axis=1)
        indices = np.argmin(abs(brilho-referencia[:,None]),axis=1)
        cor = amostras[np.arange(altura),indices]
        igual = np.max(abs(rgb - cor[:, None, :]), axis=2) <= 20
        linhas = (igual.mean(axis=1) > .30) & (cor.mean(axis=1) < 144)
        caixas = []
        for topo, base in intervalos(linhas):
            if not .025 * altura <= base - topo <= .18 * altura:
                continue
            centro = (topo + base) // 2
            faixas = np.where(igual[centro])[0]
            esquerda, direita = int(faixas[0]), int(faixas[-1])+1
            if direita-esquerda < .46*largura:
                continue
            # Duas colunas com a mesma cor podem parecer uma forma larga.
            # Um corredor vazio entre as colunas também aparece fora das letras.
            preenchimento = igual[topo:base,esquerda:direita].mean(axis=0)
            separadores = intervalos(preenchimento < .10)
            if any(fim-inicio > .035*largura and inicio > .12*largura
                   and direita-esquerda-fim > .12*largura for inicio,fim in separadores):
                return []
            if caixas:
                anterior = caixas[-1]
                if (topo-anterior[3] > .045*altura or
                    abs(esquerda-anterior[0])+abs(direita-anterior[2]) > .06*largura or
                    abs((base-topo)-(anterior[3]-anterior[1])) > .035*altura):
                    if len(caixas) >= 3:
                        grupos.append(caixas)
                    caixas = []
            caixas.append((esquerda, int(topo), direita, int(base)))
        if len(caixas) >= 3:
            grupos.append(caixas)
    if not grupos:
        return []
    maior = max(grupos, key=len)
    if any(g[-1][3] < maior[0][1] or g[0][1] > maior[-1][3] for g in grupos):
        return []
    return maior


def opcoes_de_lista(rgb):
    altura, largura, _ = rgb.shape
    escuro = rgb.mean(axis=2) < 144
    conteudo = escuro.mean(axis=1) > .3
    if not conteudo.any():
        return []
    ocupacao = escuro[conteudo].mean(axis=0)
    for inicio, fim in intervalos(ocupacao < .10):
        if fim-inicio < .035*largura or inicio < .25*largura or fim > .75*largura:
            continue
        meio = int((inicio+fim)//2)
        caixas = [[0,0,meio,altura],[meio,0,largura,altura]]
        if all(localizar_lista(rgb[:,a:c]) for a,_,c,_ in caixas):
            return caixas
    return []


def ajustar(original, destino, regiao=None):
    with Image.open(original) as entrada:
        base = ImageOps.exif_transpose(entrada)
        if ('A' in base.getbands() or 'transparency' in base.info) and base.convert('RGBA').getchannel('A').getextrema()[0] < 255:
            return {'pendencia': 'A arte tem transparência. Confira a camada de texto no arquivo editável.'}
        base = base.convert('RGB')
    rgb = np.asarray(base).astype(np.int16)
    if regiao is not None:
        if regiao not in opcoes_de_lista(rgb):
            return {'pendencia': 'A lista escolhida precisa ser conferida na arte.'}
        x,y,xx,yy = regiao
        lista = [(a+x,b+y,c+x,d+y) for a,b,c,d in localizar_lista(rgb[y:yy,x:xx])]
    else:
        lista = localizar_lista(rgb)
    if not lista:
        opcoes = opcoes_de_lista(rgb)
        if opcoes:
            return {'pendencia':'Em qual lista as duas últimas formas precisam de mais espaço?', 'listas':opcoes}
        return {'pendencia': 'Quais são as duas formas? Anexe uma captura com a indicação para a direção de arte.'}
    final = base.copy()
    areas = []
    for esquerda, topo, direita, baixo in lista[-2:]:
        h, w = baixo-topo, direita-esquerda
        x0, x1 = esquerda+int(.08*w), direita-int(.08*w)
        y0, y1 = topo+max(2,int(.04*h)), baixo-max(2,int(.04*h))
        bloco = rgb[y0:y1, x0:x1]
        fundo = np.median(bloco, axis=(0,1))
        # Letras claras, incluindo antialiasing. Ícones coloridos ficam fora.
        letras = (bloco.min(axis=2)>155) & (bloco.max(axis=2)-bloco.min(axis=2)<90)
        ys, xs = np.where(letras)
        if not len(xs) or np.ptp(xs) < .14*w or np.ptp(ys) < .18*h:
            return {'pendencia': 'A direção de arte precisa identificar as letras dentro das formas.'}
        pad = 4
        a,b = max(0,int(xs.min())-pad), max(0,int(ys.min())-pad)
        c,d = min(x1-x0,int(xs.max())+pad+1), min(y1-y0,int(ys.max())+pad+1)
        caixa = (x0+a,y0+b,x0+c,y0+d)
        trecho = base.crop(caixa)
        borda = np.asarray(trecho).astype(int)
        contorno = np.concatenate((borda[0], borda[-1], borda[:,0], borda[:,-1]))
        if np.percentile(np.max(abs(contorno-fundo),axis=1),95)>38:
            return {'pendencia': 'A área do texto contém outro elemento. Confira a seleção na arte original.'}
        menor = trecho.resize((round(trecho.width*.86),round(trecho.height*.86)),Image.Resampling.LANCZOS)
        final.paste(tuple(map(int,fundo)),caixa)
        final.paste(menor,(caixa[0],caixa[1]+(trecho.height-menor.height)//2))
        areas.append(caixa)
    mudancas = np.any(np.asarray(final)!=np.asarray(base),axis=2)
    total = int(mudancas.sum())
    for x,y,xx,yy in areas:
        mudancas[y:yy,x:xx] = False
    if not total or mudancas.any():
        raise ValueError('A comparação de pixels reprovou a edição.')
    final.save(destino,'PNG')
    medidas = {'areas':areas,'pixelsAlterados':total,'pixelsAlteradosFora':0,'formasNaLista':len(lista)}
    if regiao:
        medidas['listaIndicada'] = regiao
    return medidas


if __name__ == '__main__':
    regiao = json.loads(sys.argv[3]) if len(sys.argv)>3 else None
    print(json.dumps(ajustar(sys.argv[1],sys.argv[2],regiao),ensure_ascii=True))
