# Limites da demonstração

A Lina já demonstra uma compra de cotas ERC-20 na Ethereum Sepolia, com recibo verificável. As jornadas de transferência, limite diário, recuperação por pessoa de confiança e resgate mostram como a experiência pode evoluir; hoje, essas operações são simulações.

## O que a demo não executa

- **Dinheiro:** o Pix é simulado e não movimenta recursos reais.
- **Transferências e resgates:** são jornadas demonstrativas e não movimentam tokens. A emissão após a compra é a operação on-chain funcional.
- **Recuperação:** o perfil da pessoa de confiança faz parte da demonstração; os perfis compartilham a sessão e não são contas autenticadas independentes.
- **Conta inteligente:** Safe, passkeys para autorizar transações, patrocínio de gás e execução on-chain da saga de resgate ainda não estão implementados. A biometria Android desbloqueia a sessão salva no aparelho.

O escopo por nível está no [catálogo oficial D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). As decisões para uma conta inteligente e uma saga de resgate estão registradas no [ADR 0001](web/docs/adr/0001-smart-account-and-redemption-saga.md).
