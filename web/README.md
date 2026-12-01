# Lina · Hacklab Glina D-8

Este diretório é a raiz do projeto Next.js na Vercel. Configure **Root Directory** como `web` ao importar o repositório.

Demo responsiva do fluxo da Luiza Moya, com estado persistente no Neon. Login, Pix, registro de cotas e resgate são simulados. O Postgres guarda o histórico da sessão e determina o saldo.

## Rodar

1. Instale as dependências com `npm ci`.
2. Configure `DATABASE_URL` em `.env.local` ou `.env` com a conexão do banco dedicado à Lina.
3. Prepare a tabela com `npm run db:migrate`.
4. Rode `npm run build` e `npm start -- --port 3108`.
5. Em outro terminal, rode `npm run test:e2e`.

Na demo, simule o pagamento e deixe o registro pendente para conferir a retomada pela carteira. Após consultar o registro, o recibo abre e o saldo é atualizado.

Escopo e critérios. [Catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22)
