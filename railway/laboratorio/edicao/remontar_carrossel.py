import io
import json
from pathlib import Path
import sys

import fitz
import numpy as np
from PIL import Image


def remontar(original, previa, saida, pagina, area):
    with fitz.open(original) as doc, Image.open(previa) as imagem:
        folha = doc[pagina - 1]
        if folha.rotation or folha.rect.is_empty:
            raise ValueError("Confira a orientação da página antes de montar o carrossel.")
        x, y, xx, yy = area
        if not (0 <= x < xx <= imagem.width and 0 <= y < yy <= imagem.height):
            raise ValueError("A área da edição está fora da lâmina.")
        sx, sy = folha.rect.width / imagem.width, folha.rect.height / imagem.height
        regiao = fitz.Rect(x*sx, y*sy, xx*sx, yy*sy)
        recorte = io.BytesIO()
        imagem.crop(area).convert("RGB").save(recorte, format="PNG")
        folha.insert_image(regiao, stream=recorte.getvalue(), keep_proportion=False)
        doc.save(saida, deflate=True)
    with fitz.open(original) as antes, fitz.open(saida) as depois:
        total = len(antes)
        if total != len(depois):
            raise ValueError("A quantidade de páginas mudou.")
        for i, (a, b) in enumerate(zip(antes, depois), 1):
            if a.rect != b.rect:
                raise ValueError("O tamanho de uma lâmina mudou.")
            escala = 1350 / max(a.rect.width, a.rect.height)
            matriz = fitz.Matrix(escala, escala)
            p = a.get_pixmap(matrix=matriz, alpha=False)
            q = b.get_pixmap(matrix=matriz, alpha=False)
            if i != pagina:
                if p.samples != q.samples:
                    raise ValueError("Uma lâmina fora do pedido foi alterada.")
                continue
            diff = np.any(np.frombuffer(p.samples, np.uint8).reshape(p.height,p.width,p.n) !=
                          np.frombuffer(q.samples, np.uint8).reshape(q.height,q.width,q.n), axis=2)
            r = (regiao * matriz).irect
            if not diff.any():
                raise ValueError("A edição não apareceu no PDF.")
            diff[r.y0:r.y1, r.x0:r.x1] = False
            if diff.any():
                raise ValueError("O PDF mudou fora da área editada.")
    return {"pagina": pagina, "total": total, "pixelsAlteradosFora": 0}


if __name__ == "__main__":
    try:
        print(json.dumps(remontar(*sys.argv[1:4], int(sys.argv[4]), json.loads(sys.argv[5]))))
    except Exception:
        Path(sys.argv[3]).unlink(missing_ok=True)
        raise
