# ADR 0001 — Conta inteligente com passkey e saga de resgate

- **Status:** Aprovado
- **Data:** 2026-12-02
- **Projeto:** Lina · HackLab Glina 2026 · Desafio D-8

## Contexto

A entrega precisa ser fácil de testar no navegador, mas demonstrar uma jornada funcional em rede de teste e aproximar-se do nível Difícil do D-8. A Lina já tem uma aplicação web Next.js, uma API `/api/demo`, persistência em Postgres e um app Android nativo em Kotlin. Em 2 de dezembro de 2026, a demo pública completou uma compra com Pix simulado e emissão ERC-20 real na Sepolia; o recibo foi conferido no Etherscan. O teste HTTP cobre estados, repetição e concorrência do banco, mas não prova por si só integração on-chain. Resgate continua fora da Sepolia. Consulte `web/README.md` e `web/scripts/verify.mjs` para o estado atual.

O desafio exige emissão de cotas em rede de teste no nível Médio. O nível Difícil acrescenta conta inteligente com passkey e gás patrocinado, recuperação por guardiões, limite diário e um verificador que só libera pagamento simulado após validar eventos on-chain. Liquidação atômica é uma extensão além desses requisitos. Consulte o [catálogo D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22) e o [contexto do projeto](../../../contexto-hacklab-glina-desafio-8.md), que fica no diretório pai deste repositório.

## Decisão

Construiremos a experiência web primeiro e manteremos web e Android ligados à mesma API. A carteira será uma conta inteligente Safe controlada por passkey no dispositivo, com operações patrocinadas por ERC-4337 na Ethereum Sepolia. As cotas serão um token ERC-20 fictício. Como Postgres e blockchain não compartilham uma transação atômica, o resgate será coordenado por uma saga persistida e idempotente, com bloqueio on-chain das cotas, verificação do evento, crédito Pix simulado no banco e finalização on-chain. A recuperação será autorizada por uma pessoa de confiança independente, e os limites de saída serão impostos pelo contrato.

## Escopo decidido

### Contas e autorização

- A demo tem exatamente duas contas pré-configuradas: Luiza Moya e sua pessoa de confiança. Cada uma tem carteira Safe, credencial e sessão próprias. Não haverá cadastro público nem fluxo de convite nesta entrega.
- A web entra na conta de Luiza sem formulário tradicional e cria ou reutiliza sua passkey. O Android usa a mesma API e a identidade correspondente quando a credencial estiver disponível. A pessoa de confiança aprova a recuperação no próprio telefone, usando sua própria conta e passkey.
- A passkey assina no cliente. A API não recebe PIN, segredo ou chave privada do usuário; ela prepara/encaminha operações, mantém credenciais do bundler/paymaster e verifica resultados on-chain.
- A pessoa de confiança também pode receber cotas pelo fluxo explícito de transferência. Ser guardiã não dá, por si só, acesso às cotas nem permissão de movimentá-las.

### Web e Android

- A web é a demo pública principal; o Android reproduz a jornada com apresentação e confirmação nativas.
- No desktop, a web usa moldura de telefone. Começa mostrando Luiza e revela a moldura da pessoa de confiança quando a jornada precisar dela. Em telas estreitas, o usuário alterna entre as duas visões.
- Um guia iterativo, ligado por padrão, apresenta dicas curtas ao lado do controle relevante. A pessoa pode dispensar a dica ou desligar o guia.
- As telas principais são carteira, investir/Pix, processamento, recibo, transferência, resgate e recuperação.
- Antes de transferir ou resgatar, mostrar ação, quantidade, valor estimado, destino e limite restante em português. Transferências selecionam a pessoa de confiança pelo nome, sem pedir endereço de carteira.

### Compra, transferência e limite

