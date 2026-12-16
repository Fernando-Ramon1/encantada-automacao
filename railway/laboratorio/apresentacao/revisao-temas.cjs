const normal = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function sinais(agenda) {
  const fs = Object.values(agenda),
    alertas = [],
    trigramas = new Map(),
    inicios = new Map();
  for (const f of fs) {
    const palavras = normal(f.titulo).split(" ");
    inicios.set(palavras[0], (inicios.get(palavras[0]) || 0) + 1);
    const exclusivos = new Set();
    for (let i = 0; i < palavras.length - 2; i++)
      exclusivos.add(palavras.slice(i, i + 3).join(" "));
    for (const t of exclusivos) trigramas.set(t, (trigramas.get(t) || 0) + 1);
  }
  for (const [t, n] of trigramas)
    if (n >= 3) alertas.push(n + " títulos repetem “" + t + "”.");
  for (const [t, n] of inicios)
    if (n >= 4 && !["a", "o", "os", "as", "um", "uma"].includes(t))
      alertas.push(n + " títulos abrem com “" + t + "”.");
  const inferidos = fs.filter((f) =>
    /corpo (?:j[aá] )?(?:decid|diz|revela)|decis[aã]o est[aá] feita|antes d[ao] (?:palavra|cérebro)|mente (?:j[aá] )?decid/i.test(
      f.titulo,
    ),
  );
  if (inferidos.length)
    alertas.push(
      "Rever inferência de decisão pelo gesto em " +
        inferidos.map((f) => f.titulo).join(" / "),
    );
  return alertas;
}
module.exports = { sinais };
