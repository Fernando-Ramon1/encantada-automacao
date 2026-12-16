const programado=/\b(?:participará(?:o)?|participarão|estará(?:o)?|estarão|acontecer[áã]|marcar[áã] presença|vamos participar|estaremos presentes|está presente|(?:neste|este|deste) ano|(?:nesta|esta|desta) edição|vai participar|irá participar)(?![\p{L}\p{N}])/iu;
const evento=/\b(?:feira|fesqua|feipat|congresso|festival|simpósio|conferência|evento|exposição)\b/iu;
function conferir(item,packet,pedido){
 const documentos=packet.dropbox?.sources||[],mes=packet.month;
 if(!mes)return;
 let revisar=false;
 for(const c of item.conferencia||[]){
  if(c.claim?.trim().endsWith('?')&&/^(?:a |o |os |as )?[\p{L}\s-]+(?:está|estão|estará|estarão|participará|participarão)(?=\s|[?!])/iu.test(c.claim.trim()))continue;
  if(c.status!=='sustentada'||!programado.test(c.claim)||!evento.test(c.claim))continue;
  const ref=/^D(\d+)$/.exec(c.id||'');
  if(!ref)continue;
  const fonte=documentos[Number(ref[1])-1];
  if(!fonte?.date||fonte.date.slice(0,7)>=mes)continue;
  const ano=mes.slice(0,4);
  const intencao=/(?:podemos|pretende|pretendemos|possibilidade|intenção|a confirmar|aguardando confirmação)/iu.test(c.quote||'');
  if((c.quote||'').includes(ano)&&!intencao&&!/(?:tbt|relemb|record)/iu.test(c.quote))continue;
  c.parecerAnterior={...c};delete c.id;delete c.quote;
  c.status='pendente';c.justificativa='A tarefa anterior registra uma intenção. Falta uma fonte que confirme a edição para o período da nova peça.';revisar=true;
 }
 if(revisar){item.estado='Revisão necessária';item.pendencias=[item.pendencias,'Confirmar a edição e a participação antes de anunciar ao público.'].filter(Boolean).join(' ');item.fontes=[...new Set(item.conferencia.filter(c=>c.status==='sustentada'&&c.id).map(c=>c.id))]}
}
module.exports={conferir};