- O Pix de entrada é simulado. A API gera e persiste um código fictício por pedido; o webhook de confirmação é idempotente.
- Os estados permanecem distintos: Pix aguardando, Pix recebido e cotas registradas. Pix sem confirmação não emite; o saldo só aumenta quando a emissão on-chain for confirmada.
- O recibo informa valor pago, quantidade de cotas e link de conferência da transação na Sepolia.
- O token ERC-20 de teste permite transferências entre as duas carteiras. Transferir não exige aceitação do destinatário.
- O contrato limita saídas a **5 cotas por carteira por dia de Brasília**, agregando transferências e resgates. Receber cotas não consome o limite. Exceder o saldo restante bloqueia a operação inteira; a UI mostra quanto resta e quando o limite reinicia. Testes avançam o relógio; a regra publicada continua diária.
- Preços didáticos atuais do app: compra a R$ 50 por cota (US$ 10 × R$ 5) e resgate fixo a R$ 48,50 por cota. O preço de resgate permanece fixo durante a demo e é conferido pelo verificador.

### Recuperação por guardião

- Uma aprovação da pessoa de confiança inicia a troca do autorizador por uma nova passkey, preservando o mesmo endereço Safe e as cotas.
- A credencial antiga deixa de autorizar operações quando a recuperação é finalizada.
- A instância de recuperação da demo na Sepolia usa espera de **3 minutos**, explicitamente identificada como configuração de testnet. O atraso de produção seria maior.
- Durante a espera, a conta ainda acessível pode cancelar a recuperação. A API e as telas mostram solicitante, nova credencial/dispositivo, validade, estado e consequência da aprovação.
- **Ponto técnico para a implementação:** o módulo de recuperação do Safe aplica uma espera on-chain e permite cancelar pela própria carteira. A expiração automática de uma solicitação antes da aprovação deve ser tratada separadamente (por exemplo, no pedido off-chain/API); não presumir que o módulo a oferece.

### Resgate como saga

1. A investidora revisa quantidade, valor estimado, destino Pix fictício e limite; a passkey assina o pedido.
2. O contrato bloqueia as cotas e emite um evento com carteira, quantidade, valor, destinatário de demonstração e ID único do resgate. O bloqueio consome o limite uma vez; a queima final não consome de novo.
3. O verificador consulta a Sepolia e valida recibo bem-sucedido, contrato emissor, carteira correspondente, quantidade, preço vigente da demo, elegibilidade do perfil e ID do pedido.
4. Somente depois da validação o Postgres registra o pagamento Pix simulado, com chave única por resgate e trilha de auditoria.
5. A API finaliza a queima on-chain. Se a rede falhar após o crédito, a saga retenta a finalização com o mesmo ID, sem criar outro pagamento. Se o fluxo for cancelado antes do crédito, o contrato devolve as cotas. Compensações no livro Pix fictício são novos lançamentos auditáveis, não remoção do histórico.

A UI distingue pedido em processamento, pagamento simulado liberado e cotas finalizadas. A saga oferece retentativa, idempotência e reconciliação eventual; não é uma transação atômica entre Postgres e blockchain. Não afirmar que um Pix real poderia ser desfeito por compensação no banco.

## Provas e testes

- **Integração da API:** Postgres exclusivo de teste e adaptador blockchain simulado. Cobrir Pix pendente, webhook/evento repetido, RPC indisponível, transação revertida, evento de contrato errado, carteira/quantidade/preço/elegibilidade incompatíveis, falha após cada etapa da saga, crédito confirmado com resposta perdida, repetição concorrente e pagamento único.
- **Contrato em EVM local:** passkey/Safe autorizado, mint idempotente, limite por carteira e virada diária, transferências/resgates concorrentes, lock/cancel/finalize de resgate, recuperação por um guardião, credencial nova preservando endereço/saldo e rejeição da credencial antiga. Usar avanço de relógio nos casos de limite e recuperação.
- **Sepolia:** prova real e enxuta de deploy/conta Safe, emissão, recibo verificável, transferência/limite e recuperação. Mocks cobrem indisponibilidade e falhas determinísticas que não são confiáveis de reproduzir em testnet.
- **Clientes:** jornada principal cronometrada no navegador e aprovação da pessoa de confiança em um segundo telefone Android.
- Não fazer teste de carga: o cenário de avaliação tem Luiza, uma pessoa de confiança e jurados; o objetivo técnico é concorrência correta, não volume alto.

## Ordem recomendada

1. **Concluído em 2 de dezembro de 2026:** compra web/API com emissão e recibo verificável na Sepolia.
2. Integrar Safe/passkey e patrocínio ERC-4337 sem segredo de usuário no backend.
3. Adicionar transferência, limite contratual, recuperação e verificador/saga de resgate.
4. Conectar a experiência Android às mesmas duas contas e API; concluir testes e evidências.
5. Gravar vídeo/pitch e finalizar README, fonte pública, declaração de IA e submissão.

