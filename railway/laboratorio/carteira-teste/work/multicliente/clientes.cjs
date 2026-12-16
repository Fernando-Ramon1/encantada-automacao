const inventory = require('./catalogo.json');
const evidence = require('./bases-verificadas.json');

module.exports = inventory.filter(client => {
  const receipt = evidence[client.id];
  if (!receipt || !client.dossier || client.workspace !== receipt.workspace) return false;
  return client.dossier === receipt.dossier && client.dossier.endsWith('_' + client.workspace)
    && receipt.path.startsWith(client.dossier + '/TAREFAS/')
    && receipt.path.endsWith('/DADOS_V1.json') && Boolean(receipt.rev);
});
