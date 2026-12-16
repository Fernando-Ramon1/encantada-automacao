function palavras(s) {
  return new Set(
    String(s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z]{4,}/g)
      ?.filter(
        (w) =>
          ![
            "selma",
            "cosso",
            "quando",
            "para",
            "você",
            "voce",
            "como",
            "pessoa",
            "pessoas",
            "entre",
            "sobre",
            "agenda",
            "apenas",
            "isso",
            "aquilo",
            "mais",
            "pelos",
            "pela",
            "trabalho",
            "corpo",
          ].includes(w),
      ) || [],
  );
}
function recortar(d, f) {
  const toks = palavras(f.titulo + " " + f.intencao),
    amostras = d.voz.flatMap((v) =>
      v.trechos.map((t) => ({ nome: v.titulo, trecho: t.excerpt })),
    );
  const relevantes = amostras.filter((s) =>
    [...palavras(s.trecho)].some((w) => toks.has(w)),
  );
  const partes = d.brief.split(/(?<=[.!?])\s+|\n/);
  const cards = [
    {
      id: "objetivo",
      origem: "Briefing",
      trecho: partes.find((s) => s.includes("decisões pequenas")) || partes[0],
    },
    {
      id: "publico",
      origem: "Briefing",
      trecho: partes.find((s) => s.includes("Distinguir autoral")) || partes[0],
    },
  ];
  const rel = d.indicadores.find((r) => r.conta === "selmacosso");
  if (rel) {
    const m = rel.metricas;
    cards.push({
      id: "medicao",
      origem: "Reportei",
      trecho:
        rel.inicio +
        " a " +
        rel.fim +
        " · " +
        m["Feed Post Count"].value +
        " posts de Feed; " +
        m["Number of Reels"].value +
        " Reels; " +
        m["Stories count"].value +
        " Stories.",
      limite:
        "Apoia medição e volume de referência. Não comprova que o tema ou horário funciona.",
    });
  }
  for (const [i, r] of relevantes.entries())
    cards.push({
      id: "voz" + i,
      origem: "Dropbox",
      trecho: r.trecho,
      arquivo: r.nome,
    });
  return cards;
}
module.exports = function alinhar({ state, d, ai, obj, str, registrar }) {
  if (state.alinhamentoConcluido) return;
  state.revisoesDeConteudo ||= [];
  for (const f of state.pautas) {
    const existente = state.revisoesDeConteudo.find((x) => x.id === f.id);
    if (existente) continue;
    const conf = state.conferencias?.find((c) => c.id === f.id);
    const revisar =
      conf?.estado === "Precisa de direção humana" ||
      !f.evidencia?.trecho ||
      /^(foto|imagem|fotografia|ilustração|uma (?:cena|pessoa)|plano (?:médio|geral))\b/i.test(
        f.arte,
      ) ||
      (/colher de pau/i.test(f.legenda + " " + f.story1) &&
        !/colher/i.test(f.titulo + f.intencao));
    if (!revisar) {
      state.revisoesDeConteudo.push({
        id: f.id,
        estado: "Revisão anterior preservada",
      });
      continue;
    }
    const evidencias = recortar(d, f),
      reel = f.formato === "Reel",
      car = f.formato === "Carrossel",
      contexto = {
        ficha: f.id,
        dia: f.data,
        formato: f.formato,
        titulo: f.titulo,
        objetivo: f.intencao,
        semana:
          state.semanas["semana" + [1, 1, 1, 2, 2, 3, 3, 3, 4, 4][f.id - 1]],
        orientacao: d.orientacao,
        fontes: evidencias,
      };
    const campos = {
      publico: str,
      gancho: str,
      arte: str,
      legenda: str,
      cta: str,
      visual: str,
      ...(reel ? { fala: str } : { story1: str, story2: str }),
      criterio: str,
      referencia: { type: "string", enum: evidencias.map((x) => x.id) },
      aplicacao: str,
    };
    const texto =
      "Redija uma ficha para a marca pessoal Selma Cosso. O gancho, a legenda e o CTA precisam abordar a MESMA decisão do título, no mesmo cenário. Entregue texto publicável que um leitor consegue usar. Arte é o texto literal que aparece na tela; visual descreve a imagem. " +
      (car
        ? "Escreva todas as lâminas, numeradas. "
        : reel
          ? "Escreva a fala completa da gravação, como roteiro proposto. "
          : "A peça estática precisa de uma frase curta na imagem. ") +
      (reel
        ? ""
        : "Escreva texto e interação de dois Stories diferentes e ligados a esta ficha. ") +
      "Use só uma fonte do contexto e indique a decisão específica que ela sustenta. Evite suposições sobre sentimentos, pensamentos ou relações clínicas a partir de gestos, referências decorativas, promessas, eventos, horários ótimos ou aprovação inventada. Prefira uma pergunta que a pessoa possa responder a uma afirmação sobre ela. Campos breves, em linguagem simples.";
    let anterior = { ...f },
      candidato = ai(
        texto + JSON.stringify(contexto),
        obj(campos),
        "Realinhamento de conteúdo da ficha " + f.id,
      );
    const parecer = ai(
      "Você revisa uma entrega editorial. Julgue se o título, o gancho e a legenda tratam da MESMA ação de trabalho; se arte contém texto final; se há alegação clínica ou leitura de terceiros; se os exemplos de fonte usados são pertinentes. Retenha a peça se um destes problemas for material. Cite a frase concreta. " +
        JSON.stringify({ contexto, redacao: candidato }),
      obj({ apta: { type: "boolean" }, motivo: str }),
      "Conferência de alinhamento da ficha " + f.id,
    );
    const fonte = evidencias.find((x) => x.id === candidato.referencia);
    const evidencia = {
      origem: fonte.origem,
      trecho: fonte.trecho,
      aplicacao: candidato.aplicacao,
      estado: "Trecho do contexto selecionado na geração",
    };
    delete candidato.referencia;
    delete candidato.aplicacao;
    const registro = {
      id: f.id,
      anterior,
      parecer,
      estado: parecer.apta
        ? "Revisão do modelo concluída"
        : "Precisa de direção humana",
    };
    if (parecer.apta) Object.assign(f, candidato, { evidencia });
    else registro.candidata = { ...candidato, evidencia };
    if (conf) {
      conf.tentativas.push({
        parecer,
        etapa: "Alinhamento ao título e ao público",
      });
      conf.estado = registro.estado;
    }
    state.revisoesDeConteudo.push(registro);
    registrar(
      "Criação",
      "Conferiu a relação entre título, texto e referência na ficha " +
        f.id +
        ".",
    );
  }
  state.alinhamentoConcluido = true;
  registrar(
    "Marketing",
    "Concluiu a conferência de alinhamento com o briefing.",
  );
};
module.exports.recortar = recortar;
