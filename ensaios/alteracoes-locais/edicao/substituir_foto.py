from pathlib import Path
import hashlib,json,sys
import numpy as np
from PIL import Image, ImageOps
def maior_intervalo(mask):
    pontos=np.flatnonzero(np.diff(np.r_[False,mask,False].astype(int)))
    intervalos=list(zip(pontos[::2],pontos[1::2]))
    if not intervalos: raise ValueError("Não encontrei uma área de fotografia isolada.")
    return max(intervalos,key=lambda p:p[1]-p[0])
def substituir(original,pedido,foto,caixa_indicada=None,conservar_inteira=False,autorizar_recorte=False):
    with Image.open(original) as arte:
        modo="RGBA" if "A" in arte.getbands() or "transparency" in arte.info else "RGB"
        quadro=ImageOps.exif_transpose(arte).convert(modo)
    pixels=np.asarray(quadro.convert("RGB"))
    fundo=np.median(np.concatenate((pixels[:,0],pixels[:,-1])),axis=0)
    tinta=np.zeros(pixels.shape[:2],dtype=bool)
    for canal,referencia in enumerate(fundo):
        tinta |= (pixels[:,:,canal]<referencia-28) | (pixels[:,:,canal]>referencia+28)
    if caixa_indicada is not None:
        x1,y1,x2,y2=caixa_indicada
        if not (0<=x1<x2<=quadro.width and 0<=y1<y2<=quadro.height):
            raise ValueError("Área fora da arte original.")
    else:
      try:
        y1,y2=maior_intervalo(tinta.mean(axis=1)>.48)
        x1,x2=maior_intervalo(tinta[y1:y2].mean(axis=0)>.74)
      except ValueError:
        return {"estado":"aguardando enquadramento","pendencia":"area","pergunta":"Em qual parte da arte a foto deve entrar?"}
    caixa=tuple(map(int,(x1,y1,x2,y2)))
    if caixa_indicada is None and x1==0 and y1==0 and x2==quadro.width and y2==quadro.height:
        return {"estado":"aguardando enquadramento","pendencia":"area","pergunta":"A foto deve substituir a arte inteira ou apenas uma parte dela?"}
    with Image.open(foto) as entrada:
        nova=ImageOps.exif_transpose(entrada).convert("RGB")
    largura,altura=x2-x1,y2-y1
    perda=1-min((largura/altura)/(nova.width/nova.height),(nova.width/nova.height)/(largura/altura))
    if perda>.055 and not (conservar_inteira or autorizar_recorte):
        return {"estado":"aguardando enquadramento","pendencia":"proporcao","caixa":caixa,"pergunta":f"Para preencher o quadro, o recorte central retira cerca de {perda:.0%} da área da foto. Como quer enquadrar?"}
    saida=quadro.copy()
    if conservar_inteira:
        encaixe=ImageOps.pad(nova,(largura,altura),method=Image.Resampling.LANCZOS,color=tuple(map(int,fundo)))
    else:
        encaixe=ImageOps.fit(nova,(largura,altura),method=Image.Resampling.LANCZOS)
    saida.paste(encaixe,caixa[:2])
    if modo=="RGBA":
        saida.putalpha(quadro.getchannel("A"))
    m=np.any(np.asarray(saida)!=np.asarray(quadro),axis=2)
    m[y1:y2,x1:x2]=False
    return {"estado":"conferência interna","caixa":caixa,"areaIndicada":caixa_indicada is not None,"comMargens":conservar_inteira,"perdaDeArea":0 if conservar_inteira else float(perda),"pixelsAlteradosFora":int(m.sum()),"pedido":pedido},saida
if __name__=="__main__":
    if sys.argv[1]=="--dimensoes":
        tamanhos=[]
        for arquivo in sys.argv[2:]:
            with Image.open(arquivo) as imagem:
                largura,altura=imagem.size
                orientacao=imagem.getexif().get(274,1)
                tamanhos.append([altura,largura] if orientacao in (5,6,7,8) else [largura,altura])
        print(json.dumps(tamanhos))
        sys.exit(0)
    if sys.argv[1]=="--verificar":
        limite = int(sys.argv[3]) * 1_000_000 if len(sys.argv)>3 else 6_000_000
        with Image.open(sys.argv[2]) as imagem:
            if imagem.format not in ("PNG","JPEG") or imagem.width*imagem.height>limite or getattr(imagem,"n_frames",1)!=1:
                raise ValueError("Formato ou dimensões incompatíveis.")
            imagem.load()
        sys.exit(0)
    original,nova,saida=map(Path,sys.argv[1:4])
    resposta=json.loads(sys.argv[4]) if len(sys.argv)>4 else {}
    resultado=substituir(original,"",nova,resposta.get("area"),resposta.get("inteira",False),resposta.get("recortar",False))
    if isinstance(resultado,dict):
        print(json.dumps(resultado))
    else:
        dados,imagem=resultado
        dados["sha256RGB"]=hashlib.sha256(imagem.convert("RGB").tobytes()).hexdigest()
        if imagem.mode=="RGBA":
            dados["sha256Alpha"]=hashlib.sha256(imagem.getchannel("A").tobytes()).hexdigest()
        if dados["pixelsAlteradosFora"]:
            raise ValueError("A composição alterou pixels fora da foto.")
        imagem.save(saida,format="PNG")
        print(json.dumps(dados))
