# Fluxos da Lina

Diagramas de sequência da compra, do resgate, da transferência e da recuperação. Contratos, desafios assinados e provas: [CONTRATOS.md](CONTRATOS.md).

<!-- TODO confirm after integration: fluxos v2 (LinaAccount.execute, relayer, custody, audit) ativos na demo pública -->

**Participantes.** O **relayer** é a chave do emissor na API: envia as transações e paga o gás, registrado no livro `gas_sponsorship`. A **trilha de auditoria** (`audit_events`) é append-only e encadeada por hash: alterar uma linha antiga quebra todas as seguintes. A **passkey** assina no aparelho; o servidor guarda só a chave pública.

## Compra

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina (web/Android)
    participant Bank as Banco Aurora (fictício)
    participant API as API da Lina
    participant DB as Postgres
    participant Relayer as Relayer (paga o gás)
    participant Share as LinaShareV2

    Luiza->>App: Escolhe quantas cotas
    App->>API: Cria pedido
    API->>DB: Pedido "Pix aguardando"
    Luiza->>Bank: Paga o Pix simulado
    Bank->>API: Confirma o Pix (idempotente)
    API->>DB: Pedido "Pix recebido" · auditoria pix_received
    Luiza->>App: Consultar registro
    App->>API: Registra o mesmo pedido
    API->>Relayer: mintOrder(orderId, conta da Luiza, quantidade)
    Relayer->>Share: Emite uma vez por orderId (repetir → OrderAlreadyIssued)
    Share-->>API: Recibo + evento OrderIssued
    API->>DB: Hash salvo · "Cotas registradas" · gás no livro · auditoria shares_issued
    API-->>App: Recibo com link do Etherscan
```

Se a conexão cair em qualquer ponto, a pessoa volta ao pedido na carteira e consulta de novo: o hash já salvo é reaproveitado, sem novo Pix e sem nova emissão.

## Resgate com ponte de custódia

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina (web/Android)
    participant API as API da Lina
    participant DB as Postgres
    participant Relayer as Relayer (paga o gás)
    participant Account as LinaAccount da Luiza
    participant Share as LinaShareV2
    participant Custody as Verificador de custódia
    participant Bank as Banco Aurora (fictício)

    Luiza->>App: Escolhe quantidade e confere valor e destino
    App->>API: Cria resgate com ID único
    API->>DB: Reserva as cotas
    API-->>App: Desafio = hash(conta, nonce, LinaShareV2, redeem(id, qtd))
    App->>Luiza: Resumo em português + digital
    Luiza-->>App: Passkey assina o desafio
    App->>API: Asserção WebAuthn
    API->>Relayer: execute(LinaShareV2, redeem, assinatura)
    Relayer->>Account: Confere passkey e nonce
    Account->>Share: redeem(id, qtd) como msg.sender
    Share-->>Share: Limite diário · queima · evento Redeemed
    API->>Custody: Hash da transação
    Custody->>Share: Lê o recibo direto da rede
    Custody-->>API: Confirmações, contrato, ID, conta, quantidade e NAV conferidos
    API->>DB: custody_payouts (uma vez por resgate) · auditoria redemption_verified
    API->>Bank: Libera o Pix simulado
    API->>DB: Auditoria payout_released
    API-->>App: Comprovante com link da baixa
```

O Pix só sai depois de o verificador conferir o evento `Redeemed` na própria rede; ele não confia no retorno do relayer. Liberar duas vezes o mesmo resgate não tem efeito.

## Transferência

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina
    participant API as API da Lina
    participant Relayer as Relayer (paga o gás)
    participant Account as LinaAccount da Luiza
    participant Share as LinaShareV2

    Luiza->>App: Quantidade para a pessoa de confiança
    App->>API: Pede o desafio de transferOrder(id, destino, qtd)
    API-->>App: Desafio
    Luiza-->>App: Passkey assina
    App->>API: Asserção
    API->>Relayer: execute(LinaShareV2, transferOrder, assinatura)
    Relayer->>Account: Confere passkey e nonce
    Account->>Share: transferOrder (destino precisa ser conta Lina; limite de 5/dia)
    Share-->>API: Evento OrderTransferred
    API-->>App: Transferência com link do Etherscan
```

## Recuperação por pessoa de confiança

```mermaid
sequenceDiagram
    actor Luiza as Luiza (aparelho novo)
    actor Guardian as Pessoa de confiança
    participant API as API da Lina
    participant Relayer as Relayer (paga o gás)
    participant Account as LinaAccount da Luiza

    Luiza->>API: Pede recuperação e cadastra a passkey nova
    Guardian->>API: Aprova com a própria passkey
    API->>Relayer: startRecovery(chave nova, assinatura do guardião)
    Relayer->>Account: RecoveryStarted · começa a janela de segurança
    alt Luiza ainda tem o aparelho antigo
        Luiza->>API: Cancela com a passkey atual
        API->>Relayer: cancelRecovery
        Relayer->>Account: RecoveryCancelled
    else Janela termina
        API->>Relayer: finalizeRecovery()
        Relayer->>Account: RecoveryFinalized · mesmo endereço, mesmo saldo, chave nova
    end
```

Depois da troca, a chave antiga deixa de assinar e o `nonce` avança, invalidando qualquer assinatura preparada antes.
