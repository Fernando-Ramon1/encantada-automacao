const lingua = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
function avaliarTitulos(agenda) {
  const itens = Object.values(agenda),
    titulos = itens.map((v) => v.titulo.trim()),
    questoes = titulos.filter((t) => t.endsWith("?")).length;
  const inicio = new Map();
  for (const t of titulos) {
    const k = lingua(t).split(/\s+/).slice(0, 2).join(" ");
    inicio.set(k, (inicio.get(k) || 0) + 1);
  }
  const alertas = [];
  if (questoes > 6)
    alertas.push(
      questoes + " de " + titulos.length + " títulos são perguntas.",
    );
  for (const [s, n] of inicio)
    if (n >= 3) alertas.push(n + " títulos começam com “" + s + "”.");
  const reunioes = itens.filter((v) =>
    /reuni[aãõo]|reuniõ/i.test(v.titulo + " " + v.intencao),
  ).length;
  if (reunioes > 4)
    alertas.push(
      reunioes + " fichas voltam à reunião na descrição da proposta.",
    );
  return alertas;
}
module.exports = { avaliarTitulos };
