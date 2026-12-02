# Lina · Hacklab Glina D-8

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Sepolia](https://img.shields.io/badge/Sepolia-emiss%C3%A3o%20demonstrada-627eea)](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)
[![API E2E](https://img.shields.io/badge/API%20E2E-passou%20%28simulation%29%20%7C%2002--12--2026-168b75)](web/README.md#validacao)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%7C%20Kotlin%20%7C%20Postgres%20%7C%20Sepolia-174d42)](web/README.md)

A Lina é uma carteira fictícia criada para o desafio D-8 do Hacklab Glina 2026, “Do Pix à cota em 60 segundos”.

Abra a demo no navegador e selecione **Continuar como Luiza Moya**. A conta de demonstração está pronta para uso. [Abrir a Lina](https://linahacklabd8.vercel.app/)

- `web/` contém o Next.js responsivo, a API `/api/demo` e a persistência no Postgres (Neon).
- `android/` contém o aplicativo Android nativo em Kotlin e Jetpack Compose. Ele chama a API pública do projeto web.

## Publicar a web na Vercel

Importe este repositório e configure **Root Directory** como `web`. Configure `DATABASE_URL` no projeto Vercel com a conexão do Postgres dedicado. O build usa `npm run build`.

O GitHub Actions executa `npm run db:migrate` a cada push na `main`, usando o segredo `LINA_DATABASE_URL_POOLED`. O workflow também pode ser iniciado manualmente na aba Actions.

## Instalar no telefone

Baixe o [APK mais recente da Lina](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra o arquivo no Android. O workflow `Build Android APK` cria um novo download a cada alteração em `android/` na branch `main` e também pode ser iniciado na aba Actions. O APK usa `https://linahacklabd8.vercel.app` como origem da API.

Se você já instalou uma versão anterior ao limite e às transferências, instale o APK mais recente para usar as telas atualizadas com a API atual.

## Desenvolver no Android Studio

Abra `android/` no Android Studio, com JDK 21 e Android SDK 37, e execute o módulo `app`. O código da interface fica em `android/app/src/main/java/com/arnml/lina/`. Para gerar o APK localmente, rode `./gradlew :app:assembleRelease` dentro de `android/`. No Windows, use `.\gradlew.bat :app:assembleRelease`. A variável `LINA_API_URL` pode apontar o build para outra origem da API. A sessão de demonstração é criptografada com Android Keystore e sua retomada pede biometria ou desbloqueio do aparelho quando disponível.

O design da jornada (arquivos `.fig` e plugin do Figma) fica em `design/`.

O Pix é simulado. Na demo pública, a compra de cotas da Luiza é emitida como ERC-20 na Sepolia; transferências, resgates e recuperação podem ser explorados, mas são simulações e não movimentam tokens na rede. Há dois perfis pré-configurados: Luiza e a pessoa de confiança. A troca entre eles é uma conveniência da demonstração, não são contas autenticadas independentes. Web e Android usam a mesma API, com estado por sessão no Postgres. A biometria do Android só desbloqueia a sessão local salva no aparelho; ainda não é uma passkey que autoriza uma conta Safe ou transações on-chain. [Fluxo e validação da demo](web/README.md)

## Uso de IA

- Claude Sonnet 5.5 auxiliou na implementação e manutenção do código, conforme os créditos de coautoria no histórico do repositório.
- OpenAI Codex auxiliou na revisão de código, na execução dos testes da demonstração e na atualização da documentação.
