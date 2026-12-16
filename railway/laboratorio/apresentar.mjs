import {baseDaEquipe} from "./bases-da-equipe.mjs";
import { refazer } from "./refacao-demo.mjs";
import { geracao, listarGeracoes } from "./geracao-demo.mjs";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import edicao from "./apresentacao/edicao.cjs";
const pasta =
    process.env.PILOT_APRESENTACAO_DIR || "/data/apresentacao-dezembro",
  pagina = new URL("./apresentacao/index.html", import.meta.url);
const arquivo = (id) => path.join(pasta, id + ".json");
const ler = (id) => JSON.parse(fs.readFileSync(arquivo(id), "utf8"));
const salvar = (d) => {
  fs.mkdirSync(pasta, { recursive: true });
  const f = arquivo(d.id);
  fs.writeFileSync(f + ".tmp", JSON.stringify(d));
  fs.renameSync(f + ".tmp", f);
};
const valido = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id);
export async function apresentar(req, res, ator, admin) {
  const url = new URL(req.url, "http://localhost"),
    rota = url.pathname;
  if (req.method === "GET" && rota === "/apresentar") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(
      fs
        .readFileSync(pagina, "utf8")
        .replace(
          '<html lang="pt-BR">',
          '<html lang="pt-BR" data-perfil="' +
            (admin ? "supervisao" : "equipe") +
            '">',
        ),
    );
  }
  function json(valor, codigo = 200) {
    res.writeHead(codigo, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(valor));
  }
  try {
    if(rota==="/apresentar/base" && req.method==="GET"){const m=baseDaEquipe(url.searchParams.get("chave"));return m?json(m):json({erro:"Planejamento indisponível."},404)}
    const revisao = rota === "/apresentar/refacao";
    const gerando = rota === "/apresentar/geracao";
    if (gerando && req.method === "GET") {
      const id = url.searchParams.get("id");
      return json(
        id ? geracao(id, ator, admin, false) : listarGeracoes(ator, admin),
      );
    }
    if (!gerando && !revisao && rota !== "/apresentar/pedido")
      return json({ erro: "Página desconhecida." }, 404);
    if (req.method === "GET" && revisao) {
      const id = url.searchParams.get("id");
      if (!valido(id) || !fs.existsSync(arquivo(id)))
        return json({ erro: "Pedido ausente." }, 404);
      return json(
        refazer(ler(id), { job: url.searchParams.get("job") }, ator, "ler"),
      );
    }
    if (req.method === "GET") {
      const id = url.searchParams.get("id");
      if (!id) {
        const ids = fs.existsSync(pasta)
          ? fs.readdirSync(pasta).filter((n) => n.endsWith(".json"))
          : [];
        return json(
          ids
            .map((f) => ler(f.slice(0, -5)))
            .filter((d) => admin || d.ator === ator)
            .map((d) => ({
              id: d.id,
              ator: d.ator,
              em: d.versoes.at(-1).em,
              ultima: d.versoes.at(-1).tipo,
            }))
            .sort((a, b) => b.em.localeCompare(a.em))
            .slice(0, 100),
        );
      }
      if (!valido(id) || !fs.existsSync(arquivo(id)))
        return json({ erro: "Pedido não localizado." }, 404);
      const d = ler(id);
      if (!admin && d.ator !== ator)
        return json({ erro: "Acesso restrito." }, 403);
      return json(d);
    }
    if (
      req.method !== "POST" ||
      !req.headers.origin ||
      new URL(req.headers.origin).host !== req.headers.host ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      return json({ erro: "Origem inválida." }, 403);
    let bruto = "";
    for await (const b of req) {
      bruto += b;
      if (bruto.length > 14500)
        return json({ erro: "Pedido muito extenso." }, 413);
    }
    const input = JSON.parse(bruto);
    if (gerando)
      return json(
        geracao(input.id, ator, admin, true, input.pedido, input.orientacao),
      );
    if (!valido(input.id) || !valido(input.chave))
      return json({ erro: "Identificador inválido." }, 400);
    const existe = fs.existsSync(arquivo(input.id));
    let d = existe ? ler(input.id) : null;
    if (d && d.ator !== ator)
      return json({ erro: "O ajuste pertence a outro perfil." }, 403);
    if (revisao) {
      if (!d) return json({ erro: "Abra uma cópia de trabalho." }, 404);
      if (input.acao === "iniciar")
        return json(refazer(d, input, ator, "iniciar"));
      if (input.acao !== "confirmar")
        return json({ erro: "Ação desconhecida." }, 400);
      const r = refazer(d, input, ator, "ler");
      if (!r.depois) return json({ erro: "Sem nova legenda disponível." }, 409);
      if (d.versoes.some((v) => v.job === r.job)) return json(d);
      const anterior = d.versoes.at(-1);
      if (anterior.numero !== r.versao)
        return json(
          {
            erro: "A versão base mudou. Gere uma revisão sobre a versão atual.",
          },
          409,
        );
      const v = {
        numero: anterior.numero + 1,
        chave: input.chave,
        job: r.job,
        ator,
        pedido: r.pedido,
        tipo: "Refação de legenda",
        em: new Date().toISOString(),
        pautas: anterior.pautas.map((p) =>
          p.id === r.ficha ? { ...p, legenda: r.depois } : p,
        ),
        mudancas: [
          { id: r.ficha, campo: "Legenda", antes: r.antes, depois: r.depois },
        ],
      };
      d.versoes.push(v);
      salvar(d);
      return json(d);
    }
    if (input.abrir) {
      if (!d) {
        const base = input.baseEquipe ? baseDaEquipe(input.baseEquipe) : input.geracao
          ? geracao(input.geracao, ator, admin, false).mes
          : JSON.parse(
              fs.readFileSync(
                new URL(
                  input.historica
                    ? "./apresentacao/historico.json"
                    : "./apresentacao/mes.json",
                  import.meta.url,
                ),
              ),
            );
        if (!base)
          return json({ erro: "A geração ainda está em andamento." }, 409);
        d = {
          id: input.id,
          origem: base.id,
          baseEquipe: input.baseEquipe || null,
          geracao: input.geracao || null,
          ator,
          versoes: [
            {
              numero: 1,
              ator,
              pedido: "Abrir cópia de trabalho do mês gerado",
              tipo: "Cópia da versão gerada",
              em: new Date().toISOString(),
              chave: input.chave,
              pautas: base.pautas,
              mudancas: [],
            },
          ],
        };
        salvar(d);
      }
      return json(d);
    }
    if (!d) return json({ erro: "Abra a cópia de trabalho." }, 404);
    if (d.versoes.some((v) => v.chave === input.chave)) return json(d);
    if (input.versao !== d.versoes.at(-1).numero)
      return json(
        { erro: "A versão mudou. Reabra o pedido antes de alterar." },
        409,
      );
    const v = edicao.aplicar(d, input.pedido, ator, input.chave);
    d.versoes.push(v);
    salvar(d);
    return json(d);
  } catch (e) {
    return json(
      { erro: e instanceof SyntaxError ? "Pedido inválido." : e.message },
      400,
    );
  }
}
