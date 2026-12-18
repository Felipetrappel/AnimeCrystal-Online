# Anime Crystal Online

Servidor de salas privadas para o APK Clássico 21. Só os comandos, os números dos personagens, o mapa e o código da sala passam pelo servidor. Sem conta, banco de progresso ou chave administrativa.

## Publicação pelo celular

1. Coloque worker.mjs e wrangler.jsonc na raiz do repositório AnimeCrystal-Online do GitHub.
2. Na Cloudflare, abra Workers & Pages e crie um Worker importando esse repositório. Use o nome animecrystal-online e a branch main.
3. Deixe o comando de build vazio e use `npx wrangler deploy` para publicar. A primeira publicação cria o Durable Object Duel com suporte a SQLite. Confira o plano e os limites de uso antes de liberar o endereço.
4. Abra o endereço HTTPS workers.dev do Worker. Verifique se a resposta contém "protocol" com valor 21.
5. No jogo, abra X1 Online e Configurar servidor. Cole o endereço completo. Ambos os participantes precisam de internet e do mesmo servidor.
6. Escolha o mapa e toque em Criar X1. Compartilhe o código de dez caracteres com o rival. Ele deve tocar em Entrar com código em até três minutos.

## Regras

Um round de 90 segundos com atributos básicos, ataques, transformação e defesa. Sem itens, técnicas extras, missões ou classificação. Sair, pausar ou perder a conexão encerra a partida. O criador escolhe o mapa. A sala não persiste após desconexão.

O servidor combina os comandos dos dois jogadores a cada 40 ms. O combate é simulado pelos aparelhos. Use para partidas amistosas. Não há validação de identidade nem classificação competitiva. Uma conexão lenta pode atrasar os dois jogadores. O endereço é público e pode consumir a cota de Workers e Durable Objects. Restrinja o acesso se necessário.

Não envie arquivos de assinatura, credenciais ou o painel administrativo ao repositório.
