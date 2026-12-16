const { sinais } = require("./revisao-temas.cjs"),
  { avaliarTitulos } = require("./variedade.cjs");
module.exports = function porSemana({
  d,
  state,
  ai,
  obj,
  str,
  ds,
  fmt,
  registrar,
}) {
  if (state.etapaSemanalConcluida) return;
  const demanda = d.brief.split("\n")[0],
    historicos = d.historico || [],
    orientacao = d.orientacao || "";
  const guardas =
    "Você trabalha para a marca pessoal de Selma. A unidade do calendário é uma decisão no trabalho, não uma teoria sobre gestos. Ao abordar corpo, fale da própria percepção; nunca use gesto alheio para inferir emoção ou intenção. Não redija títulos genéricos, slogans, promessas de saúde ou anúncio de curso. Varie destinatários e formas. Escreva em português simples.";
  const semanas = [
    [0, 1, 2],
    [3, 4],
    [5, 6, 7],
    [8, 9],
  ];
  if (!state.semanas) {
    state.semanas = ai(
      "Como gerente de planejamento, proponha quatro temas semanais BEM DISTINTOS. Para cada um identifique o destinatário, uma decisão prática, uma situação de trabalho e como ela difere das outras três. Inclua as duas frentes institucionais solicitadas pelo briefing: conteúdo autoral da marca pessoal e diálogo com RH/direção. Não escreva títulos de post. " +
        guardas +
        JSON.stringify({ demanda, orientacao, historicos }),
      obj(
        Object.fromEntries(
          semanas.map((_, i) => [
            "semana" + (i + 1),
            obj({ tema: str, decisao: str, destinatario: str, situacao: str }),
          ]),
        ),
      ),
      "Planejamento das quatro semanas",
    );
    registrar("Marketing", "Definiu objetivo e destinatário para cada semana.");
  }
  state.agenda = state.agenda || {};
  for (const [i, indices] of semanas.entries()) {
    if (indices.every((idx) => state.agenda["pauta" + (idx + 1)])) continue;
    const campos = obj(
      Object.fromEntries(
        indices.map((idx) => [
          "pauta" + (idx + 1),
          obj({ titulo: str, intencao: str }),
        ]),
      ),
    );
    const contexto = {
      tema: state.semanas["semana" + (i + 1)],
      outrasSemanas: state.semanas,
      orientacao,
      demanda,
      jaEscolhidos: Object.values(state.agenda).map((f) => f.titulo),
      formatos: indices.map((idx) => ({
        ficha: idx + 1,
        formato: fmt[idx],
        dia: ds[idx],
      })),
      naoRepetir: historicos,
    };
    const base =
      "Redija os títulos e intenções apenas da semana " +
      (i + 1) +
      ". Cada peça precisa ter um problema de trabalho e uma ação identificáveis. Cada intenção deve indicar o que o leitor poderá fazer. A fala para RH deve envolver uma escolha de equipe ou liderança. Leve a sério a diferença entre a marca pessoal e o Instituto. Limite a uma abertura interrogativa por semana. " +
      guardas +
      JSON.stringify(contexto);
    let novas = ai(base, campos, "Pautas da semana " + (i + 1)),
      alertas = [
        ...sinais({ ...state.agenda, ...novas }),
        ...avaliarTitulos({ ...state.agenda, ...novas }),
      ];
    if (alertas.length)
      novas = ai(
        base +
          " Revise as pautas desta semana. Houve estes sinais ao juntar com as semanas anteriores: " +
          JSON.stringify({ alertas, novas }),
        campos,
        "Revisão de variedade da semana " + (i + 1),
      );
    Object.assign(state.agenda, novas);
    registrar(
      "Marketing",
      "Distribuiu as fichas da semana " +
        (i + 1) +
        " entre as datas do briefing.",
    );
  }
  state.variedade = {
    depois: [...sinais(state.agenda), ...avaliarTitulos(state.agenda)],
  };
  state.etapaSemanalConcluida = true;
  state.revisao =
    state.variedade.depois.join(" ") ||
    "As verificações de variedade não encontraram repetição acima dos limites. A pertinência permanece sujeita à revisão editorial.";
  registrar(
    "Marketing",
    "Conferiu as dez pautas com os títulos históricos dos projetos anteriores.",
  );
};
