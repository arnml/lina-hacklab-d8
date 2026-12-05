# Ajuda por voz da Lina

Recurso **opcional** para quem prefere perguntar a ler. A Lina responde com **áudios fixos, pré-gravados**; a IA só escolhe qual tocar. Nada é comprado, pago, resgatado nem transferido por voz: essas operações continuam dependendo dos botões da tela.

## Como usar

1. Entre na carteira. O botão de microfone (com o selo "IA") só aparece depois do acesso.
2. Toque no microfone e faça uma pergunta curta, de até 9 segundos. Exemplos: "como compro cotas?", "onde está meu pedido?", "o que posso fazer aqui?".
3. A Lina responde em áudio. Se o trecho falado manda tocar em **Investir** ou **Gerar Pix**, o botão correspondente brilha só naquele intervalo.

Se a pessoa mandar executar algo ("compre", "pague", "resgate por mim"), a Lina explica que isso exige o toque na tela. Perguntas sem relação com a Lina recebem uma resposta de segurança (`fallback`).

## Como funciona

```
microfone → gravação curta → POST /api/voice → transcrição → escolha do áudio → resposta fixa
```

1. **Gravação.** O navegador (`MediaRecorder`) ou o Android (`MediaRecorder`) grava o áudio e o envia com a tela e o estado atuais. A gravação fica só temporariamente no aparelho e não é persistida.
2. **Validação** (`web/app/api/voice/route.js`). Limite de 1 MB e 9 s, tipos de áudio permitidos e 60 pedidos por IP a cada 10 minutos. Tela e contexto precisam existir na lista da rota; só os áudios permitidos para aquele estado podem ser escolhidos.
3. **Transcrição.** O servidor envia o áudio à OpenAI (`gpt-transcribe`).
4. **Escolha por similaridade** (`web/lib/voice-quick.js`). A pergunta é comparada, por embeddings (`text-embedding-3-small`), com frases de exemplo de cada intenção. Passa se a pontuação for de pelo menos 0,5 e a melhor opção superar a segunda por 0,03 ou mais. Assim, jeitos diferentes de perguntar caem na mesma resposta. Pedidos de execução pulam esta etapa.
5. **Escolha pelo modelo.** Sem correspondência clara, `gpt-4o-mini` recebe a transcrição como dado não confiável e devolve apenas um `audioId` de uma lista fechada (saída JSON estrita). Qualquer valor fora da lista vira `fallback`.
6. **Resposta.** A API devolve só `{ audioId }`. O cliente toca o MP3 correspondente, já incluído no web (`web/public/voice`) e no Android (`res/raw`).

## Catálogo de respostas

- Textos e IDs: `web/lib/voice-catalog.json` (25 respostas: ajuda da carteira, oferta, Pix, recibo, resgate, transferência, criação da carteira, saudações, `action_required` e `fallback`).
- Os áudios são gerados com `npm run voice:generate` (ElevenLabs `eleven_v4`, voz `GDzHdQOi6jjf8zaXhCYD`, português do Brasil, com `ELEVENLABS_API_KEY` no ambiente de geração), que grava no web e no Android. Para regenerar só alguns: `npm run voice:generate welcome_new receipt`.
- Ao mudar um texto, regenere o áudio. Ao incluir uma resposta nova, inclua o ID em `screenContexts` (rota) e em `VOICE_IDS` no Android. Para sincronizar um destaque com uma frase, cadastre a ação e a frase em `phrases` no gerador. O comando grava os intervalos de reprodução nos dois aplicativos.

## Configuração

| Variável | Onde | Efeito |
|---|---|---|
| `OPENAI_API_KEY` | Servidor (`.env.local` e Vercel). **Nunca** com prefixo `NEXT_PUBLIC_` nem no APK. | Habilita transcrição e escolha. Sem ela, o microfone informa que a voz está indisponível e o resto do app funciona normalmente. |

## Privacidade e limites

- A chave da OpenAI fica só no servidor. O áudio é enviado à OpenAI para transcrição e não é guardado pela Lina.
- A IA não gera fala livre: a resposta é sempre um áudio do catálogo.
- Depende de permissão de microfone e de rede. Em navegadores sem `getUserMedia` ou `MediaRecorder`, o botão avisa que o recurso não está disponível.
- Entrada por voz de comandos (comprar, pagar, resgatar) está fora do escopo da demo.

Declaração completa de IA: [USO-DE-IA.md](entrega/USO-DE-IA.md). Variáveis: [glossário](../GLOSSARIO.md).
