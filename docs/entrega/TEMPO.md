# Cronometragem: do login ao recibo

**Medição:** `web/scripts/measure-time.mjs`, contra a demo publicada (`https://linahacklabd8.vercel.app`), em modo Sepolia, 4 de dezembro de 2026, 3 execuções.

Início: `signIn` da Luiza. Fim: cotas registradas na Sepolia e recibo devolvido pela API. Compra de 1 cota.

| Execução | Login | Pedido + Pix gerado | Pix recebido | Recibo (total) |
|---|---|---|---|---|
| 1 | 2,7 s | 6,1 s | 7,1 s | 21,1 s |
| 2 | 0,4 s | 3,5 s | 4,6 s | 10,3 s |
| 3 | 0,3 s | 3,6 s | 4,7 s | 14,5 s |

**Resultado:** mínimo 10,3 s · mediana 14,5 s · máximo 21,1 s, bem abaixo dos 60 s do desafio.

## O que a medição inclui e o que não inclui

- Inclui: rede da internet, API, Postgres, assinatura da passkey (feita por um autenticador de software), emissão e confirmação na Sepolia.
- **Não inclui** o tempo humano: ler a tela, escolher a quantidade, tocar na digital. Some alguns segundos por passo numa demonstração real.
- A execução 1 foi a mais lenta (provavelmente primeiro acesso a frio da função na Vercel; não medi a causa). O tempo de confirmação da rede de teste varia.
- O Pix é simulado.

## Como repetir

```powershell
cd lina-web/web
$env:LINA_TEST_URL = "https://linahacklabd8.vercel.app"; $env:LINA_CHAIN_MODE = "sepolia"; $env:LINA_TIMING_RUNS = "5"
node scripts/measure-time.mjs
```

Para o vídeo, cronometre também com a tela do celular: comece ao tocar em "Criar carteira e chave" (ou em "Continuar como <nome>") e pare quando o recibo aparecer.
