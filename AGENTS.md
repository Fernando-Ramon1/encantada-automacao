# Guia de leitura para revisão assistida por IA

1. Leia README.md e consulte a implantação do serviço em proveniencia.json. Indique o serviço, caminho, função e versão em cada achado.
2. Comece pela entrada HTTP do serviço relevante. Clientes e pedidos da carteira integrada ao laboratório têm cópias de módulos com nomes semelhantes aos da homologação. Siga os imports a partir da rota efetivamente usada.
3. Para discutir delegação, procure delegar e chamar em railway/laboratorio/motor.mjs. Para discutir aprendizagem, siga propor, decidir e contexto em memoria.mjs. Diferencie o papel descrito na interface do registro concreto de chamada, versão, revisão ou aprovação.
4. Quando avaliar uma correção local, compare ensaios/alteracoes-locais/<caminho> com railway/laboratorio/<caminho> e confira a seção ensaio do manifesto. Um arquivo com publicado igual a null é uma adição local. Testes na árvore local precisam ser identificados como tais.
5. Rode npm test com o comando de instalação do README. Para entender os limites dos resultados, leia as asserções em ferramentas/verificar.mjs e a montagem dos dados em ferramentas/local.mjs. Dados e respostas de teste servem como evidência de funcionamento do código naquele cenário.
6. Ao registrar um achado, inclua a entrada que o reproduz, o efeito observado e a evidência que falta. Identifique inferência real, respostas simuladas e trechos apenas inspecionados. Use somente dados fictícios para reproduzir os casos deste pacote.
