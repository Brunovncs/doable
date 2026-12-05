# Changelog

## 0.4.0

- O Doable agora se chama OpenDoo. O ícone continua o mesmo. A atualização tira o Doable instalado e traz junto o histórico, as configurações, as ferramentas instaladas e as chaves de API. Códigos de coleção gerados antes continuam valendo.
- O app e o instalador existem em inglês, português e espanhol. O instalador começa pela escolha do idioma, e o app abre nele.
- O tema escuro é o padrão.
- O código é aberto, sob a licença MIT.

## 0.3.0

- Nada é simulado. As ações de demonstração agora rodam de verdade, com ferramentas próprias do OpenDoo para PC, rede, arquivos, documentos, impressoras, links e lembretes. Os MCPs fictícios saíram do catálogo.
- Nova ação "Conferir os drivers": mostra os aparelhos com problema, os drivers esquecidos de programas desinstalados e a idade dos drivers de vídeo, rede, áudio e Bluetooth. Para os antigos, procura a versão no site do fabricante.
- OpenRouter de verdade: entrar com a conta, ver o crédito, escolher o modelo e definir um limite de gasto por mês. As chaves de API (Anthropic, OpenAI, Google) também funcionam, guardadas no Gerenciador de Credenciais do Windows.
- A loja ganhou a seção "Recomendadas", com as ações mais úteis no dia a dia.
- Coleções são compartilhadas por um código: quem recebe cola em "Importar coleção".
- O menu de uso da sua IA abre no app (antes falhava por falta de permissão).
- Erros vindos dos agentes e MCPs escondem chaves e tokens antes de aparecer na tela.
- Aberto no navegador, o OpenDoo avisa que precisa do app.
- Confirmar uma lista de mudanças libera só o que está nela. Antes, um "sim" deixava o agente fazer qualquer coisa pelo resto da conversa. No Codex o modo só de leitura nunca é desligado, e o Claude Code não ganha mais PowerShell e gravação de arquivos por tabela.
- Novo "Permitir os próximos pedidos iguais nesta conversa": organizar 200 arquivos não pede mais 200 confirmações. "Permitir tudo" agora vale até o fim da conversa, e não só até a próxima mensagem.
- Os agentes instalados perguntam antes de abrir páginas e antes de ler pastas com senhas e chaves (.ssh, credenciais, dados dos navegadores). Ferramentas da comunidade pedem permissão também nos agentes.
- "Conferir um link" não visita mais o site: analisa o endereço, letras trocadas, encurtadores e a idade do domínio. Visitar virou um passo separado, com confirmação e sem acesso à rede de casa.
- Copiar arquivos pula pastas privadas e nunca grava na pasta Inicializar do Windows nem em pastas do sistema. Uma cópia grande não trava mais as outras ferramentas.
- Arquivos do OneDrive que estão só na nuvem voltam a aparecer nas buscas e nos duplicados, sem serem baixados.
- Planilhas e extratos trazem os totais calculados sobre todas as linhas, e a IA não soma mais à mão um trecho cortado.
- A confirmação da faxina do disco aparece em português, e só vale a prévia que o próprio OpenDoo gerou.
- 10 ações novas: Este boleto é verdadeiro?, A operadora entrega o que eu pago?, Entender um contrato, O que é este programa?, Meu PC aguenta este jogo?, Lembrar de IPVA, CNH e licenciamento, Backup antes de formatar, Assinaturas que estou pagando, Alerta de temporal e Conferir um link antes de clicar.
- "Wi-Fi lento" mede o sinal, a faixa e o canal de verdade. "Meu PC aguenta?" lê a placa de vídeo.
- As ações recomendadas e as que já vêm na biblioteca rodam sem instalar nada. As que precisam do Node.js avisam isso na página da ação.
- A faxina do disco diz com clareza o que é apagado de vez e pergunta antes de mexer na Lixeira, em Downloads e no windows.old.
- Erros aparecem em português simples, sem código.
- Um dado salvo com defeito não apaga mais favoritos, coleções e histórico: o resto é mantido e uma cópia de segurança é guardada. Com o armazenamento cheio, as conversas antigas são enxugadas em vez de pararem de ser salvas.
- A conversa não puxa mais a tela para baixo quando você subiu para ler. O app ficou mais leve enquanto a IA escreve.
- "Recomeçar do zero" também apaga as chaves de API do Gerenciador de Credenciais.
- Com o teto de gasto do OpenRouter, a conversa para assim que o teto é atingido.
- As fontes vêm junto com o app, sem chamar o Google a cada abertura.
- Um erro numa tela mostra uma página para recarregar, em vez de deixar a janela branca.

## 0.2.0

