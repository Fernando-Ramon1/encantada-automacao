const fs = require("fs"),
  path = require("path"),
  cp = require("child_process"),
  crypto = require("crypto");
const root = process.env.DEMO_DIR || "/data/demonstracao-selma";
process.chdir("/app");
const d = JSON.parse(fs.readFileSync(root + "/entrada.json"));
const rules = JSON.parse(fs.readFileSync("/app/regras.json"));
const politica = Object.fromEntries(
  ["Geral", "Marketing", "Criação"].map((k) => [k, rules.abas[k]]),
);
const hash = (x) =>
  crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const state = fs.existsSync(root + "/mes.json")
  ? JSON.parse(fs.readFileSync(root + "/mes.json"))
  : {
      id: crypto.randomUUID(),
      brief: d.brief,
      origem: d.id,
      cliente: 99708,
      autor: d.autor || "Fernando · ensaio privado",
      inicio: new Date(),
      regras: hash(politica),
      pautas: [],
      eventos: [],
    };
function salvar() {
  fs.writeFileSync(root + "/mes.tmp", JSON.stringify(state));
  fs.renameSync(root + "/mes.tmp", root + "/mes.json");
}
const str = { type: "string" },
  obj = (properties) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
function ai(prompt, schema, etapa) {
  const x = cp.spawnSync(process.execPath, ["/app/carteira-teste/infer.mjs"], {
    input: JSON.stringify({ prompt, schema }),
    encoding: "utf8",
    timeout: 1800000,
    env: {
      ...process.env,
      CICLO_CLIENTE: "99708",
      CICLO_PEDIDO_ID: state.id,
      CICLO_TIPO: etapa,
    },
  });
  if (x.status !== 0)
    throw Error("Inferência interrompida: " + String(x.stderr).slice(-280));
  return JSON.parse(x.stdout.trim());
}
const ds = ["05", "07", "08", "12", "14", "19", "21", "22", "26", "28"],
  fmt = [
    "Estática",
    "Carrossel",
    "Reel",
    "Estática",
    "Carrossel",
    "Estática",
    "Carrossel",
    "Reel",
    "Estática",
    "Carrossel",
  ];
