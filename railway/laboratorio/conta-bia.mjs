import {createHash,timingSafeEqual} from "node:crypto";
function autenticar(cabecalho,verificador,usuario){
 if(!/^[a-f\d]{64}$/i.test(verificador||"") || !cabecalho?.startsWith("Basic "))return false;
 const bytes=Buffer.from(cabecalho.slice(6),"base64");
 const prefixo=Buffer.from(usuario+':');
 if(!bytes.subarray(0,prefixo.length).equals(prefixo))return false;
 return timingSafeEqual(createHash("sha256").update(bytes).digest(),Buffer.from(verificador,"hex"));
}
export const autenticarBia=(cabecalho,verificador)=>autenticar(cabecalho,verificador,'bia');
export function pessoaDaEquipe(cabecalho,config){
 if(autenticarBia(cabecalho,config.BIA_AUTH_HASH?.trim()))return 'Bia';
 if(autenticar(cabecalho,config.LAB_ALINE_AUTH_HASH?.trim(),'aline'))return 'Aline';
 return null;
}