## Alternativas consideradas

- **Uma conta demo com assinatura do servidor:** rejeitada porque não demonstra controle da carteira pelo investidor.
- **Só mock da blockchain:** útil para testes da API, mas insuficiente como prova do requisito Médio, que pede emissão funcional em testnet.
- **Queimar cotas e creditar o pagamento como uma sequência simples:** substituído por lock + verificação + pagamento idempotente + finalização, para permitir recuperação e tratamento de falhas.
- **Liquidação atômica com Postgres e Pix simulado:** não é garantida por uma transação EVM. Uma prova opcional com dois ativos simulados no mesmo contrato pode ser demonstrada separadamente, sem apresentá-la como Pix real.
- **Mais usuários, cadastro aberto ou convite completo:** deixados fora da demo; somente as duas contas fictícias pré-configuradas são necessárias.

## Consequências e pendências para implementação

### Estado de implementação em 2 de dezembro de 2026

- **Implementado e demonstrado:** compra web de Luiza com Pix simulado, emissão ERC-20 idempotente na Sepolia, recibo com link verificável, persistência do hash e retomada do mesmo pedido após atraso de confirmação. A transação de prova está documentada em `web/README.md`.
- **Ainda não implementado:** Safe/passkeys, contas independentes para Luiza e a pessoa de confiança, autorização pelo usuário, ERC-4337/paymaster, transferência on-chain, limite contratual ativo no deployment Sepolia, recuperação on-chain e saga de resgate on-chain. O Android usa biometria para desbloquear uma sessão local, não para autorizar uma transação.
- **Perfis da demo:** Luiza e a pessoa de confiança são visões alternáveis dentro da mesma sessão do navegador; os dados continuam isolados entre sessões de visitantes. Não há duas sessões autenticadas ou duas contas independentes para a jornada de guardião.
- **Modelo operacional atual:** uma chave operacional do emissor fica no ambiente do servidor e paga o gás de teste; a API emite para uma carteira demo fixa. A chave do usuário não é recebida porque a demo ainda não tem assinatura do usuário. Isso prova emissão em rede de teste, mas não autocustódia ou autorização por passkey.
- **RPC:** o provedor configurado é Alchemy; no plano gratuito, `eth_getLogs` está limitado a intervalos de 10 blocos. Configurar `LINA_RPC_LOG_BLOCK_RANGE=10` e persistir o cursor de recuperação. Essa limitação pode variar conforme o plano/provedor.

- O saldo de cotas deve reconciliar os eventos/estado do contrato; Postgres mantém pedidos Pix, pagamentos simulados, estados da saga, identidade demo e auditoria. Não tratar uma sessão bearer como assinatura de carteira.
- A saga precisa de um orquestrador persistido, operações idempotentes e uma forma de retomar/reconciliar após reinício do servidor.
- Ainda escolher bundler e paymaster e validar se as versões/deployments Safe passkey, ERC-4337 e recuperação selecionados são compatíveis na Sepolia. O RPC atual é Alchemy; o plano gratuito limita `eth_getLogs` a dez blocos por consulta.
- Fechar a estratégia de passkey de Luiza entre web e Android (credencial sincronizada ou nova credencial adicionada ao mesmo Safe por recuperação/owner management).
- Definir a política de expiração off-chain da solicitação de recuperação e os estados exatos de compensação quando o crédito Pix simulado foi gravado, mas a finalização on-chain falha repetidamente.
- A entrega pública continua sendo a web no navegador, sem cadastro nem instalação; o Android reforça a apresentação e a prova de aprovação nativa.

## Handoff para o próximo chat

Trate as decisões arquiteturais deste ADR como aprovadas; não reabra as escolhas fechadas. Consulte a seção de estado de implementação antes de apresentar capacidades. O primeiro marco de compra Sepolia está concluído; priorize agora retomada previsível, saldo conciliado à rede, UX pública acessível e prova nos dois clientes. Proteja os segredos de `.env`, trabalhe em fatias revisáveis e mantenha as pendências técnicas listadas acima visíveis.
