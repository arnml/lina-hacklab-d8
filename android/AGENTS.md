# Lina Android · D-8

- **Assinatura (já quebrou 3 vezes).** A passkey só funciona se o certificado do APK estiver em `web/public/.well-known/assetlinks.json`. Hoje só consta a chave de `app/debug.keystore` (SHA-256 `FA:C6:17:45:…:3B:9C`). Todo build (`debug` e `release`) deve usar `signingConfigs.demo` em `app/build.gradle`. Não remova esse vínculo: com a chave padrão do Android Studio (`~/.android/debug.keystore`), a criação da carteira falha com "RP ID cannot be validated", pede o PIN e volta para "Criar carteira".
- **Ao trocar a chave de assinatura**, atualize `assetlinks.json` e `LINA_ANDROID_CERT_SHA256` (veja `GLOSSARIO.md`) e publique o site antes de testar.
- **Conferir.** `apksigner verify --print-certs app/build/outputs/apk/debug/app-debug.apk` deve mostrar `fac61745dc09…033b9c`.
- **Depois de mudar a assinatura**, desinstale o app do aparelho: o Android recusa atualizar por cima de outra assinatura, e a sessão salva antiga faz o app abrir direto no PIN.
- **Emulador.** Sem conta Google, só oferece criar a passkey em outro aparelho; valide a criação da carteira num celular.
