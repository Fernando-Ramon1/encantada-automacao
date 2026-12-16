const fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");
const pasta = process.argv[2],
  d = JSON.parse(fs.readFileSync(path.join(pasta, "entrada.json"))),
  res = path.join(pasta, "resultado.json");
const str = { type: "string" },
  obj = (properties) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
function ai(prompt, schema) {
  const x = spawnSync(process.execPath, ["/app/carteira-teste/infer.mjs"], {
    encoding: "utf8",
    input: JSON.stringify({ prompt, schema }),
    env: {
      ...process.env,
      CICLO_CLIENTE: "99708",
      CICLO_PEDIDO_ID: d.job,
      CICLO_TIPO: "Refação solicitada pela interface",
    },
    timeout: 1800000,
  });
  if (x.status !== 0) throw Error("A geração da refação foi interrompida.");
  return JSON.parse(x.stdout.trim());
}
let r = {
  id: d.id,
  job: d.job,
  ficha: d.ficha.id,
  versao: d.versao,
  antes: d.ficha.legenda,
  pedido: d.pedido,
};
try {
  let motivo = "";
  const tentativas = [];
  for (let i = 0; i < 2; i++) {
    const { legenda } = ai(
      "Atenda ao pedido de alteração somente da legenda. Escreva uma legenda pronta para revisão. Preserve o assunto e público da ficha; mantenha as restrições do briefing. Se aparecer um gesto, descreva o que é observável; evite atribuir emoção, saúde, resultado ou intenção como fato. Não atribua a outras pessoas uma fala criada. " +
        JSON.stringify({
          pedido: d.pedido,
          original: d.ficha,
          brief: d.brief,
          parecer: motivo,
        }),
      obj({ legenda: str }),
    );
    const parecer = ai(
      "Revise o fechamento e o texto completo. Confira o pedido de edição e o vínculo com a ficha, a clareza para o público e afirmações novas não sustentadas. Em reprovação, cite o trecho e o motivo. " +
        JSON.stringify({ pedido: d.pedido, original: d.ficha, legenda }),
      obj({ adequada: { type: "boolean" }, motivo: str }),
    );
    tentativas.push({ legenda, parecer });
    motivo = parecer.motivo;
    if (legenda.trim() && legenda !== r.antes && parecer.adequada) {
      r.depois = legenda;
      r.estado = "Disponível para conferência";
      break;
    }
  }
  r.tentativas = tentativas;
  if (!r.depois) r.estado = "Precisa de direção humana";
} catch (e) {
  r.erro = e.message;
  r.estado = "Interrompida";
}
r.em = new Date();
fs.writeFileSync(res + ".tmp", JSON.stringify(r));
fs.renameSync(res + ".tmp", res);
