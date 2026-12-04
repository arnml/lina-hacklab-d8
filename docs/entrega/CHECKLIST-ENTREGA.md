# Checklist de entrega — prazo: 4 de dezembro de 2026, 23h59 (Brasília)

Marque na [Área de Times](https://www.hacklabglina.com/times). Validação e Relevância precisam de no mínimo 12 pontos cada.

## Já pronto no repositório

- [x] Demo pública no navegador, sem cadastro: https://linahacklabd8.vercel.app
- [x] Código-fonte público: https://github.com/arnml/lina-hacklab-d8
- [x] Documentação: `README.md`, `GLOSSARIO.md`, `LIMITATIONS.md`, ADR
- [x] Nível Médio: emissão, transferência e queima funcionais na Sepolia (`verify.mjs`, `verify-chain.mjs`)
- [x] Três falhas obrigatórias provadas (Pix sem confirmação, rede indisponível com retomada, confirmação duplicada); fechar o app em “Consultando o registro” e voltar retoma o mesmo pedido (`verify-abandon.mjs`)
- [x] Cronometragem login → recibo: [TEMPO.md](TEMPO.md)
- [x] Passkey confirmando compra, transferência e resgate (web provada; Android criado e usado em aparelhos reais em 4/12)
- [x] Criar a própria carteira (nome + passkey) na web e no Android, como única entrada; "Sair" bloqueia e a tela inicial oferece "Continuar como <nome>" (testar no aparelho com o APK mais recente)

## Falta você

- [ ] Revisar e gravar o [PITCH.md](PITCH.md) (até 3 min) ou transformar em slides; publicar com link acessível
- [ ] Revisar e completar [USO-DE-IA.md](USO-DE-IA.md) (itens ⚠) e incluir na entrega
- [ ] Testar "Criar minha carteira" no seu Android real com o `Lina.apk` do release `6db2078` (ou mais novo)
- [x] Selo "API E2E" do README atualizado
- [ ] Conferir o link do release `Lina.apk` e que a demo carrega no celular
- [ ] Enviar na plataforma e **conferir o selo "Projeto enviado"** antes das 23h59
