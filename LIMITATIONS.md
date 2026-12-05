# Hoje na demo → Próximo passo

A Lina percorre a jornada inteira, do Pix ao resgate, com registro verificável na Sepolia. Estes são os pontos em que a demo usa um substituto seguro e o passo seguinte para produção.

- **Pix.** Hoje: Pix simulado no Banco Aurora (fictício), confirmado por webhook assinado (HMAC) e idempotente, com estados, expiração e retomada reais no Postgres; nenhum dinheiro circula. Próximo: PSP Pix real no mesmo webhook.
- **Ativo.** Hoje: cotas fictícias do Tesouro dos EUA, até 100 por pedido, com NAV publicado pelo emissor. Próximo: cotas de um fundo real via parceiro emissor regulado.
- **Rede.** Hoje: Ethereum Sepolia (rede de teste); endereços e saldos só valem lá. Próximo: rede principal ou L2 definida com o parceiro.
- **Assinatura.** Hoje: “Criar minha carteira” usa passkey real (WebAuthn e Credential Manager); os perfis prontos “Entrar como Luiza” e “Entrar como pessoa de confiança” são assinados no servidor por uma chave de demonstração, para que a banca avalie sem cadastro. Próximo: passkey real para todos, com reentrada em outro aparelho.
- **Conta.** Hoje: cada perfil tem uma conta inteligente (LinaAccount) que só obedece à passkey da pessoa; a Lina emite cotas e paga a taxa, mas não move nem dá baixa em cotas de ninguém. Toda etapa entra numa trilha de auditoria encadeada. Próximo: conta compatível com ERC-4337 e trilha ancorada no registro público.
- **Gás.** Hoje: um relayer da Lina paga a taxa de rede e registra cada custo no livro `gas_sponsorship`, com limite de operações por perfil por dia. Próximo: paymaster ERC-4337 com política de patrocínio por parceiro.
- **Recuperação.** Hoje: uma pessoa de confiança por conta, com janela de segurança curta (minutos) para caber na demo. Próximo: vários guardiões com quórum e janela de dias.
- **Resgate.** Hoje: o Pix só é liberado depois de a Lina conferir o evento de resgate no registro público. Próximo: liquidação atômica (entrega contra pagamento, DvP).
- **Segurança.** Hoje: contratos com 29/29 verificações automatizadas na Sepolia, sem auditoria externa nem código verificado no Etherscan. Próximo: auditoria independente e verificação pública do código-fonte.

Escopo oficial: [catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). Decisões de arquitetura: [ADR 0001](docs/adr/0001-smart-account-and-redemption-saga.md). Contratos e provas: [CONTRATOS.md](docs/CONTRATOS.md).
