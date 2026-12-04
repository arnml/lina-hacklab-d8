# Fluxos de compra e resgate

Diagramas de sequência da demonstração da Lina, preservados do README anterior.

## Compra

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina
    participant API as API da Lina
    participant DB as Postgres
    participant Pix as Pix simulado
    participant Chain as Ethereum Sepolia
    participant Token as Contrato ERC-20 LinaShare

    Luiza->>App: Escolhe quantas cotas comprar
    App->>API: Cria pedido
    API->>DB: Salva pedido aguardando Pix
    Luiza->>App: Confirma o pagamento simulado
    App->>API: Registra confirmação do Pix
    API->>DB: Atualiza pedido para Pix recebido
    Luiza->>App: Continua o mesmo pedido
    App->>API: Solicita registro das cotas
    API->>Chain: Envia transação com ETH de teste
    Chain->>Token: Emite cotas para a carteira da Luiza
    Chain-->>API: Confirma recibo e evento
    API->>DB: Salva hash e registra as cotas
    API-->>App: Devolve recibo com link de conferência
```

## Resgate

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina
    participant API as API da Lina
    participant DB as Postgres
    participant Chain as Ethereum Sepolia
    participant Token as Contrato ERC-20 LinaShare
    participant Pix as Pix simulado

    Luiza->>App: Escolhe quantas cotas resgatar
    App->>API: Cria resgate com ID único
    API->>DB: Reserva as cotas (locked)
    Luiza->>App: Confere e libera o Pix
    App->>API: Continua o mesmo resgate
    API->>DB: Marca queima em andamento (burning)
    API->>Chain: Envia redeemOrder com ETH de teste
    Chain->>Token: Queima as cotas da carteira do perfil
    Chain-->>API: Confirma recibo e evento
    API->>DB: Salva hash da queima
    API->>Pix: Credita o Pix simulado
    API-->>App: Comprovante com link da queima
```
