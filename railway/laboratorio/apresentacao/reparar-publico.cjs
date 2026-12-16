const { avaliarPublico } = require("./leitura-publica.cjs");
module.exports = function repararPublico({ state, ai, obj, str, registrar }) {
  if (state.reparoPublicoConcluido) return;
  state.reparosPublicos ||= [];
  for (const f of state.pautas) {
    if (state.reparosPublicos.some((x) => x.id === f.id)) continue;
    const entradas = avaliarPublico(f);
    if (!entradas.length) continue;
    const campos = [...new Set(entradas.map((x) => x.campo))],
      antes = Object.fromEntries(campos.map((c) => [c, f[c]]));
    const texto = ai(
      "Você está corrigindo uma ficha editorial. Reescreva exclusivamente os campos apontados no parecer. Troque variáveis soltas por um exemplo de trabalho concreto e claramente ilustrativo; remova diagnósticos e explicações causais sem prova. Preserve a decisão e o assunto que o leitor encontra no restante da ficha. Quando o campo for roteiro, escreva a fala a gravar. Quando for arte de carrossel, devolva todas as lâminas separadas e numeradas. Entregue texto final natural. " +
        JSON.stringify({ ficha: f, conferir: entradas }),
      obj(Object.fromEntries(campos.map((c) => [c, str]))),
      "Refação do texto público da ficha " + f.id,
    );
    const restante = avaliarPublico({ ...f, ...texto });
    const parecer = ai(
      "O texto revisado resolve os problemas apontados e preserva a ação central? Confira ausência de marcadores genéricos, interpretações taxativas de sensação corporal e relatos pessoais sem atribuição. Se não estiver adequado, explique onde. " +
        JSON.stringify({
          titulo: f.titulo,
          antes,
          depois: texto,
          conferir: entradas,
        }),
      obj({ apta: { type: "boolean" }, motivo: str }),
      "Parecer sobre o reparo da ficha " + f.id,
    );
    const apta =
      parecer.apta &&
      restante.length === 0 &&
      Object.values(texto).every((x) => x.trim());
    if (apta) Object.assign(f, texto);
    state.reparosPublicos.push({
      id: f.id,
      campos,
      antes,
      proposta: texto,
      avisos: entradas,
      aplicada: apta,
      parecer,
    });
    const conf = state.conferencias.find((c) => c.id === f.id);
    const anteriores = conf.tentativas.filter(
      (x) => x.etapa !== "Leitura do texto público",
    );
    const anterior = anteriores.at(-1)?.parecer;
    conf.tentativas.push({
      etapa: "Refação pública",
      parecer: { apta, motivo: parecer.motivo },
    });
    conf.estado =
      apta && anterior?.apta !== false
        ? "Revisão do modelo concluída"
        : "Precisa de direção humana";
    registrar(
      "Criação",
      "Testou correção localizada de " +
        campos.join(", ") +
        " na ficha " +
        f.id +
        ".",
    );
  }
  state.reparoPublicoConcluido = true;
  if (state.leituraPublica) {
    state.leituraAnterior = state.leituraPublica;
    delete state.leituraPublica;
  }
};
