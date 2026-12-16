function medidas(texto){
 const encontrados=String(texto||'').matchAll(/(?<![\p{L}\d.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)*)(?:\s+(mil|milhão|milhões)(?:\s+de)?)?\s*(m[²³]|m[23]\b|metros?\s+(?:quadrados?|cúbicos?)\b|k\b|kelvins?\b|%|lm\b|w\b|mm\b|cm\b|kg\b|kW\b|MPa\b)/giu);
 return Array.from(encontrados,m=>{
  const unidade=m[3].toLowerCase().replace(/^metros?\s+quadrados?$|^m2$/,'m²').replace(/^metros?\s+cúbicos?$|^m3$/,'m³').replace(/^kelvins?$/,'k');
  const [inteiro,decimal='']=m[1].replace(/[ \u00a0\u202f]/gu,'').replace(/\.(?=\d{3}(?:\.|,|$))/g,'').replace(',','.').split('.');
  const casas=m[2]?(/^mil$/iu.test(m[2])?3:6):0;
  const parteInteira=(inteiro+decimal.padEnd(casas,'0').slice(0,casas)).replace(/^0+(?=\d)/u,'');
  const fracao=decimal.slice(casas).replace(/0+$/u,'');
  const numero=fracao?parteInteira+'.'+fracao:parteInteira;
  return {texto:m[0],chave:numero+' '+unidade};
 });
}
module.exports={medidas};
