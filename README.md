# Lina · Hacklab Glina D-8

O repositório contém dois clientes da mesma demonstração.

- `web/` contém o Next.js responsivo, a API `/api/demo` e a persistência no Postgres.
- `android/` contém o aplicativo Expo para Android. Ele chama a API pública do projeto web.

## Publicar a web na Vercel

Importe este repositório e configure **Root Directory** como `web`. Configure `DATABASE_URL` no projeto Vercel com a conexão do Postgres dedicado. Execute `npm run db:migrate` em `web/` com a mesma conexão antes da primeira demonstração. O build usa `npm run build`.

## Rodar o Android

Em `android/`, execute `npm ci`. Configure `EXPO_PUBLIC_API_URL` com a origem HTTPS da implantação web, sem `/api/demo`. Execute `npm run android` com um dispositivo Android ou emulador. A sessão de demonstração é guardada no armazenamento seguro do telefone e sua retomada pede desbloqueio do dispositivo quando a biometria estiver disponível.

O Pix, o registro de cotas e o resgate continuam simulados. As duas interfaces usam os mesmos estados e pedidos do Postgres.
