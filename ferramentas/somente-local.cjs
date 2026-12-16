// O servidor original também atende em interfaces públicas. O modo de demonstração
// restringe a escuta ao computador do revisor, inclusive com uma porta automática.
const net = require('node:net');
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function(porta, ...args) {
  if (!/^\d+$/.test(String(porta))) throw Error('Use uma porta TCP no ensaio.');
  const callback = args.find(arg => typeof arg === 'function');
  return listen.call(this, Number(porta), '127.0.0.1', ...(callback ? [callback] : []));
};
