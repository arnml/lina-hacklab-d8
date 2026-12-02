# Lina · Hacklab Glina D-8

O repositório contém dois clientes da mesma demonstração.

- `web/` contém o Next.js responsivo, a API `/api/demo` e a persistência no Postgres.
- `android/` contém o aplicativo Android nativo em Kotlin e Jetpack Compose. Ele chama a API pública do projeto web.

## Publicar a web na Vercel

Importe este repositório e configure **Root Directory** como `web`. Configure `DATABASE_URL` no projeto Vercel com a conexão do Postgres dedicado. O build usa `npm run build`.

O GitHub Actions executa `npm run db:migrate` a cada push na `main`, usando o segredo `LINA_DATABASE_URL_POOLED`. O workflow também pode ser iniciado manualmente na aba Actions.

## Instalar no telefone

Baixe o [APK mais recente da Lina](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra o arquivo no Android. O workflow `Build Android APK` cria um novo download a cada alteração em `android/` na branch `main` e também pode ser iniciado na aba Actions. O APK usa `https://linahacklabd8.vercel.app` como origem da API.

## Desenvolver no Android Studio

Abra `android/` diretamente no Android Studio e execute o módulo `app`. A interface fica em `android/app/src/main/java/com/arnml/lina/MainActivity.kt`. Para gerar o APK localmente, rode `./gradlew :app:assembleRelease` dentro de `android/`. A variável `LINA_API_URL` pode apontar o build para outra origem da API. A sessão de demonstração é criptografada com Android Keystore e sua retomada pede biometria ou desbloqueio do aparelho quando disponível.

O design da jornada (arquivos `.fig` e plugin do Figma) fica em `design/`.

O Pix, o registro de cotas e o resgate continuam simulados. As duas interfaces usam os mesmos estados e pedidos do Postgres.