- 18 ações novas com MCPs de verdade:
  - Na internet: Pesquisar na internet, Conferir se uma notícia é verdadeira, Notícias sobre um assunto, Resumir um vídeo do YouTube, Vale a pena comprar?, Esta loja é confiável?, Apareceu um erro, e agora?, O que cozinhar com o que tenho e Montar um roteiro de passeio.
  - No Windows: Menos rastreamento no Windows, Tirar programas que vieram com o PC, Check-up de segurança do PC, Deixar o PC melhor para jogos, Posso apagar esta pasta? e Desfazer uma mudança.
  - No dia a dia: Encontrar um arquivo perdido, O que levar na mala e Dá para fazer atividade ao ar livre?
- Busca na internet pelo DuckDuckGo, sem cadastro. É um MCP da comunidade, então o OpenDoo pede permissão antes de instalar.
- "Encontrar um arquivo perdido" usa o servidor oficial de arquivos em modo só leitura: vê nomes, tamanhos e datas, e não consegue mover nem apagar.
- As ações que precisam de um link, de uma pergunta ou de uma cidade agora pedem isso numa caixa logo no começo, também com a IA local.
- A conversa mostra o que o agente está fazendo em português ("Pesquisando na internet") no lugar do nome técnico da ferramenta.
- Documentos e Área de Trabalho são encontrados mesmo quando ficam dentro do OneDrive.
- Três coleções novas: Internet sem medo, Windows em ordem e Para o dia a dia.
- O OpenDoo confere o Node.js antes de rodar um MCP. Se ele falta ou é mais antigo do que o MCP pede, a conversa diz qual versão instalar. "Organizar meus Downloads" e "Encontrar um arquivo perdido" pedem o Node.js 24 ou mais novo.
- A faxina do disco e as outras ações do agenticdisk mostram blocos visuais: o que dá para liberar, o que ocupa o disco e o que a prévia vai mudar.
- As respostas formatam blocos de código, tabelas, citações e separadores, sem crases soltas na tela.
- A conversa fica centralizada e mostra menos detalhe técnico: sem contagem de voltas, tokens ou nomes de ferramentas.
- Mais blocos: telas azuis por mês, serviços que falham ao ligar, antivírus, driver de vídeo desatualizado, privacidade, apps que vieram com o Windows, o que abre com o Windows, "posso apagar esta pasta?" e o histórico de mudanças. Os nomes que o agenticdisk manda em inglês aparecem em português.
- O marketplace mostra primeiro o que mexe no seu computador, depois internet e dia a dia, e por último as ações em demonstração. Saíram as notas e contagens de instalação.
- Previsão do tempo em bloco: um dia por linha, com o tempo, a chuva e a faixa de temperatura da semana.
- Resultados da busca no DuckDuckGo em lista, com o site de cada um. Quando o DuckDuckGo recusa a busca, a conversa avisa em vez de tentar de novo várias vezes.
- A IA local não fica mais presa repetindo a mesma leitura até o limite de voltas: o OpenDoo devolve o resultado anterior e pede a resposta.

## 0.1.1

- Boas-vindas mais simples: assinar o OpenDoo ou conectar o ChatGPT. Os outros jeitos ficam em "Ou conecte o seu próprio agente".
- As ações mostram blocos visuais na conversa: medidores do PC, a divisão do disco, listas e vereditos. Com a IA local, os números são os do seu computador.
- "Ver se minhas senhas vazaram" confere a senha de verdade numa caixa protegida, sem ela sair do computador.
- "Verificar se uma mensagem é golpe" pede a mensagem numa caixa própria.
- A janela não rola mais junto com a barra lateral: só o conteúdo tem barra de rolagem.
- Ícone novo: o D com visto, como uma tecla.
- O OpenDoo agora fica em C:\Program Files\OpenDoo, e as suas configurações continuam na sua pasta de usuário. A instalação antiga, no AppData, sai sozinha.
- Instalador novo: no fim, escolha se o OpenDoo vai para o menu Iniciar e para a área de trabalho, e se abre agora. Reinstalar atualiza no lugar e lembra dessas escolhas.
- Ao desinstalar, escolha entre manter os seus dados ou remover tudo.
- O programa agora se chama OpenDoo.exe (antes app.exe); a atualização troca o arquivo e os atalhos sozinha.
- Os MCPs fecham junto com o OpenDoo mesmo quando ele é encerrado à força, como na hora de atualizar.

## 0.1.0

- IA local de verdade no app desktop com LM Studio ou Ollama: raciocínio, ferramentas e estatísticas visíveis na conversa.
- MCPs públicos instalados e usados de verdade pelo agente (agenticdisk, Filesystem, Fetch, Open-Meteo), sempre com confirmação antes de mudar qualquer coisa.
- Ferramentas nativas de leitura do PC: visão geral, inicialização, telas azuis e travamentos, pastas grandes e rede.
- Atualização automática assinada, com aviso na barra lateral.
- Marketplace, chat e os outros modos de execução continuam simulados.
