# Declaração de uso de IA

## Ferramentas de IA usadas no desenvolvimento

- **As especificações do produto foram criadas integralmente pelo time, sem IA.**
- **Claude Sonnet 5.5 (Anthropic)** auxiliou na programação e na revisão do código, sob direção e revisão das pessoas do time. Em particular nesta fase:
  - o contrato `LinaShare` (emissão, queima e transferência com limite diário) e a lógica de idempotência e retomada;
  - a carteira por perfil, a transferência e o resgate on-chain no servidor;
  - a confirmação por passkey (WebAuthn) na web e no Android;
  - os scripts de prova (`verify.mjs`, `verify-chain.mjs`, `verify-passkey.mjs`, `verify-abandon.mjs`, `measure-time.mjs`), o `GLOSSARIO.md`, o `LIMITATIONS.md` e estes documentos.
- Outras sessões de Claude também revisaram o código quando solicitado (fluxo de revisão com o `claude` CLI descrito no `AGENTS.md`).
- **Modelos da OpenAI (Sol 6 e Sol 6.1)** auxiliaram na programação e na revisão do código.

## IA dentro do produto

- **Perguntas por voz (opcional):** a API usa a OpenAI para transcrever a pergunta e **escolher uma resposta pré-gravada** (primeiro por similaridade de embeddings com frases de exemplo e um limiar; se não houver correspondência clara, por um modelo de classificação) de um catálogo fechado (`web/lib/voice-catalog.json`); a IA não gera respostas livres nem executa operações. O botão do microfone mostra o selo "IA". Sem `OPENAI_API_KEY`, a voz fica desligada e o app funciona normalmente.
- **Áudios do catálogo:** gerados com a API de voz da OpenAI (modelo `gpt-4o-mini-tts`, voz `shimmer`) por `npm run voice:generate`, a partir dos textos de `voice-catalog.json`. Os dois textos do resgate (`redeem_review`, `redeem_done`) foram regenerados em 4 de dezembro de 2026 para refletir a queima on-chain, e dois novos (`create_wallet`, `wallet_created`) foram gerados para a criação da carteira.
- O Pix, o login e o contrato **não** dependem de IA.

## Imagens e design

- As imagens da personagem usadas em `design/` e `web/public/` são adaptações das [poses da Lina publicadas pela Glina](https://www.hacklabglina.com/#lina). O site da Glina permite usá-las em projetos do Hacklab e pede que sejam mantidas as proporções e cores da personagem. A arte original e a personagem são da Glina.

## Responsabilidade

As provas (testes de ponta a ponta na Sepolia, prova de passkey, cronometragem) estão no repositório e podem ser repetidas. A IA pode ter errado em pontos que as provas não cobrem; os limites conhecidos estão em [LIMITATIONS.md](../../LIMITATIONS.md).

## Licenças e créditos

O material original deste repositório é disponibilizado sob [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.pt-br). As imagens originárias da Glina seguem os termos de uso publicados pela Glina e não são sublicenciadas por este projeto. As dependências de terceiros, incluindo OpenZeppelin Contracts, @simplewebauthn, Next.js, viem e bibliotecas AndroidX, mantêm suas próprias licenças.
