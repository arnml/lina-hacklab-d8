# Lina · Hacklab Glina D-8

O repositório contém dois clientes da mesma demonstração.

- `web/` contém o Next.js responsivo, a API `/api/demo` e a persistência no Postgres.
- `mobile/` contém o aplicativo Expo para Android. Ele chama a API pública do projeto web.

## Publicar a web na Vercel

Importe este repositório e configure **Root Directory** como `web`. Configure `DATABASE_URL` no projeto Vercel com a conexão do Postgres dedicado. O build usa `npm run build`.

O GitHub Actions executa `npm run db:migrate` a cada push na `main`, usando o segredo `LINA_DATABASE_URL_POOLED`. O workflow também pode ser iniciado manualmente na aba Actions.

## Instalar no telefone

Baixe o [APK mais recente da Lina](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra o arquivo no Android. O workflow `Build Android APK` cria um novo download a cada alteração em `mobile/` na branch `main` e também pode ser iniciado na aba Actions. O APK usa `https://linahacklabd8.vercel.app` como origem da API.

## Desenvolver no Android Studio

Em `mobile/`, execute `npm ci` e copie `.env.example` para `.env`. Abra `mobile/android/` como projeto Gradle no Android Studio. O código da interface fica em `mobile/App.js`. Para testar com Metro, rode `npm start` em `mobile/` e execute o app no Android Studio. A sessão de demonstração fica no armazenamento seguro do telefone e sua retomada pede desbloqueio quando a biometria estiver disponível.

O Pix, o registro de cotas e o resgate continuam simulados. As duas interfaces usam os mesmos estados e pedidos do Postgres.
