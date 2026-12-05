# Lina para Android

## Instalar

Baixe o [APK mais recente](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk) e abra-o no telefone. O app usa a API pública `https://lina.arnoldmoya.com`.

O workflow **Build Android APK** gera um APK a cada alteração em `android/` na branch `main` e publica o arquivo nas [releases do projeto](https://github.com/arnml/lina-hacklab-d8/releases).

Na tela inicial, **Entrar como Luiza** e **Entrar como pessoa de confiança** abrem perfis de demonstração prontos, sem cadastro: o servidor assina cada operação com a chave do perfil (`demoSign`) enquanto o app mostra o resumo e uma digital simulada. **Criar minha carteira** cria uma carteira própria com passkey real (Credential Manager). A sessão de demonstração não é salva no aparelho; a carteira própria volta com digital ou senha do telefone.

O app cobre a jornada principal: compra, Pix no Banco Aurora, registro na Sepolia, recibo, resgate e transferência entre perfis. Recuperação por pessoa de confiança, trilha de auditoria e o chat “Como foi feito?” estão na [demo web](https://lina.arnoldmoya.com).

O Pix é pago no **Banco Aurora**, um banco fictício dentro do app (marcado como “fictício”); tocar em **Pagar** chama a mesma confirmação simulada do Pix. O Pix do resgate aparece chegando no mesmo banco fictício. Nenhum app de banco real é aberto.

Na demo pública, a compra da Luiza é anotada num registro público de teste (Sepolia) e o recibo traz o link **Conferir registro**. Pix e login são simulados. O resgate mantém as etapas de conferência, liberação simulada do Pix e baixa das cotas.

O botão de microfone grava uma pergunta curta, envia o áudio à API da Lina para transcrição e mostra a resposta falada por um áudio fixo. O botão **Investir** brilha apenas no trecho do áudio em que a Lina diz para tocá-lo. A gravação temporária é apagada após o envio. A chave da OpenAI fica somente no servidor; o app não envia comandos de compra, Pix, resgate ou transferência por voz.

## Desenvolver

1. Abra a pasta `android/` no Android Studio.
2. Use JDK 21 e Android SDK 37.
3. Execute o módulo `app` ou gere um APK release:

   ```powershell
   .\gradlew.bat :app:assembleRelease
   ```

Para apontar o app para outro backend, configure `LINA_API_URL` no build. A sessão salva é protegida pelo Android Keystore; a biometria desbloqueia essa sessão local e não assina transações on-chain.
