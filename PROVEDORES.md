# Escolha da IA no ambiente local

Use Node 24 e siga a instalação do README. Abra o terminal na raiz do repositório. As variáveis valem para a sessão atual. Reinicie o serviço depois de trocar de modelo. O laboratório e a carteira usam a seleção da sessão. O caderno continua registrando pedidos em fila.

## OpenCode

Instale o CLI e autentique o provedor na sua própria conta. Confira os nomes disponíveis com `opencode models`. No PowerShell, execute

```powershell
$env:ENCANTADA_IA = "opencode"
$env:ENCANTADA_IA_MODELO = Read-Host "Cole o identificador provedor/modelo"
npm run ensaio
npm start
```

Se o comando estiver disponível apenas como arquivo .cmd ou .ps1, defina `ENCANTADA_IA_BIN` com o caminho absoluto do executável nativo opencode.exe. O adaptador usa `run --format json` com a entrada pelo stdin, solicita permissões de ferramentas negadas e compartilhamento desativado. O teste opcional `npm run test:opencode` usa o CLI com uma resposta de controle em loopback. Ele dispensa uma conta de modelo. Validado com OpenCode 1.19.6 no Windows.

## Codex

Em outro terminal com o CLI autenticado por ChatGPT, defina `$env:ENCANTADA_IA="codex"`. Execute `npm run ensaio` e depois `npm start`. A seleção de modelo é opcional. Sem ela, a trilha identifica o padrão do executor. O adaptador solicita modo de leitura e login ChatGPT. As chaves OPENAI_API_KEY e CODEX_API_KEY são removidas do ambiente do subprocesso.

## GGUF local

Sem configuração externa, o modo padrão é local. Defina `ENCANTADA_MODELO` conforme o README para carregar o arquivo nos serviços. O ensaio verifica o hash do peso de referência. Sem pesos é possível explorar a interface e rodar os testes básicos. Nenhum provedor externo é selecionado automaticamente em caso de erro.

## Outro executor

Defina `ENCANTADA_IA=comando` e `ENCANTADA_IA_BIN` com o caminho absoluto de um executável de confiança ou módulo .mjs. O processo recebe um objeto JSON por stdin com system, prompt, modelo e, quando disponíveis, schema, papel e area. Escreva apenas um objeto em stdout com resposta e, opcionalmente, entrada e saida em tokens. Exemplo de retorno para um pedido com o campo texto

```json
{"resposta":{"texto":"Visite a oficina."},"entrada":100,"saida":6}
```

Sem schema, devolva uma string no campo resposta. O adaptador valida a estrutura com Ajv. O processo tem limite de 180 segundos por chamada. Se o provedor não informar tokens, a medição pode ficar nula. Uma resposta válida ainda precisa de revisão editorial.

## Alcance

O ensaio usa a Oficina Horizonte fictícia e chama Maestro, Redação e Gerência. A integração é aplicada na cópia de execução por ferramentas/integrar-ia.mjs. Os arquivos históricos em railway ficam preservados. A configuração não provisiona conectores, contas de clientes ou publicação. Um provedor externo recebe o contexto da chamada e pode cobrar conforme a conta escolhida. Use o exemplo local para começar e mantenha credenciais fora do repositório.
