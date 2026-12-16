"""Localiza no PDF todas as ocorrências da expressão antes de escolher uma lâmina."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from PIL import Image
from mesma_linha import ler, normal, ocorrencias


def localizar(pdf, saida, expressao):
    info = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True, timeout=10)
    paginas = re.search(r"^Pages:\s+(\d+)$", info.stdout, re.M)
    if not paginas or not 1 <= int(paginas[1]) <= 24:
        raise ValueError("Envie até 24 lâminas ou anexe a lâmina indicada.")
    termos = [normal(t) for t in expressao.split()]
    candidatas = []
    with tempfile.TemporaryDirectory() as pasta:
        png = Path(pasta) / "pagina.png"
        for numero in range(1, int(paginas[1]) + 1):
            subprocess.run(["pdftoppm", "-f", str(numero), "-l", str(numero), "-singlefile",
                            "-scale-to", "1350", "-png", pdf, str(png.with_suffix(""))],
                           check=True, capture_output=True, timeout=15)
            with Image.open(png) as im:
                palavras = [p[0] for linha in ler(im.convert("RGB"),termos) for p in linha]
                if not palavras:
                    raise ValueError(f"Não consegui ler a lâmina {numero}. Indique a lâmina a ajustar.")
                for _ in ocorrencias(palavras, termos):
                    candidatas.append(numero)
                    if len(candidatas) == 1:
                        im.save(saida)
    if len(candidatas) != 1:
        raise ValueError("A expressão apareceu mais de uma vez. Indique a lâmina e o trecho." if candidatas
                         else "Não localizei a expressão no carrossel. Indique a lâmina a ajustar.")
    return {"pagina": candidatas[0], "total": int(paginas[1])}


if __name__ == "__main__":
    try:
        dados = localizar(*sys.argv[1:])
    except (ValueError, OSError, subprocess.SubprocessError):
        Path(sys.argv[2]).unlink(missing_ok=True)
        print(json.dumps({"pendencia": "Não consegui identificar um único trecho. Anexe a lâmina a ajustar."}))
    else:
        print(json.dumps(dados))
