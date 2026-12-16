const { sinais } = require("./revisao-temas.cjs"),
  { avaliarTitulos } = require("./variedade.cjs");
const norm = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const token = (s) =>
  new Set(
    norm(s)
      .match(/[a-z]{4,}/g)
      ?.filter(
        (w) =>
          ![
            "como",
            "para",
            "voce",
            "seus",
            "mais",
            "uma",
            "quando",
            "depois",
          ].includes(w),
      ),
  );
module.exports = function conferirTitulos({ state, ai, obj, str, registrar }) {
  if (state.edicaoTitulos) return;
  const orig = state.pautas.map((f) => ({
    id: f.id,
    titulo: f.titulo,
    intencao: f.intencao,
  }));
  const indice = (xs) =>
    Object.fromEntries(
      xs.map((f) => [
        "pauta" + f.id,
        { titulo: f.titulo, intencao: f.intencao },
      ]),
    );
  const verificar = (xs) => [
    ...sinais(indice(xs)),
    ...avaliarTitulos(indice(xs)),
  ];
  const antes = verificar(orig);
  const mudancas = [];
  if (antes.length) {
    const repetidos = orig.filter(
      (f) =>
        f.titulo.endsWith("?") ||
        /antes da palavra|corpo (?:decid|fala)/i.test(f.titulo),
    );
    for (let i = 0; i < repetidos.length; i += 3) {
      const grupo = repetidos.slice(i, i + 3);
      const schema = obj(
        Object.fromEntries(
          grupo.map((f) => ["pauta" + f.id, obj({ frase: str, acao: str })]),
        ),
      );
      const trecho = grupo.map((x) => {
        const f = state.pautas.find((z) => z.id === x.id);
        return {
          id: x.id,
          tituloOriginal: x.titulo,
          legenda: f.legenda,
          intencao: f.intencao,
          gancho: f.gancho,
        };
      });
      const alts = ai(
        "Atue na edição de títulos para publicação. Para cada ficha, escreva duas alternativas muito curtas de título afirmativo. Em frase, recorte uma cena concreta da própria legenda. Em acao, use um verbo de ação no infinitivo e um complemento específico do contexto. As duas alternativas precisam ser títulos, sem interrogação, sem introdução explicativa e sem acrescentar um fato. Preserve o escopo e a ação. Evite expressões que atribuem ansiedade, personalidade ou intenção de outra pessoa a partir de gestos. O restante do conteúdo não será reescrito. " +
          JSON.stringify({ trecho, alertas: antes }),
        schema,
        "Conferência final dos títulos",
      );
      for (const x of grupo) {
        const f = state.pautas.find((v) => v.id === x.id),
          base = token(f.legenda + " " + f.gancho + " " + f.intencao);
        const novas = Object.values(alts["pauta" + x.id])
          .map((x) => x.trim())
          .filter(
            (t) =>
              t.length >= 9 &&
              t.length <= 105 &&
              !/[?]/.test(t) &&
              !/^(quem|qual|como|quando|por que|o que)\b/i.test(t) &&
              !sinais({ x: { titulo: t, intencao: "" } }).length &&
              [...token(t)].some((w) => base.has(w)) &&
              !state.pautas.some((p) => norm(p.titulo) === norm(t)),
          );
        const candidata = novas[0];
        if (candidata) {
          mudancas.push({ id: f.id, antes: f.titulo, depois: candidata });
          f.titulo = candidata;
          state.agenda["pauta" + f.id].titulo = candidata;
        }
      }
    }
  }
  const depois = verificar(state.pautas);
  state.edicaoTitulos = { antes, depois, mudancas, titulosAnteriores: orig };
  registrar(
    "Criação",
    "Conferiu os títulos contra as legendas e registrou " +
      mudancas.length +
      " mudanças com antes e depois.",
  );
};
