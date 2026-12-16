import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
const base = path.join(
  process.env.PILOT_APRESENTACAO_DIR || "/data/apresentacao-dezembro",
  "geracoes",
);
const arquivo = (p, n) => path.join(p, n);
const entrada = new URL("./apresentacao/entrada.json", import.meta.url),
  worker = new URL("./apresentacao/gerar.cjs", import.meta.url);
import { fileURLToPath } from "node:url";
function read(p, n) {
  try {
    return JSON.parse(fs.readFileSync(arquivo(p, n)));
  } catch {
    return null;
  }
}
function emCurso(p) {
  const pid = Number(read(p, "pid.json"));
  if (!pid) return false;
  try {
    return (
      fs
        .readFileSync("/proc/" + pid + "/cmdline", "utf8")
        .split("\0")
        .includes(fileURLToPath(worker)) &&
      fs
        .readFileSync("/proc/" + pid + "/environ", "utf8")
        .split("\0")
        .includes("DEMO_DIR=" + p)
    );
  } catch {
    return false;
  }
}
function status(p) {
  const info = read(p, "pedido.json"),
    m = read(p, "mes.json");
  return {
    id: info.id,
    ator: info.ator,
    solicitado: info.em,
    emCurso: emCurso(p),
    fim: m?.fim,
    erro: m?.erro,
    encerrado: m?.encerradoAntecipadamente,
    etapas: m?.eventos || [],
    mes: m?.fim ? m : null,
  };
}
export function geracao(id, ator, admin, criar, pedido, orientacao = "") {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw Error("Pedido inválido.");
  fs.mkdirSync(base, { recursive: true });
  const p = path.join(base, id);
  let info = read(p, "pedido.json");
  if (info && info.ator !== ator && (!admin || criar))
    throw Error("Pedido de outro perfil.");
  if (!criar) {
    if (!info) throw Error("Pedido não localizado.");
    return status(p);
  }
  if (
    info &&
    (emCurso(p) ||
      read(p, "mes.json")?.fim ||
      read(p, "mes.json")?.encerradoAntecipadamente)
  )
    return status(p);
  if (fs.readdirSync(base).some((n) => n !== id && emCurso(path.join(base, n))))
    throw Error(
      "Há um mês em geração. Acompanhe o pedido em andamento antes de abrir outro.",
    );
  const dados = JSON.parse(fs.readFileSync(entrada));
  if (typeof orientacao !== "string" || orientacao.length > 1400)
    throw Error("Use até 1.400 caracteres na orientação editorial.");
  if (
    /instituto selma|outro cliente|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro/i.test(
      orientacao,
    ) &&
    /planej(?:e|ar|amento para)|troque (?:o )?(?:cliente|m[eê]s)|em vez de/i.test(
      orientacao,
    )
  )
    throw Error("Este ensaio está vinculado a Selma Cosso e janeiro de 2027.");
  if (pedido !== dados.brief)
    throw Error(
      "Este ensaio reproduz o briefing histórico de janeiro sem alterações.",
    );
  fs.mkdirSync(p, { recursive: true });
  if (!info) {
    info = { id, ator, em: new Date() };
    fs.writeFileSync(arquivo(p, "pedido.json"), JSON.stringify(info));
  }
  fs.writeFileSync(
    arquivo(p, "entrada.json"),
    JSON.stringify({ ...dados, autor: ator, orientacao: orientacao.trim() }),
  );
  const log = fs.openSync(arquivo(p, "execucao.log"), "a");
  try {
    const ch = spawn(process.execPath, [fileURLToPath(worker)], {
      detached: true,
      env: { ...process.env, DEMO_DIR: p },
      stdio: ["ignore", log, log],
    });
    ch.unref();
    fs.writeFileSync(arquivo(p, "pid.json"), JSON.stringify(ch.pid));
  } finally {
    fs.closeSync(log);
  }
  return status(p);
}
export function listarGeracoes(ator, admin) {
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base)
    .map((n) => read(path.join(base, n), "pedido.json"))
    .filter((x) => x && (admin || x.ator === ator))
    .sort((a, b) => b.em.localeCompare(a.em));
}
