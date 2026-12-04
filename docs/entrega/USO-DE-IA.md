# Declaração de uso de IA — rascunho para revisar

> Escrita a partir do que sei do repositório e desta sessão. **Itens marcados com ⚠ eu não sei: confirme ou corrija antes de enviar.**

## Ferramentas de IA usadas no desenvolvimento

- **Claude Code (Anthropic)** escreveu e revisou grande parte do código, dos testes e da documentação desta entrega, sob direção e revisão das pessoas do time. Em particular nesta fase:
  - o contrato `LinaShare` (emissão, queima e transferência com limite diário) e a lógica de idempotência e retomada;
  - a carteira por perfil, a transferência e o resgate on-chain no servidor;
  - a confirmação por passkey (WebAuthn) na web e no Android;
  - os scripts de prova (`verify.mjs`, `verify-chain.mjs`, `verify-passkey.mjs`, `measure-time.mjs`), o `GLOSSARIO.md`, o `LIMITATIONS.md` e estes documentos.
- Outras sessões de Claude também revisaram o código quando solicitado (fluxo de revisão com o `claude` CLI descrito no `AGENTS.md`).
- ⚠ Liste aqui outras ferramentas que o time usou (ChatGPT, Copilot, Cursor, Figma AI etc.).

## IA dentro do produto

- **Perguntas por voz (opcional):** a API usa a OpenAI para transcrever a pergunta e **escolher uma resposta pré-gravada** de um catálogo fechado (`web/lib/voice-catalog.json`); a IA não gera respostas livres nem executa operações. O botão do microfone mostra o selo "IA". Sem `OPENAI_API_KEY`, a voz fica desligada e o app funciona normalmente.
- **Áudios do catálogo:** gerados com a API de voz da OpenAI (modelo `gpt-4o-mini-tts`, voz `shimmer`) por `npm run voice:generate`, a partir dos textos de `voice-catalog.json`. Os dois textos do resgate (`redeem_review`, `redeem_done`) foram regenerados em 4 de dezembro de 2026 para refletir a queima on-chain.
- O Pix, o login e o contrato **não** dependem de IA.

## Imagens e design

- ⚠ A ilustração da Luiza e os demais assets (`design/`, `public/`): informe a origem (desenho próprio, banco de imagens, gerado por IA) e as licenças.

## Responsabilidade

As provas (testes de ponta a ponta na Sepolia, prova de passkey, cronometragem) estão no repositório e podem ser repetidas. A IA pode ter errado em pontos que as provas não cobrem; os limites conhecidos estão em [LIMITATIONS.md](../../LIMITATIONS.md).

## Licenças e créditos

⚠ Preencher: licença do repositório, OpenZeppelin Contracts (MIT), @simplewebauthn (MIT), Next.js, viem, bibliotecas Android (androidx).
