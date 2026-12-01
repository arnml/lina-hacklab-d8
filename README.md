# Lina · Hacklab Glina D-8

O repositório contém dois clientes da mesma demonstração.

- `web/` contém o Next.js responsivo, a API `/api/demo` e a persistência no Postgres.
- `android/` contém o aplicativo Expo para Android. Ele chama a API pública do projeto web.

## Publicar a web na Vercel

Importe este repositório e configure **Root Directory** como `web`. Configure `DATABASE_URL` no projeto Vercel com a conexão do Postgres dedicado. O build usa `npm run build`.

O GitHub Actions executa `npm run db:migrate` a cada push na `main`, usando o segredo `LINA_DATABASE_URL_POOLED`. O workflow também pode ser iniciado manualmente na aba Actions.

## Rodar o Android

Em `android/`, execute `npm ci`. Copie `.env.example` para `.env` e configure `EXPO_PUBLIC_API_URL` com a origem HTTPS da implantação web, sem `/api/demo`. Execute `npm run android` com um dispositivo Android ou emulador. A sessão de demonstração é guardada no armazenamento seguro do telefone e sua retomada pede desbloqueio do dispositivo quando a biometria estiver disponível.

Para usar o Android Studio, abra `android/android/` como projeto Gradle. O código da interface fica em `android/App.js`. O JavaScript é empacotado durante o build com a URL configurada em `android/.env`. Para testar com Metro, rode `npm start` em `android/` e execute o app no Android Studio.

O Pix, o registro de cotas e o resgate continuam simulados. As duas interfaces usam os mesmos estados e pedidos do Postgres.
