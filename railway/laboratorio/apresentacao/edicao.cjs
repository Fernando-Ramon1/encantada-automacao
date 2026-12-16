(function (exports) {
  const numero = (x) => String(x).padStart(2, "0");
  function aplicar(doc, pedido, ator, chave) {
    const ultimo = doc.versoes.at(-1),
      q = pedido.trim(),
      achou = doc.versoes.find((v) => v.chave === chave);
    if (achou) return achou;
    if (q.length < 4 || q.length > 1800)
      throw Error("Descreva o ajuste em até 1.800 caracteres.");
    const comum = {
      numero: ultimo.numero + 1,
      chave,
      ator,
      pedido: q,
      em: new Date().toISOString(),
      pautas: ultimo.pautas,
    };
    if (/^(proponha (uma )?regra|proposta de regra)\s*:/i.test(q)) {
      const texto = q.slice(q.indexOf(":") + 1).trim();
      if (!texto) throw Error("Escreva a orientação que precisa ser avaliada.");
      return {
        ...comum,
        tipo: "Proposta de regra",
        regra: texto,
        estado: "Aguardando parecer humano",
        mudancas: [],
      };
    }
    if (
      !/\b(invert\w*|tro[qc]\w*|inver\w*|permut\w*)/iu.test(q) ||
      !/data/i.test(q)
    )
      throw Error(
        "Nesta demonstração, descreva uma troca de datas ou comece com “Proposta de regra:”. A refação de legenda já executada está em Versões.",
      );
    const datas = [...q.matchAll(/\b(\d{1,2})\/01(?:\/2027)?\b/g)].map(
      (x) => numero(x[1]) + "/01",
    );
    const ids = datas.length
      ? datas.map((d) => ultimo.pautas.find((p) => p.data === d)?.id)
      : [...q.matchAll(/\b(\d{1,2})\b/g)].map((x) => Number(x[1]));
    if (
      ids.length !== 2 ||
      ids[0] === ids[1] ||
      ids.some((n) => !ultimo.pautas.find((p) => p.id === n))
    )
      throw Error(
        "Quais são as duas pautas? Informe os dois números ou as duas datas de janeiro.",
      );
    if (
      !/^(?:por favor[, ]*)?(?:invert[ae]|tro(?:car|ca|que)|inverta|inverter|permute)\s+(?:(?:entre si )?as?\s+)?datas?\s+(?:(?:entre|das?|dos?)\s+)?(?:as?\s+)?(?:pautas?\s+|fichas?\s+)?\d{1,2}(?:\/01(?:\/2027)?)?\s+(?:com|e)\s+(?:as?\s+)?(?:pautas?\s+|fichas?\s+)?\d{1,2}(?:\/01(?:\/2027)?)?[.! ]*$/iu.test(
        q,
      )
    )
      throw Error(
        "Para registrar apenas a troca, use “Troque as datas das pautas 01 e 02”. Outros ajustes precisam de um pedido separado.",
      );
    const [a, b] = ids.map((id) => ultimo.pautas.find((p) => p.id === id)),
      mudancas = [
        { id: a.id, antes: a.data, depois: b.data },
        { id: b.id, antes: b.data, depois: a.data },
      ];
    return {
      ...comum,
      tipo: "Troca de datas",
      mudancas,
      pautas: ultimo.pautas.map((p) => ({
        ...p,
        data: mudancas.find((x) => x.id === p.id)?.depois || p.data,
      })),
    };
  }
  exports.aplicar = aplicar;
})(typeof module === "object" ? module.exports : (globalThis.Edicao = {}));
