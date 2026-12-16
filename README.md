# Encantada | Entrega interna de engenharia
[Escolha a IA para executar pedidos](PROVEDORES.md) · OpenCode, Codex, GGUF local ou outro executor. Depois da instalação, use `npm run ensaio` para conferir as três etapas com um briefing fictício.

**16 de dezembro de 2026 · Revisão de código e execução local**

O projeto organiza pedidos de conteúdo por cliente e mantém o histórico de delegação, produção, revisão e decisão humana. Para começar, rode os comandos abaixo. Depois siga um pedido no laboratório e compare as decisões da gerência nos testes.

| Quero verificar | Onde olhar |
|---|---|
| Como os agentes dividem o trabalho | Abra o laboratório com `npm start` e consulte `railway/laboratorio/motor.mjs` |
| Como evitar pedidos duplicados | Veja o envio repetido em `ferramentas/verificar.mjs` e o registro no caderno |
| Como uma sugestão vira memória | Siga `propor`, `decidir` e `contexto` em `railway/laboratorio/memoria.mjs` |
| Como a revisão trata uma fonte ausente | Consulte os testes e o guia em [ensaios/revisao](ensaios/revisao/README.md) |

Os três serviços são cópias preparadas para inspeção a partir das versões identificadas em `proveniencia.json`. O material de dezembro em `ensaios/revisao` é experimental e está separado do que abre com `npm start`. O arquivo `SHA256.json` cobre o conteúdo desta edição, exceto o próprio manifesto.


Este pacote permite a um desenvolvedor ou a uma IA examinar o piloto privado e rodar seus três serviços em uma máquina local. Comece pelo **laboratório** para entender o trabalho dos agentes. Use o **caderno** para acompanhar um pedido da entrada até a fila. O exemplo local é a Oficina Horizonte, uma oficina de cerâmica fictícia.

## Rodar em uma cópia limpa

Extraia o ZIP em uma pasta gravável. Abra o terminal no diretório deste README. Use **Node.js 24.x de 64 bits** e o npm que o acompanha. A primeira instalação precisa de internet para baixar as dependências públicas do arquivo de lock. A execução abaixo foi testada no Windows.

```powershell
node --version
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm start
```

No terminal aparecem a URL em 127.0.0.1, o usuário e uma senha temporária. Abra a URL para ver **Quem faz o quê**. Clique em Marketing e em Redação para explorar a interface. Um histórico vazio é esperado em uma sessão nova. Ctrl+C encerra o servidor. Cada inicialização cria uma nova pasta em `.local/` com dados e log próprios. Para abrir as outras interfaces, execute individualmente:

```powershell
npm start -- carteira-homologacao
npm start -- caderno
```

## O que está em cada pasta

| Diretório | Origem e finalidade | Comece por |
|---|---|---|
| railway/laboratorio | Código encontrado no serviço privado que exibe os agentes, as etapas e as revisões. Há rotas de demonstração dentro da própria versão instalada. | servidor.mjs, depois pedidos-trabalho.mjs |
| railway/carteira-homologacao | Serviço de homologação da carteira de clientes. Recebe pedidos e reúne os módulos de planejamento e redação multicliente. | gateway.cjs |
| railway/caderno | Piloto original de cliente único. Registra pedidos, eventos e fila de execução. | service.cjs e studio.js |
| ensaios/alteracoes-locais | Arquivos locais selecionados do laboratório cujo conteúdo difere do instalado, inclusive correções em desenvolvimento. A estrutura dos caminhos corresponde a railway/laboratorio. | Procure o caminho correspondente em proveniencia.json |
| ferramentas | Inicializador, geração de dados fictícios e testes da entrega. | local.mjs e verificar.mjs |

**Como saber qual versão você está lendo.** O manifesto [proveniencia.json](proveniencia.json) identifica cada implantação consultada e registra o SHA-256 do arquivo no contêiner e no pacote. O campo `tratamento` indica as substituições para distribuição privada. Na seção `ensaio`, cada caminho tem o hash local e o hash da versão instalada quando ela existe. O comando de início usa somente a árvore `railway`. O conjunto representa o código de aplicação distribuído dos três serviços na data da conferência, 16/12/2026. A extração dos contêineres não inclui histórico Git, configuração da conta Railway, volumes nem a infraestrutura independente de coleta.

## Como os agentes trabalham

