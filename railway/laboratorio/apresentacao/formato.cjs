function incompleto(arte) {
  const marcado =
    String(arte).match(
      /(?:^|\n|\s)(?:(?:l[âa]mina|tela|slide|card)\s*)?([1-9])[.:)\s—-]+/giu,
    ) || [];
  return new Set(marcado.map((s) => s.match(/[1-9]/)[0])).size < 2;
}
function pessoal(s) {
  return (
    /\b(percebi|pensei|eu (?:vivi|disse|pedi|notei|atendi|conduzi)|tive (?:uma|um)|recebi (?:uma|um))\b/i.test(
      s,
    ) && !/(?:exemplo|hipot[eé]tic|cena ilustrativa|suponha|imagine)/i.test(s)
  );
}
module.exports = function conferirFormato({ state, ai, obj, str, registrar }) {
  if (state.formatoConferido) return;
  state.ajustesDeFormato ||= [];
  for (const f of state.pautas) {
    if (state.ajustesDeFormato.some((z) => z.id === f.id)) continue;
    const entradas = {
        id: f.id,
        titulo: f.titulo,
        gancho: f.gancho,
        legenda: f.legenda,
        cta: f.cta,
        intencao: f.intencao,
      },
      antes = {};
    if (pessoal(f.legenda)) {
      antes.legenda = f.legenda;
      const c = ai(
        "A legenda usa primeira pessoa como se fosse um acontecimento real de Selma. Reescreva SOMENTE a legenda para uma situação ilustrativa explicitamente hipotética, sem atribuir fala, intenção ou resultado real às pessoas. Preserve a ação útil. " +
          JSON.stringify(entradas),
        obj({ legenda: str }),
        "Conferência de autoria da ficha " + f.id,
      );
      if (c.legenda.trim() && !pessoal(c.legenda)) f.legenda = c.legenda;
    }
    if (f.formato === "Carrossel" && incompleto(f.arte)) {
      antes.arte = f.arte;
      const c = ai(
        "Escreva o texto que o público LÊ em cada uma das três lâminas de um carrossel. Mantenha o gancho e a legenda da ficha. Cada lâmina deve acrescentar um passo específico e diferente. Campos contêm apenas texto final e não instruções de layout. Evite repetir a frase inicial nas três telas. " +
          JSON.stringify({ ...entradas, legenda: f.legenda }),
        obj({ abertura: str, desenvolvimento: str, fechamento: str }),
        "Entrega de lâminas da ficha " + f.id,
      );
      if (
        Object.values(c).every((x) => x.trim()) &&
        new Set(Object.values(c)).size === 3
      )
        f.arte =
          "Lâmina 1 · " +
          c.abertura +
          "\n\nLâmina 2 · " +
          c.desenvolvimento +
          "\n\nLâmina 3 · " +
          c.fechamento;
    }
    const problemas = [];
    if (pessoal(f.legenda))
      problemas.push(
        "A legenda ainda parece atribuir um acontecimento pessoal sem fonte.",
      );
    if (f.formato === "Carrossel" && incompleto(f.arte))
      problemas.push("O carrossel ainda precisa de texto distinto por lâmina.");
    if (problemas.length) {
      const conf = state.conferencias.find((x) => x.id === f.id);
      conf.estado = "Precisa de direção humana";
      conf.tentativas.push({
        parecer: { apta: false, motivo: problemas.join(" ") },
      });
    }
    state.ajustesDeFormato.push({ id: f.id, antes, problemas });
    if (Object.keys(antes).length)
      registrar(
        "Criação",
        "Conferiu o formato e a atribuição de autoria da ficha " + f.id + ".",
      );
  }
  state.formatoConferido = true;
  registrar(
    "Criação",
    "Concluiu a leitura dos carrosséis por lâmina e das atribuições em primeira pessoa.",
  );
};
module.exports.incompleto = incompleto;
