const camposPublicos = ["titulo","gancho","arte","legenda","cta","fala","story1","story2"];
const normalizar = s => String(s || "").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const frases = s => String(s || "").match(/[^.!?\n]+[.!?]*/g)?.map(s=>s.trim()).filter(Boolean) || [];
function autoria(ficha) {
  const problemas = [];
  for (const campo of camposPublicos) {
    const partes = frases(ficha[campo]);
    let ilustracao = false;
    for (const frase of partes) {
      const s = normalizar(frase);
      if (/^(?:imagine|suponha|por exemplo|exemplo de fala|cena hipotetica|fala sugerida)\b/.test(s)) ilustracao = true;
      const passou = /\b(?:percebi|perguntei|presenciei|ouvi|notei|registrei|escrevi|acompanhei|conduzi|atendi|combinei|decidi|encontrei|pedi|observei|senti|passei|fui|tive|eu (?:estava|vi|falei|estive|viemos))\b/.test(s);
      const externa = /\bselma (?:cosso )?(?:disse|criou|contou|fez|explicou|atendeu|presenciou)\b/.test(s);
      if ((!passou && !externa) || (ilustracao && !externa) || /^(?:pergunte a si|pergunte-se|voce pode dizer|uma resposta possivel)\b/.test(s)) continue;
      const e = ficha.evidencia || {};
      if (e.autoriaConfirmada === "Selma Cosso" && String(e.trecho || "").includes(frase)) continue;
      problemas.push({tipo:"relato sem autoria comprovada",campo,trecho:frase,motivo:"O texto atribui uma experiência à narradora ou a Selma. A fonte vinculada não confirma essa autoria."});
    }
  }
  return problemas;
}
function sugestaoSemAfirmacao(trecho) {
  const partes = frases(trecho).map(normalizar);
  return partes.length > 0 && partes.every(s=>{
    if (/\b(?:porque|pois|prova|garante|significa|demonstra|revela|indica|resultado|causa|vai fazer|vai melhorar|sempre|funcionou|disse|fez|decidiu|mostra que)\b/.test(s)) return false;
    return /^(?:voce gostaria de (?:conversar|retomar|falar|combinar)|(?:podemos|vamos) (?:conversar|retomar|combinar)|que tal (?:conversar|retomar|combinar))\b/.test(s) && s.endsWith("?") ||
      /^(?:a proposta|a sugestao|o convite) nao precisa ser (?:aceit[ao]|respondid[ao])(?: (?:agora|imediatamente|hoje))?[.!]?$/.test(s) ||
      /^(?:a decisao|a proposta|a sugestao|a ideia) e (?:apenas |so )?(?:comecar|abrir|retomar|propor|marcar|adiar) (?:a |uma |outra )?conversa(?: com clareza| depois| mais tarde)?[.!]?$/.test(s);
  });
}
function registroLiteral(f) {
  return ["cta","titulo","legenda","gancho","arte","fala"].flatMap(k=>frases(f[k])).find(frase=>{
    const s=normalizar(frase);
    return /\b(?:anot\w*|registr\w*|escrev\w*|escrit\w*|copi\w*|transcrev\w*)\b/.test(s) &&
      /palavras (?:exatas|que)|(?:o |tudo |aquilo )?que (?:foi (?:dito|falado)|ouviu|escutou)|(?:o |um )?trecho (?:literal|da .*reuniao)|falas? (?:exatas?|literais?)|exatamente (?:a fala|as palavras)/.test(s);
  });
}
module.exports={autoria,sugestaoSemAfirmacao,registroLiteral,camposPublicos};
