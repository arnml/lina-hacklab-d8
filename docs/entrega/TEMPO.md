# Cronometragem: do login ao recibo

**Medição:** `web/scripts/measure-time.mjs`, contra a demo publicada na Vercel (o mesmo deploy hoje em `https://lina.arnoldmoya.com`), em modo Sepolia, 4 de dezembro de 2026, 3 execuções.

Início: entrada da Luiza (`signIn`). Fim: cotas registradas na Sepolia e recibo devolvido pela API. Compra de 1 cota.

| Execução | Login | Pedido + Pix gerado | Pix recebido | Recibo (total) |
|---|---|---|---|---|
| 1 | 2,7 s | 6,1 s | 7,1 s | 21,1 s |
| 2 | 0,4 s | 3,5 s | 4,6 s | 10,3 s |
| 3 | 0,3 s | 3,6 s | 4,7 s | 14,5 s |

**Resultado:** mínimo 10,3 s · **mediana 14,5 s** · máximo 21,1 s. Folga de mais de 40 s sobre a meta de 60 s do desafio.

## O que a medição cobre

- Inclui: internet, API, Postgres, assinatura da passkey (autenticador de software), emissão e confirmação na Sepolia.
- Não inclui o tempo humano de ler a tela, escolher a quantidade e tocar no botão; numa demonstração ao vivo, some alguns segundos por passo.
- A execução 1 é a mais lenta, compatível com a primeira chamada a frio da função na Vercel. O tempo de confirmação da rede de teste varia de bloco para bloco.
- O Pix é simulado.

## Como repetir

```powershell
cd web
$env:LINA_TEST_URL = "https://lina.arnoldmoya.com"; $env:LINA_CHAIN_MODE = "sepolia"; $env:LINA_TIMING_RUNS = "5"
node scripts/measure-time.mjs
```

Para cronometrar pela tela: comece ao tocar em **Entrar como Luiza** e pare quando o recibo aparecer.
