import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = path.join(
    process.env.PILOT_APRESENTACAO_DIR || "/data/apresentacao-dezembro",
    "refacoes",
  ),
  worker = fileURLToPath(
    new URL("./apresentacao/refazer.cjs", import.meta.url),
  );
const json = (f) => JSON.parse(fs.readFileSync(f));
export function refazer(d, input, autor, acao) {
  if (d.ator !== autor) throw Error("A refação pertence a outro perfil.");
  if (!/^[0-9a-f-]{36}$/i.test(input.job)) throw Error("Refação inválida.");
  const pasta = path.join(root, input.job),
    f = path.join(pasta, "entrada.json"),
    res = path.join(pasta, "resultado.json");
  let info = fs.existsSync(f) ? json(f) : null;
  if (info && (info.id !== d.id || info.ator !== autor))
    throw Error("Refação de outro pedido.");
  if (fs.existsSync(res)) return json(res);
  if (!info) {
    if (acao !== "iniciar") throw Error("Refação não localizada.");
    const v = d.versoes.at(-1);
    if (input.versao !== v.numero)
      throw Error("Reabra a versão mais recente antes de pedir a refação.");
    const ficha = v.pautas.find((p) => p.id === input.ficha);
    if (
      !ficha ||
      typeof input.pedido !== "string" ||
      input.pedido.trim().length < 6 ||
      input.pedido.length > 1800
    )
      throw Error("Escolha a ficha e descreva a alteração.");
    fs.mkdirSync(pasta, { recursive: true });
    info = {
      id: d.id,
      job: input.job,
      ator: autor,
      versao: v.numero,
      ficha,
      pedido: input.pedido.trim(),
      brief: json(new URL("./apresentacao/entrada.json", import.meta.url))
        .brief,
    };
    fs.writeFileSync(f, JSON.stringify(info));
  }
  const pidf = path.join(pasta, "pid.json");
  let vivo = false;
  try {
    const args = fs
      .readFileSync("/proc/" + json(pidf) + "/cmdline", "utf8")
      .split("\0");
    vivo = args.includes(worker) && args.includes(pasta);
  } catch {}
  if (!vivo && acao === "iniciar") {
    const log = fs.openSync(path.join(pasta, "execucao.log"), "a");
    try {
      const p = spawn(process.execPath, [worker, pasta], {
        detached: true,
        stdio: ["ignore", log, log],
      });
      p.unref();
      fs.writeFileSync(pidf, JSON.stringify(p.pid));
      vivo = true;
    } finally {
      fs.closeSync(log);
    }
  }
  return {
    job: info.job,
    id: d.id,
    pedido: info.pedido,
    estado: vivo ? "Em geração" : "Interrompida",
    versao: info.versao,
  };
}
