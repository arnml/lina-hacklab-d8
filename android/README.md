# Lina para Android

## Instalar

Baixe o [APK mais recente](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra-o no telefone. O app usa a API pública `https://linahacklabd8.vercel.app`.

O workflow **Build Android APK** gera um APK a cada alteração em `android/` na branch `main` e publica o arquivo nas [releases do projeto](https://github.com/arnml/lina-hacklab-d8/releases).

Na demo pública, a compra da Luiza é registrada na Sepolia e tem recibo verificável. Resgates e transferências entre perfis são simulados: atualizam o saldo disponível da Lina, sem alterar os tokens na rede ou enviar um Pix real. O resgate mantém as etapas de conferência, liberação simulada do Pix e finalização das cotas.

O botão de microfone grava uma pergunta curta, envia o áudio à API da Lina para transcrição e mostra a resposta falada por um áudio fixo. O botão **Investir** brilha apenas no trecho do áudio em que a Lina diz para tocá-lo. A gravação temporária é apagada após o envio. A chave da OpenAI fica somente no servidor; o app não envia comandos de compra, Pix, resgate ou transferência por voz.

## Desenvolver

1. Abra a pasta `android/` no Android Studio.
2. Use JDK 21 e Android SDK 37.
3. Execute o módulo `app` ou gere um APK release:

   ```powershell
   .\gradlew.bat :app:assembleRelease
   ```

Para apontar o app para outro backend, configure `LINA_API_URL` no build. A sessão salva é protegida pelo Android Keystore; a biometria desbloqueia essa sessão local e não assina transações on-chain.
