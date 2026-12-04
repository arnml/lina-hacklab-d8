# Declaração de uso de IA

## No desenvolvimento

- **Especificações do produto:** escritas pelo time, sem IA.
- **Código, testes e documentação:** escritos com apoio de **Claude (Anthropic; modelos Claude Opus 5.5 e Claude Sonnet 5.5)** e de **modelos da OpenAI (Sol 6 e Sol 6.1)**, sempre sob direção e revisão do time. Isso inclui os contratos (`LinaShare`, `LinaShareV2`, `LinaAccount`, `LinaAccountFactory`), a API e a lógica de idempotência e retomada, a confirmação por passkey na web e no Android, os scripts de prova em `web/scripts` e estes documentos.
- **Revisão cruzada:** outras sessões do Claude revisaram o código quando solicitado, pelo `claude` CLI.

## Dentro do produto

- **Ajuda por voz (opcional):** a OpenAI transcreve a pergunta (`gpt-transcribe`) e a Lina escolhe uma **resposta pré-gravada** de um catálogo fechado (`web/lib/voice-catalog.json`): primeiro por similaridade de embeddings (`text-embedding-3-small`) com frases de exemplo; sem correspondência clara, por classificação com `gpt-4o-mini`, que só pode devolver um ID da lista. A IA não gera fala livre e **não executa compra, Pix, resgate nem transferência**. O microfone mostra o selo “IA”. Sem `OPENAI_API_KEY`, a voz fica desligada e o app segue normal. Detalhes em [VOZ.md](../VOZ.md).
- **Áudios do catálogo:** gerados com a API de voz da OpenAI (`gpt-4o-mini-tts`, voz `shimmer`) por `npm run voice:generate`, a partir dos textos do catálogo. Regenerados em 4 de dezembro de 2026 para trocar jargão por linguagem simples.
- **Chat da banca (“Como foi feito?”, só no desktop):** fora da moldura do telefone, responde até 10 perguntas por visitante sobre como o projeto foi feito; o modelo recebe só as 4 últimas perguntas e respostas. Usa `gpt-4o-mini` com um contexto fixo e curto (`web/lib/jury-context.js`) e só responde com os fatos dele. Não acessa dados da carteira nem executa nenhuma ação.
- Login, Pix, contratos e movimentação de cotas **não** dependem de IA.

## Vídeo do pitch

- Produzido com **Remotion**; o código das animações foi escrito com apoio de IA.
- A narração foi gerada com **ElevenLabs** a partir da voz clonada do próprio fundador.
- Imagens geradas por IA no vídeo: as fotos da personagem fictícia Luiza foram geradas com a **OpenAI Images API** e trazem a legenda “Imagem gerada por IA · personagem fictícia”. A trilha combina efeitos do **ElevenLabs Sound Effects** com camadas sintetizadas. O processo completo está em [VIDEO.md](VIDEO.md).

## Imagens e design

As imagens da personagem em `web/public/` são adaptações das [poses da Lina publicadas pela Glina](https://www.hacklabglina.com/#lina), que permite usá-las em projetos do Hacklab mantendo proporções e cores. Arte e personagem são da Glina.

## Responsabilidade

O time responde por todo o conteúdo entregue. As afirmações técnicas têm prova reproduzível no repositório (scripts em `web/scripts`, transações na Sepolia, [cronometragem](TEMPO.md)); os limites da demo estão em [LIMITATIONS.md](../../LIMITATIONS.md).

## Licenças e termos

O material original deste repositório é disponibilizado sob [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.pt-br). O uso das ferramentas de IA respeitou os termos de uso de cada fornecedor (Anthropic, OpenAI, ElevenLabs). As imagens originárias da Glina seguem os termos publicados pela Glina e não são sublicenciadas por este projeto. As dependências de terceiros mantêm suas próprias licenças; a lista está em [PAGINA-DO-PROJETO.md](PAGINA-DO-PROJETO.md#componentes-de-terceiros).
