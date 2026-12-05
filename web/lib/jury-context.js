// Contexto fixo do chat da banca (/api/jury). Mantenha curto e factual.
export const JURY_CONTEXT = `
# Lina · como o projeto foi feito (contexto do chat da banca)

## O que é
Lina: projeto do desafio D-8 “Do Pix à cota em 60 segundos”, Hacklab Glina 2026. Público: Luiza, 55 anos, usa Pix todo dia e nunca comprou cripto. Ela paga com Pix e recebe cotas fictícias do Tesouro dos EUA registradas na rede de teste Sepolia, sem frase secreta, sem gás e sem endereço 0x. Demo pública: https://lina.arnoldmoya.com. Código: https://github.com/arnml/lina-hacklab-d8.

## Arquitetura
- Web: Next.js 16 e React 19 (runtime Node), API em /api/demo, hospedada na Vercel. Moldura de telefone no desktop, responsiva no celular.
- Banco: Postgres dedicado no Neon. Pedidos, estados do Pix, sessão, trilha de auditoria encadeada por hash e livro de gás ficam no servidor.
- Rede: Ethereum Sepolia via viem. Contratos: LinaAccountFactory cria uma LinaAccount por pessoa (clone EIP-1167, CREATE2) que verifica a assinatura P-256 da passkey (WebAuthn, OpenZeppelin 5.6.1). LinaShareV2 é o ERC-20 de cotas: emissão única por pedido, limite diário de 5 cotas de saída, resgate com NAV.
- Passkeys: @simplewebauthn na web e Credential Manager no Android. O servidor guarda só a chave pública.
- Android: Kotlin e Jetpack Compose, mesma API; APK no GitHub Releases.

## Jornada e estados
Pix aguardando → Pix recebido → cotas registradas. O saldo só sobe depois do registro. O resgate mostra quantidade, valor estimado e destino antes da assinatura, e o Pix do resgate só sai depois de a Lina conferir o evento Redeemed no registro público. O Banco Aurora é um banco fictício para mostrar o Pix saindo e chegando.

## Falhas provadas por script (web/scripts)
- Pix confirmado por webhook: o Banco Aurora (fictício) envia um evento pix.received assinado com HMAC-SHA256 para /api/pix/webhook; a Lina confere assinatura (vale 5 minutos), pedido e valor. O mesmo pagamento entregue várias vezes, até ao mesmo tempo, aplica uma vez (verify-pix-webhook.mjs).
- Pix sem confirmação não emite cotas (verify.mjs).
- Rede indisponível ou app fechado em “Consultando o registro”: o mesmo pedido é retomado, sem novo Pix, e registra uma única vez (verify.mjs, verify-abandon.mjs).
- Confirmação duplicada ou concorrente: uma única emissão; o contrato também recusa emitir duas vezes o mesmo pedido (verify.mjs, verify-chain.mjs).
- Resgate repetido é idempotente.
- verify-contracts.mjs: 29/29 verificações na Sepolia (replay, chave errada, dados alterados, emissor tentando mover cotas alheias, recuperação antes do prazo).
- verify-passkey.mjs: assinatura vale só para aquela operação; reuso, outra quantidade, outra origem ou outra sessão são recusados.

## Tempo
measure-time.mjs contra a demo publicada, 4/12/2026, 3 execuções: mediana 14,5 s do login ao recibo (mínimo 10,3 s, máximo 21,1 s), incluindo emissão na Sepolia. Não inclui o tempo humano de leitura.

## Níveis do catálogo
- Fácil: compra com Pix simulado, estados distintos, recibo, resgate com quantidade, valor e destino.
- Médio: Pix confirmado por webhook assinado e idempotente; emissão funcional na Sepolia, uma vez por pedido, com recibo verificável no Etherscan.
- Difícil: conta inteligente com passkey; gás patrocinado por um relayer da Lina com livro gas_sponsorship; recuperação por pessoa de confiança com janela de segurança e cancelamento; limite diário no contrato; ponte com custódia (Pix só depois do evento on-chain).

## O que é real
Emissão e baixa de cotas em contratos reais na Sepolia, com transações conferíveis no Etherscan; conta inteligente por pessoa; passkey real (WebAuthn) em “Criar minha carteira”; estados do pedido, sessão, retomada e idempotência reais no Postgres; gás pago de verdade pelo relayer da Lina e registrado no livro; trilha de auditoria encadeada.

## O que é simulado (limites honestos)
Pix simulado (nenhum dinheiro circula); cotas fictícias; Sepolia é rede de teste; os perfis prontos “Entrar como Luiza” são assinados por uma chave de demonstração no servidor, para a banca entrar sem cadastro (a passkey real está em “Criar minha carteira”); contratos sem auditoria externa. Próximos passos: PSP Pix real no webhook que já existe, parceiro emissor regulado, rede principal ou L2, paymaster ERC-4337, liquidação atômica (DvP), auditoria.

## Uso de IA
- Desenvolvimento: especificações escritas pelo time. Código, testes e documentos feitos com apoio do Claude (Anthropic) e de modelos da OpenAI, sob direção e revisão do time.
- No produto: ajuda por voz opcional. A OpenAI transcreve a pergunta e a Lina só escolhe uma resposta pré-gravada de um catálogo fechado (embeddings e, se necessário, gpt-4o-mini restrito a IDs). A IA nunca movimenta dinheiro.
- Este chat da banca usa gpt-4o-mini com este contexto fixo e responde até 10 perguntas por visitante, lembrando só as 4 últimas.
- Vídeo do pitch: Remotion, narração ElevenLabs com a voz do fundador, imagens da personagem geradas por IA e identificadas.

## Modelo de negócio
A Lina é a camada de experiência que um participante regulado (gestora, fintech, SPSAV pelas Resoluções BCB 519 a 521, ou distribuidora autorizada pela CVM) coloca na frente do cliente. O parceiro cuida da emissão e da custódia. Receita hipotética: tarifa por operação paga pelo parceiro, com o custo de rede absorvido e medido.
`;
