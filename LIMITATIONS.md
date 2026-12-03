# Limites da demonstração

A Lina já demonstra uma compra de cotas ERC-20 na Ethereum Sepolia, com recibo verificável. O resgate queima as cotas na Sepolia e credita um Pix simulado depois da queima. As jornadas de transferência, limite diário e recuperação por pessoa de confiança mostram como a experiência pode evoluir; hoje, essas operações são simulações.

## O que a demo não executa

- **Dinheiro:** o Pix é simulado e não movimenta recursos reais.
- **Transferências:** percorridas no modo Sepolia como operações simuladas no Postgres. Atualizam o saldo da demonstração, mas não transferem tokens.
- **Resgates:** a emissão após a compra e a queima no resgate ocorrem on-chain, a partir da carteira única da demonstração, compartilhada entre as sessões; sem cotas nela, o resgate falha e as cotas voltam. O Pix é simulado. O limite conjunto é cinco cotas por perfil/dia, aplicado no servidor, e vale para transferências e resgates.
- **Recuperação:** o perfil da pessoa de confiança faz parte da demonstração; os perfis compartilham a sessão e não são contas autenticadas independentes.
- **Conta inteligente:** Safe, passkeys para autorizar transações, patrocínio de gás e custódia on-chain por perfil no resgate ainda não estão implementados. A biometria Android desbloqueia a sessão salva no aparelho.

O escopo por nível está no [catálogo oficial D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). As decisões para uma conta inteligente e uma saga de resgate estão registradas no [ADR 0001](web/docs/adr/0001-smart-account-and-redemption-saga.md).