function registrar(area, acao) {
  state.eventos.push({ em: new Date(), area, acao });
  salvar();
}
salvar();
try {
  const base = JSON.stringify({
    brief: d.brief,
    voz: d.voz,
    indicadores: d.indicadores,
    politica,
  });
  state.orientacao = d.orientacao || "";
  const foco =
    "Orientação adicional da equipe para este ensaio: " +
    JSON.stringify(d.orientacao || "Nenhuma") +
    ". Preserve o cliente, o mês e as entregas do briefing. Aplique o briefing literal. Escreva em português coloquial para trabalho e liderança. Primeiro defina uma situação observável de trabalho e a decisão prática que uma pessoa pode tomar ali. A ficha deve convidar a uma ação, sem decifrar gestos alheios, diagnosticar ansiedade, tratar postura como sinal de personalidade ou atribuir intenções ao corpo. Distribua decisões reais de RH/direção e peças autorais. Evite metáforas em que órgãos, objetos ou silêncios pensam, dizem ou sofrem. Use como repertório a voz histórica e confira duplicidade contra os meses anteriores descritos no briefing. Não invente campanhas ou agenda. Escreva cenas ilustrativas sem atribuir episódios à Selma. Em cada pauta, varie tanto a ação do leitor quanto o objeto dessa ação. Um convite à conversa pode ser proposto sem afirmar que aconteceu. ";
  require("/app/apresentacao/semanas.cjs")({
    d,
    state,
    ai,
    obj,
    str,
    ds,
    fmt,
    registrar,
  });
  for (let i = state.pautas.length; i < 10; i++) {
    const ficha = state.agenda["pauta" + (i + 1)],
      reel = fmt[i] === "Reel",
      car = fmt[i] === "Carrossel";
    const rel = d.indicadores.find((r) => r.conta === "selmacosso"),
      met = rel?.metricas || {};
    const fonteRel = rel
      ? "Instagram " +
        rel.inicio +
        " a " +
        rel.fim +
        ". Posts de Feed: " +
        met["Feed Post Count"]?.value +
        ". Reels: " +
        met["Number of Reels"]?.value +
        ". Stories: " +
        met["Stories count"]?.value +
        ". Comentários: " +
        met["Comments on posts"]?.value +
        "."
      : "";
    const fontes = {
      Briefing: d.brief,
      Dropbox: d.voz.flatMap((v) => v.trechos.map((t) => t.excerpt)).join("\n"),
      Reportei: fonteRel,
    };
    const props = {
      fonte: { type: "string", enum: ["Briefing", "Dropbox", "Reportei"] },
      trecho: str,
      uso: str,
      publico: str,
      gancho: str,
      arte: str,
      legenda: str,
      cta: str,
      visual: str,
      ...(reel ? { fala: str } : { story1: str, story2: str }),
      criterio: str,
    };
    const prompt =
      foco +
      "Desenvolva uma ficha executável para a pauta " +
      (i + 1) +
      " de 10. Data " +
      ds[i] +
      "/01 às 17h. Formato " +
      fmt[i] +
      ". Semana: " +
      JSON.stringify(
        state.semanas["semana" + [1, 1, 1, 2, 2, 3, 3, 3, 4, 4][i]],
      ) +
      ". " +
      JSON.stringify(ficha) +
      ". " +
      (car
        ? "Em arte, escreva o texto de cada lâmina. "
        : reel
          ? "Em fala escreva o roteiro integral proposto para gravação, como proposta. "
          : "Em arte escreva o texto final da imagem. ") +
      (reel
        ? ""
        : "Cada Story precisa de texto final e mecânica clara. Evite quiz. ") +
      "Nos campos de conferência, escolha UMA fonte realmente empregada, copie em trecho uma sequência literal curta dela e explique em uso a decisão editorial específica. Reportei só pode apoiar uma hipótese de formato ou medição. Fontes disponíveis: " +
      JSON.stringify(fontes) +
      ". Em criterio explique o que medir, sem atribuir causa nem garantir resultados. Mantenha o assunto do título. Evite ecoar temas das demais pautas: " +
      JSON.stringify(state.agenda) +
      base;
    let v;
    for (let t = 0; t < 2; t++) {
      v = ai(prompt, obj(props), "Redação da ficha " + (i + 1));
      if (Object.values(v).every((x) => x.trim())) break;
    }
    if (!Object.values(v).every((x) => x.trim()))
      throw Error("Campo vazio na ficha " + (i + 1));
    const aud = () =>
      ai(
        "Avalie o texto público da ficha contra o briefing. Procure relação não sustentada entre gesto e estado emocional, promessa de saúde, instrução para diagnosticar o outro, falsa fala histórica, oferta ou agenda inventada, ausência de texto executável e repetição dos Stories. Considere a frase em contexto. Propostas de observar o próprio corpo e perguntas abertas são admissíveis. Indique a passagem exata que sustenta uma objeção. " +
          JSON.stringify({ ficha: v, tema: ficha, pedido: d.brief }),
        obj({ apta: { type: "boolean" }, motivo: str }),
        "Conferência da ficha " + (i + 1),
      );
    let parecer = aud();
    const tentativas = [{ parecer }];
    if (!parecer.apta) {
      const anterior = v;
      v = ai(
        prompt +
          " Revise a ficha e resolva o problema citado: " +
          JSON.stringify({ parecer, anterior }),
        obj(props),
        "Ajuste da ficha " + (i + 1),
      );
      parecer = aud();
      tentativas.push({ anterior, parecer });
    }
    (state.conferencias ||= []).push({
      id: i + 1,
      tentativas,
      estado: parecer.apta
        ? "Revisão do modelo concluída"
        : "Precisa de direção humana",
    });
    const ancora = v.trecho.trim(),
      confere =
        ancora.length >= 7 &&
        fontes[v.fonte]?.toLowerCase().includes(ancora.toLowerCase());
    const evidencia = {
      origem: v.fonte,
      trecho: confere ? ancora : null,
      aplicacao: confere ? v.uso : null,
      estado: confere
        ? "Trecho localizado na entrada"
        : "Referência específica não confirmada",
    };
    delete v.fonte;
    delete v.trecho;
    delete v.uso;
    state.pautas.push({
      id: i + 1,
      data: ds[i] + "/01",
      hora: "17h",
      formato: fmt[i],
      ...ficha,
      ...v,
      evidencia,
    });
    registrar(
      "Criação",
      "Redigiu a ficha " + (i + 1) + " e preservou seus campos.",
    );
  }
  require("/app/apresentacao/alinhamento.cjs")({
    state,
    d,
    ai,
    obj,
    str,
    registrar,
  });
  require("/app/apresentacao/formato.cjs")({ state, ai, obj, str, registrar });
  require("/app/apresentacao/conferir-titulos.cjs")({
    state,
    ai,
    obj,
    str,
    registrar,
  });
  require("/app/apresentacao/reparar-publico.cjs")({
    state,
    ai,
    obj,
    str,
    registrar,
  });
  require("/app/apresentacao/leitura-publica.cjs").conferirPublico({
    state,
    registrar,
  });
  require("./revisar-mes.cjs").revisar({state,d,ai,obj,str,registrar});
  require("./comparar-decisoes.cjs").revisar({state,d,ai,obj,str,registrar});
  if (state.refacao && state.refacao.antes !== state.pautas[0].legenda) {
    state.refacaoAnterior = state.refacao;
    delete state.refacao;
  }
  if (!state.refacao) {
    const a = state.pautas[0];
    const pedido =
      "Mantenha o tema e os outros campos. Refaça só a legenda da primeira pauta com uma cena concreta de trabalho e uma pergunta curta ao final.";
    const r = ai(
      pedido + JSON.stringify({ ficha: a, brief: d.brief, voz: d.voz }),
      obj({ legenda: str }),
      "Refação editorial",
    );
    state.refacao = { pedido, antes: a.legenda, depois: r.legenda };
    registrar(
      "Criação",
      "Reescreveu a legenda da primeira pauta em versão separada.",
    );
  }
  state.fim = new Date();
  state.erro = null;
  salvar();
} catch (e) {
  state.erro = e.message;
  salvar();
  process.exitCode = 1;
}
