# Lina web · D-8

- **Fluxo.** Luiza Moya entra com perfil fictício, escolhe cotas, simula Pix, acompanha o pedido e recebe o recibo. Credite a compra após o registro e desconte o resgate confirmado. No resgate, permita escolher de uma cota até o saldo disponível e mostre quantidade, estimativa e destino antes de confirmar.
- **Persistência.** Next.js no runtime Node, driver HTTP do Neon e banco dedicado. Configure `DATABASE_URL` localmente e na hospedagem. Prepare o schema com `npm run db:migrate`. Use bancos próprios por ambiente. As transições e a sessão ficam no servidor.
- **Validação.** Rode `npm run build`, `npm start -- --port 3108` e `npm run test:e2e`. Verifique também o fluxo no navegador. Pix e registro são simulados. O nível Médio exige registro real em rede de teste.
- **Banca.** Demo no navegador, perfil pronto, repositório público e pitch de até três minutos ou slides. Impacto, Criatividade, Validação, Relevância e Apresentação valem 20 pontos cada. Validação e Relevância exigem 12 cada.
- **Fontes.** [Figma](https://www.figma.com/design/q2yGmABlrNb6lbRLBNIiyx/Cota-%E2%80%A2-D-8-Android) · [Catálogo, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22) · [Edital, §9 e Anexo III](https://www.hacklabglina.com/assets/docs/Edital_Hacklab_Glina_2026.pdf)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
