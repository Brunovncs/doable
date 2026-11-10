# Changelog

## 0.2.0

- 18 ações novas com MCPs de verdade:
  - Na internet: Pesquisar na internet, Conferir se uma notícia é verdadeira, Notícias sobre um assunto, Resumir um vídeo do YouTube, Vale a pena comprar?, Esta loja é confiável?, Apareceu um erro, e agora?, O que cozinhar com o que tenho e Montar um roteiro de passeio.
  - No Windows: Menos rastreamento no Windows, Tirar programas que vieram com o PC, Check-up de segurança do PC, Deixar o PC melhor para jogos, Posso apagar esta pasta? e Desfazer uma mudança.
  - No dia a dia: Encontrar um arquivo perdido, O que levar na mala e Dá para fazer atividade ao ar livre?
- Busca na internet pelo DuckDuckGo, sem cadastro. É um MCP da comunidade, então o Doable pede permissão antes de instalar.
- "Encontrar um arquivo perdido" usa o servidor oficial de arquivos em modo só leitura: vê nomes, tamanhos e datas, e não consegue mover nem apagar.
- As ações que precisam de um link, de uma pergunta ou de uma cidade agora pedem isso numa caixa logo no começo, também com a IA local.
- A conversa mostra o que o agente está fazendo em português ("Pesquisando na internet") no lugar do nome técnico da ferramenta.
- Documentos e Área de Trabalho são encontrados mesmo quando ficam dentro do OneDrive.
- Três coleções novas: Internet sem medo, Windows em ordem e Para o dia a dia.
- O Doable confere o Node.js antes de rodar um MCP. Se ele falta ou é mais antigo do que o MCP pede, a conversa diz qual versão instalar. "Organizar meus Downloads" e "Encontrar um arquivo perdido" pedem o Node.js 24 ou mais novo.
- A faxina do disco e as outras ações do agenticdisk mostram blocos visuais: o que dá para liberar, o que ocupa o disco e o que a prévia vai mudar.
- As respostas formatam blocos de código, tabelas, citações e separadores, sem crases soltas na tela.
- A conversa fica centralizada e mostra menos detalhe técnico: sem contagem de voltas, tokens ou nomes de ferramentas.
- Mais blocos: telas azuis por mês, serviços que falham ao ligar, antivírus, driver de vídeo desatualizado, privacidade, apps que vieram com o Windows, o que abre com o Windows, "posso apagar esta pasta?" e o histórico de mudanças. Os nomes que o agenticdisk manda em inglês aparecem em português.
- O marketplace mostra primeiro o que mexe no seu computador, depois internet e dia a dia, e por último as ações em demonstração. Saíram as notas e contagens de instalação.
- Previsão do tempo em bloco: um dia por linha, com o tempo, a chuva e a faixa de temperatura da semana.
- Resultados da busca no DuckDuckGo em lista, com o site de cada um. Quando o DuckDuckGo recusa a busca, a conversa avisa em vez de tentar de novo várias vezes.
- A IA local não fica mais presa repetindo a mesma leitura até o limite de voltas: o Doable devolve o resultado anterior e pede a resposta.

## 0.1.1

- Boas-vindas mais simples: assinar o Doable ou conectar o ChatGPT. Os outros jeitos ficam em "Ou conecte o seu próprio agente".
- As ações mostram blocos visuais na conversa: medidores do PC, a divisão do disco, listas e vereditos. Com a IA local, os números são os do seu computador.
- "Ver se minhas senhas vazaram" confere a senha de verdade numa caixa protegida, sem ela sair do computador.
- "Verificar se uma mensagem é golpe" pede a mensagem numa caixa própria.
- A janela não rola mais junto com a barra lateral: só o conteúdo tem barra de rolagem.
- Ícone novo: o D com visto, como uma tecla.
- O Doable agora fica em C:\Program Files\Doable, e as suas configurações continuam na sua pasta de usuário. A instalação antiga, no AppData, sai sozinha.
- Instalador novo: no fim, escolha se o Doable vai para o menu Iniciar e para a área de trabalho, e se abre agora. Reinstalar atualiza no lugar e lembra dessas escolhas.
- Ao desinstalar, escolha entre manter os seus dados ou remover tudo.
- O programa agora se chama Doable.exe (antes app.exe); a atualização troca o arquivo e os atalhos sozinha.
- Os MCPs fecham junto com o Doable mesmo quando ele é encerrado à força, como na hora de atualizar.

## 0.1.0

- IA local de verdade no app desktop com LM Studio ou Ollama: raciocínio, ferramentas e estatísticas visíveis na conversa.
- MCPs públicos instalados e usados de verdade pelo agente (agenticdisk, Filesystem, Fetch, Open-Meteo), sempre com confirmação antes de mudar qualquer coisa.
- Ferramentas nativas de leitura do PC: visão geral, inicialização, telas azuis e travamentos, pastas grandes e rede.
- Atualização automática assinada, com aviso na barra lateral.
- Marketplace, chat e os outros modos de execução continuam simulados.