1. **Entrada.** A equipe escolhe o cliente e envia um pedido. No laboratório, siga a rota em [servidor.mjs](railway/laboratorio/servidor.mjs) até [pedidos-trabalho.mjs](railway/laboratorio/pedidos-trabalho.mjs). O tipo de demanda determina o caminho executado. Para a carteira integrada, procure a montagem do pedido em [pedido-trabalho.cjs](railway/laboratorio/carteira-teste/pedido-trabalho.cjs).
2. **Delegação.** Cada Maestro usa as regras gerais e a aba da própria área em [regras.json](railway/laboratorio/regras.json). [maestros.mjs](railway/laboratorio/maestros.mjs) monta essa política. [motor.mjs](railway/laboratorio/motor.mjs) monta chamadas ao modelo e registra o papel, o modelo e o uso. As cinco áreas são Marketing, Audiovisual, Criação, Performance e Processos.
3. **Execução e revisão.** No editorial, Redação produz o texto e a Gerência confronta a entrega com o pedido. Para avaliar uma refação, identifique a versão lida, a decisão registrada e, quando houver devolução, a próxima versão e o novo parecer. A página de organograma descreve responsabilidades. A trilha de cada pedido mostra quais papéis participaram de fato. O motor escolhe o modelo conforme o papel e a rota.
4. **Aprendizado.** [memoria.mjs](railway/laboratorio/memoria.mjs) preserva proposta e decisão, filtra o contexto por escopo e papel e mantém as regras dos Maestros fixas. [aprendizados-redacao.mjs](railway/laboratorio/aprendizados-redacao.mjs) e [atividade-do-agente.mjs](railway/laboratorio/atividade-do-agente.mjs) ajudam a rastrear a proposta, sua confirmação e o uso em pedidos seguintes.
5. **Supervisão.** Nando acompanha passagens, problemas e consumo em [observador.mjs](railway/laboratorio/observador.mjs). A conferência humana tem seu próprio módulo, [conferencia-humana.mjs](railway/laboratorio/conferencia-humana.mjs). Ao avaliar uma entrega, diferencie o parecer do gerente da confirmação de uma pessoa.

## O que os testes demonstram

| Verificação | Evidência produzida |
|---|---|
| Integridade | Compara os arquivos distribuídos dos serviços e dos ensaios com os hashes do manifesto. |
| Servidores | Sobe os três serviços em processos distintos. Confere a exigência de autenticação e a resposta com o login temporário. |
| Pedido | Envia duas vezes o mesmo cadastro fictício ao endpoint do caderno. Confere um evento de pedido e um item na fila. |
| Carteira e agentes | Consulta o cliente fictício via HTTP e confere a presença das cinco áreas e de Nando na página do laboratório. |
| Memória | Propõe e confirma uma hipótese em SQLite. Confere seu uso por Redação no cliente certo e o isolamento para outro cliente e para o Maestro. O texto proposto pela IA é simulado neste teste determinístico. |
| Ensaio de decisão | Exercita a revisão local com uma exigência omitida e com um parecer que encaminha a entrega. |

Para experimentar uma **inferência real opcional**, obtenha o arquivo Qwen3-4B-Instruct-2507-Q4_K_M.gguf da [revisão fixada do modelo](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9). O script verifica o hash, usa CPU e adapta o caminho do peso na cópia temporária do laboratório.

```powershell
$env:ENCANTADA_MODELO = 'D:\modelos\Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
node ferramentas/inferencia.mjs
```

Esse ensaio chama Maestro, Redação e Gerência com um briefing fictício e verifica a trilha das três chamadas. A qualidade editorial e o fluxo completo pela tela da equipe precisam de avaliação própria. Os testes básicos funcionam sem o peso e sem conta Railway.

## O que fica fora da entrega

O acervo dos clientes, conversas, arquivos de arte reais, bases operacionais, contas, senhas e pesos de modelos ficam fora do pacote. Algumas rotas, textos e nomes de arquivos do código original mencionam clientes e exemplos históricos. Distribua o arquivo apenas no contexto interno autorizado. O inicializador cria as entradas mínimas para exploração local. Pesquisa ao vivo em Dropbox, Read.ai, Reportei e eKyte, publicação externa e recuperação do estado das contas reais dependem da infraestrutura privada. Este pacote serve à revisão de código e ao ensaio local. Para uma análise por IA, consulte também [AGENTS.md](AGENTS.md).
