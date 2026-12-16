import json
import os
import subprocess
import sys
from pathlib import Path

source = Path(sys.argv[1])
if source.suffix.lower() == ".docx":
    from docx import Document
    doc = Document(source)
    chunks = [p.text for p in doc.paragraphs if p.text.strip()]
    chunks.extend(cell.text for table in doc.tables for row in table.rows for cell in row.cells)
    kind = "texto do documento Word"
elif os.name != "nt":
    output = subprocess.check_output(
        ["pdftotext", "-enc", "UTF-8", "-f", "1", "-l", "60", str(source), "-"],
        timeout=45,
    )
    pages = output.decode("utf-8").split("\f")[:60]
    chunks = []
    kind = "texto do PDF"
    for number, page in enumerate(pages, 1):
        text = page.strip()
        if len(text) < 50 and number <= 4 and number < len(pages):
            stem = source.with_name("pagina-" + str(number))
            image = stem.with_suffix(".png")
            try:
                subprocess.run(["pdftoppm", "-f", str(number), "-l", str(number), "-singlefile",
                                "-scale-to", "1600", "-png", str(source), str(stem)], check=True, timeout=20)
                ocr = subprocess.check_output(["tesseract", str(image), "stdout", "-l", "por"], timeout=20).decode("utf-8").strip()
                if ocr:
                    text = ocr
                    kind = "PDF com extração de texto e OCR"
            finally:
                image.unlink(missing_ok=True)
        if text:
            chunks.append(f"Página {number}\n{text}")
else:
    import pypdfium2 as pdfium
    chunks = []
    kind = "texto do PDF"
    with pdfium.PdfDocument(source) as pdf:
        for i in range(min(len(pdf), 60)):
            page = pdf[i]
            tp = page.get_textpage()
            txt = tp.get_text_bounded().strip()
            tp.close()
            if len(txt) < 50 and i < 4:
                width, height = page.get_size()
                bitmap = page.render(scale=min(2.5, 2000 / max(width, height)))
                image = bitmap.to_pil()
                target = source.with_name("pagina.png")
                try:
                    image.save(target)
                    txt = subprocess.check_output(["powershell.exe","-NoProfile","-ExecutionPolicy","Bypass","-File",str(Path(__file__).with_name("texto-da-arte.ps1")),"-Imagem",str(target)], timeout=30).decode("utf-8").strip()
                    if txt:
                        kind = "PDF com transcrição local por OCR"
                finally:
                    image.close()
                    bitmap.close()
                    target.unlink(missing_ok=True)
            if txt:
                chunks.append(f"Página {i + 1}\n{txt}")
            page.close()
            if sum(map(len,chunks)) > 200000:
                break
sys.stdout.buffer.write(json.dumps({"kind": kind, "text": "\n".join(chunks)[:200000]}, ensure_ascii=False).encode("utf-8"))
