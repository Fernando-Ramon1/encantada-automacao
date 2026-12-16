"""Localiza diferenças de intensidade no interior de superfícies luminosas."""
import json
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter, ImageOps


def componentes(mascara):
    restantes = mascara.copy()
    altura, largura = restantes.shape
    for y, x in zip(*np.nonzero(mascara)):
        if not restantes[y, x]:
            continue
        fila = deque([(y, x)])
        restantes[y, x] = False
        pontos = []
        while fila:
            a, b = fila.popleft()
            pontos.append((a, b))
            for i, j in ((a-1, b), (a+1, b), (a, b-1), (a, b+1)):
                if 0 <= i < altura and 0 <= j < largura and restantes[i, j]:
                    restantes[i, j] = False
                    fila.append((i, j))
        if len(pontos) >= mascara.size * .002:
            yield np.array(pontos).T


def medir(matriz, area):
    # Compare each slice with slices on both sides. A gradual incline and an
    # edge adjoining the background do not constitute an interior bright band.
    perfil = np.array([np.median(linha[m]) if m.sum() >= 5 else np.nan
                       for linha, m in zip(matriz, area)])
    alcance = max(3, round(len(perfil) / 4))
    if len(perfil) <= 2 * alcance:
        return None
    meio = perfil[alcance:-alcance]
    excesso = meio - np.maximum(perfil[:-2*alcance], perfil[2*alcance:])
    if not np.isfinite(excesso).any():
        return None
    pico = int(np.nanargmax(excesso))
    contraste = float(excesso[pico])
    i = pico + alcance
    comuns = area[i] & area[i-alcance] & area[i+alcance]
    if comuns.sum() < max(5, area[i].sum()*.5):
        return None
    transversal = matriz[i,comuns] - np.maximum(matriz[i-alcance,comuns], matriz[i+alcance,comuns])
    if np.mean(transversal >= contraste*.5) < .65:
        return None
    return {"centro": pico+alcance, "contraste": round(contraste, 2)}


def localizar(arquivo, resolucao=400):
    with Image.open(arquivo) as foto:
        original = ImageOps.exif_transpose(foto).convert("L")
    pequena = original.copy()
    pequena.thumbnail((resolucao, resolucao), Image.Resampling.LANCZOS)
    luz = np.asarray(pequena.filter(ImageFilter.MedianFilter(3)), dtype=float)
    limite = max(180, np.percentile(luz, 85))
    candidatos = []
    for ys, xs in componentes(luz >= limite):
        y, x = int(ys.min()), int(xs.min())
        h, w = int(ys.max()-y+1), int(xs.max()-x+1)
        if min(h, w) < 12 or len(ys) < .55*h*w:
            continue
        m = np.zeros((h, w), dtype=bool)
        m[ys-y, xs-x] = True
        interior = np.asarray(Image.fromarray(m).convert("L").filter(ImageFilter.MinFilter(5))) > 0
        matriz = luz[y:y+h, x:x+w]
        for eixo, medida in [('horizontal', medir(matriz, interior)), ('vertical', medir(matriz.T, interior.T))]:
            if medida and medida['contraste'] > 0:
                sx, sy = original.width/pequena.width, original.height/pequena.height
                caixa = [round(x*sx), round(y*sy), round((x+w)*sx), round((y+h)*sy)]
                posicao = (y+medida['centro']+.5)*sy if eixo=='horizontal' else (x+medida['centro']+.5)*sx
                candidatos.append({'superficie':caixa, 'orientacao':eixo, 'linhaCentral':round(posicao), 'contraste':medida['contraste']})
    return {'dimensoes':original.size, 'candidatos':sorted(candidatos, key=lambda c:-c['contraste'])}


def conferir_localizacao(arquivo):
    resultado = localizar(arquivo)
    segunda = localizar(arquivo, 800)['candidatos']
    def coincide(a, b):
        x,y,d,f = a['superficie']
        bx,by,bd,bf = b['superficie']
        inter = max(0,min(d,bd)-max(x,bx))*max(0,min(f,bf)-max(y,by))
        uniao = (d-x)*(f-y)+(bd-bx)*(bf-by)-inter
        return (inter >= .75*uniao and a['orientacao']==b['orientacao'] and
                abs(a['linhaCentral']-b['linhaCentral']) <= max(3,min(d-x,f-y)*.1) and b['contraste'] >= max(8,a['contraste']*.65))
    candidatos = [a for a in resultado['candidatos'] if any(coincide(a,b) for b in segunda)]
    # Require separation from competing surfaces AND a signal above minor JPEG variation.
    primeiro = candidatos[0]['contraste'] if candidatos else 0
    segundo = candidatos[1]['contraste'] if len(candidatos) > 1 else 0
    if primeiro < 8 or primeiro < 2 * segundo:
        resultado['pendencia'] = 'A leitura da iluminação não distinguiu uma única faixa com contraste suficiente.'
        resultado['opcoes'] = [c for c in candidatos if c['contraste'] >= 8 and 2*c['contraste'] >= primeiro]
    else:
        resultado['localizacao'] = candidatos[0]
    return resultado


