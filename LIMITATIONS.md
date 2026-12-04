# Limites da demonstração

A Lina já demonstra uma compra de cotas ERC-20 na Ethereum Sepolia, com recibo verificável. A transferência entre perfis e o resgate (queima) acontecem na Sepolia, com carteira on-chain por perfil e limite diário imposto pelo contrato; o Pix é simulado e creditado depois da queima. A recuperação por pessoa de confiança mostra como a experiência pode evoluir; hoje, é simulação.

## O que a demo não executa

- **Dinheiro:** o Pix é simulado e não movimenta recursos reais.
- **Custódia:** cada perfil tem um endereço na Sepolia derivado por sessão, sem chave privada. Quem move as cotas é o emissor (dono do contrato), a pedido da API; o usuário não assina a operação. Isso não é autocustódia.
- **Transferências e resgates:** a compra, a transferência e a queima ocorrem on-chain. O limite de cinco cotas por perfil/dia é imposto pelo contrato e também conferido pelo servidor, somando transferências e resgates. Sem cotas ou limite na carteira, a operação é recusada e as cotas permanecem ou voltam. O Pix é simulado.
- **Recuperação:** o perfil da pessoa de confiança faz parte da demonstração; os perfis compartilham a sessão e não são contas autenticadas independentes.
- **Passkey:** compra, transferência e resgate exigem uma assinatura WebAuthn do aparelho (digital, rosto ou PIN) sobre aquela operação exata; o servidor guarda só a chave pública, recusa reuso, outra quantidade, outra operação, outra origem e outra sessão (`web/scripts/verify-passkey.mjs`). Na web e no Android a passkey vale por perfil e sessão. A assinatura autoriza o pedido à API; a transação on-chain continua enviada pelo emissor.
- **Conta inteligente:** Safe e ERC-4337/paymaster ainda não estão implementados; o gás é pago pela chave do emissor (relayer), então não há autocustódia. A biometria Android também desbloqueia a sessão salva no aparelho.
- **Rede de teste:** as cotas são fictícias e o contrato tem teto de 100 cotas; endereços e saldos on-chain só valem na Sepolia. Cada perfil de cada sessão tem um endereço novo, então a lista de titulares no Etherscan cresce com os visitantes.
- **Provas que faltam:** o resgate e a transferência foram provados na Sepolia (queima única, transferência única com confirmação duplicada, supply conferido). Indisponibilidade de RPC no meio de uma transferência ou queima, e o limite diário on-chain, ainda não têm teste automatizado.
- **Android:** o app Kotlin agora mostra o resgate com queima (`burning`) e a transferência na Sepolia, com links para as transações. Ele compila e a passkey (Credential Manager, com `assetlinks.json` publicado) está integrada, mas a jornada on-chain completa ainda não foi percorrida em aparelho ou emulador: o emulador testado não tinha conta Google, e sem ela o Gerenciador de Senhas do Google só oferece criar a passkey em outro aparelho. O estado `pending` da transferência não aparece na lista; uma falha mostra o erro e o mesmo pedido é retomado ao tentar de novo.

O escopo por nível está no [catálogo oficial D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). As decisões para uma conta inteligente e uma saga de resgate estão registradas no [ADR 0001](docs/adr/0001-smart-account-and-redemption-saga.md).
