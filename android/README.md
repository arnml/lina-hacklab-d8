# Lina para Android

## Instalar

Baixe o [APK mais recente](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra-o no telefone. O app usa a API pública `https://linahacklabd8.vercel.app`.

O workflow **Build Android APK** gera um APK a cada alteração em `android/` na branch `main` e publica o arquivo nas [releases do projeto](https://github.com/arnml/lina-hacklab-d8/releases).

Na demo pública, a compra da Luiza é registrada na Sepolia e tem recibo verificável. Resgates e transferências entre perfis são simulados: atualizam o saldo disponível da Lina, sem alterar os tokens na rede ou enviar um Pix real. O resgate mantém as etapas de conferência, liberação simulada do Pix e finalização das cotas.

## Desenvolver

1. Abra a pasta `android/` no Android Studio.
2. Use JDK 21 e Android SDK 37.
3. Execute o módulo `app` ou gere um APK release:

   ```powershell
   .\gradlew.bat :app:assembleRelease
   ```

Para apontar o app para outro backend, configure `LINA_API_URL` no build. A sessão salva é protegida pelo Android Keystore; a biometria desbloqueia essa sessão local e não assina transações on-chain.
