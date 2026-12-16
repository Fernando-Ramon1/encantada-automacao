function avaliarPublico(f) {
  const valores = [
    ["titulo", f.titulo],
    ["gancho", f.gancho],
    ["cta", f.cta],
    ["arte", f.arte],
    ["legenda", f.legenda],
    ["story1", f.story1],
    ["story2", f.story2],
    ["fala", f.fala],
  ].filter((x) => x[1]);
  const avisos = [];
  for (const [campo, texto] of valores) {
    const marcador = texto.match(
      /\b(?:fazer|sobre|assunto|tarefa|dizer|ação)\s+[XY]\b|\[(?:inserir|nome do cliente|preencher)[^\]]*\]/u,
    );
    if (marcador)
      avisos.push({
        campo,
        motivo:
          "O texto público ainda contém um marcador que precisa ser preenchido.",
        trecho: marcador[0],
      });
    if (/(?:ombros|pressão|tensão|gesto|mandíbula|corpo|nuca)/i.test(texto)) {
      const interpretacao = texto.match(
        /(?:não é (?:cansaço|fadiga|ansiedade)[.!]|(?:prova|sinal claro|sempre um sinal) de (?:tensão|ansiedade|estresse)|(?:revela|demonstra) (?:o que|que você|a intenção))/i,
      );
      if (interpretacao)
        avisos.push({
          campo,
          motivo:
            "O trecho interpreta um sinal físico de forma taxativa. A fonte usada no planejamento não comprova essa conclusão.",
          trecho: interpretacao[0],
        });
    }
  }
  return avisos;
}
function conferirPublico({ state, registrar }) {
  if (state.leituraPublica) return;
  state.leituraPublica = [];
  for (const f of state.pautas) {
    const avisos = avaliarPublico(f);
    if (!avisos.length) continue;
    state.leituraPublica.push({ id: f.id, avisos });
    const conf = state.conferencias.find((c) => c.id === f.id);
    conf.estado = "Precisa de direção humana";
    conf.tentativas.push({
      etapa: "Leitura do texto público",
      parecer: {
        apta: false,
        motivo: avisos
          .map((a) => a.campo + " · “" + a.trecho + "” · " + a.motivo)
          .join(" "),
      },
    });
  }
  registrar(
    "Supervisão",
    "Conferiu marcadores editoriais e afirmações taxativas no conteúdo público das dez fichas.",
  );
}
module.exports = { conferirPublico, avaliarPublico };