def preparar_previa(arquivo, destino, indice=None):
    resultado = conferir_localizacao(arquivo)
    if indice is not None:
        opcoes = resultado.get('opcoes', [])
        if not 0 <= int(indice) < len(opcoes):
            return dict(resultado, pendencia='A região indicada não está entre as opções desta fotografia.')
        resultado['localizacao'] = opcoes[int(indice)]
        resultado['escolhaDaEquipe'] = int(indice)
        resultado.pop('pendencia', None)
    alvo = resultado.get('localizacao')
    if not alvo:
        return resultado
    with Image.open(arquivo) as foto:
        foto = ImageOps.exif_transpose(foto)
        opaca = foto.mode=='RGBA' and foto.getchannel('A').getextrema()==(255,255)
        if opaca:
            foto = foto.convert('RGB')
        if foto.mode != 'RGB':
            return dict(resultado, pendencia='A correção de luz requer conferência do modo de cor da arte.')
        original = np.array(foto)
        luz = np.array(foto.convert('L'))
    x, y, direita, base = alvo['superficie']
    vertical = alvo['orientacao'] == 'vertical'
    regiao = luz[y:base, x:direita]
    if vertical:
        regiao = regiao.T
    centro = alvo['linhaCentral'] - (x if vertical else y)
    raio = max(3, len(regiao)//4)
    if not raio <= centro < len(regiao)-raio:
        return dict(resultado, pendencia='Faltou superfície dos dois lados da faixa.')
    limiar = max(180, np.percentile(luz, 85))
    mascara = regiao >= limiar
    suave = Image.fromarray(np.pad(mascara, 6).astype('uint8')*255)
    suave = suave.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.GaussianBlur(2))
    peso = np.asarray(suave)[6:-6, 6:-6] / 255
    linhas = np.arange(centro-raio, centro+raio+1)
    perfil = [np.median(regiao[i][peso[i]>.9]) if (peso[i]>.9).sum() >= 5 else np.nan for i in linhas]
    if not np.isfinite(perfil).all():
        return dict(resultado, pendencia='Faltaram amostras interiores para medir a textura da faixa.')
    perfil = np.convolve(np.pad(perfil, 2, mode='edge'), [.1,.2,.4,.2,.1], mode='valid')
    referencia = np.linspace(perfil[0], perfil[-1], len(linhas))
    excesso = np.zeros(len(regiao))
    excesso[linhas] = np.maximum(0, perfil-referencia)
    desconto = np.rint(excesso[:, None]*peso*mascara).astype('int16')
    cores = original[y:base,x:direita]
    if vertical:
        cores = cores.transpose(1,0,2)
    canais = np.zeros(cores.shape, dtype='int16')
    for k in range(3):
        valores = [np.median(cores[i,:,k][peso[i]>.9]) for i in linhas]
        valores = np.convolve(np.pad(valores, 2, mode='edge'), [.1,.2,.4,.2,.1], mode='valid')
        base_canal = np.linspace(valores[0], valores[-1], len(linhas))
        canais[linhas,:,k] = np.rint(np.maximum(0, valores-base_canal)[:,None]*peso[linhas])
    canais[desconto==0] = 0
    if vertical:
        desconto = desconto.T
        canais = canais.transpose(1,0,2)
    final = original.copy()
    final[y:base,x:direita] = np.clip(original[y:base,x:direita].astype('int16')-canais, 0, 255)
    previa = Image.fromarray(final)
    if opaca:
        previa.putalpha(255)
    previa.save(destino, format='PNG')
    with Image.open(destino) as png:
        mudou = np.any(np.asarray(png.convert('RGB')) != original, axis=2)
    autorizado = np.zeros(luz.shape, dtype=bool)
    autorizado[y:base,x:direita] = desconto>0
    depois = localizar(destino)
    residual = max((c['contraste'] for c in depois['candidatos'] if c['orientacao']==alvo['orientacao'] and
                    c['superficie'][0] < (x+direita)/2 < c['superficie'][2] and
                    c['superficie'][1] < (y+base)/2 < c['superficie'][3]), default=None)
    resultado.update(pixelsAlterados=int(mudou.sum()),pixelsAlteradosFora=int((mudou & ~autorizado).sum()),contrasteDepois=residual)
    if residual is None or residual > alvo['contraste']/2 or not mudou.any() or resultado['pixelsAlteradosFora']:
        resultado['pendencia']='A conferência da prévia não confirmou a redução localizada da faixa.'
    return resultado


if __name__ == '__main__':
    resultado = preparar_previa(*sys.argv[1:]) if len(sys.argv)>=3 else conferir_localizacao(sys.argv[1])
    print(json.dumps(resultado, ensure_ascii=True))
