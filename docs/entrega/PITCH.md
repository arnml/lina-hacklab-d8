# Pitch da Lina (até 3 minutos) — rascunho para revisar

> Roteiro de cerca de 2m40s a ~150 palavras por minuto. Os trechos em **[TELA]** dizem o que mostrar. Os números vêm de [TEMPO.md](TEMPO.md) e das provas do repositório; confira antes de gravar.

## 0:00 – 0:20 · Quem é a Luiza

**[TELA: abertura com a Luiza e o Pix no celular]**

"A Luiza tem 55 anos, usa Pix todo dia e nunca comprou cripto. Ela quer investir em títulos dos Estados Unidos, mas não quer instalar carteira nem guardar doze palavras. O desafio é: do Pix à cota em 60 segundos, sem ela precisar entender de blockchain."

## 0:20 – 1:00 · Do Pix à cota

**[TELA: criar carteira → escolher cotas → Pix → recibo; cronômetro visível]**

"A Lina recebe a Luiza falando: compre cotas com Pix em menos de 20 segundos. Ela cria a carteira escrevendo só o nome; o celular cria a passkey, sem senha nem frase secreta. Se voltar depois, é só tocar em Continuar. Depois escolhe quantas cotas do Tesouro dos EUA quer e vê o valor em reais. Paga com Pix, que aqui é simulado. Repare nos três estados: *Pix aguardando*, *Pix recebido* e *cotas registradas*. Só depois que a rede de teste confirma, o saldo sobe e aparece o recibo, com o link da transação na Sepolia.

Do login ao recibo, a mediana nas nossas medições foi de cerca de 15 segundos na demo publicada, sem contar o toque da digital."

## 1:00 – 1:35 · O que acontece quando algo falha

**[TELA: Pix sem confirmar; rede indisponível e retomada; confirmação duplicada]**

"O que a Luiza mais teme é pagar e ficar sem as cotas. Por isso provamos estas falhas: Pix sem confirmação não emite nada; se a rede cai no meio, o mesmo pedido é retomado e ela não paga de novo; se ela fechar o app na consulta do registro e voltar depois, o pedido está salvo no servidor e continua o mesmo; e se a confirmação chega duas vezes, a cota é emitida uma única vez. Tudo isso está em testes automatizados que qualquer pessoa pode rodar."

## 1:35 – 2:15 · Resgate de verdade, com passkey

**[TELA: tela de resgate com quantidade, valor estimado e destino; toque da digital; link da queima na Sepolia]**

"No resgate, antes de autorizar, a Lina mostra a quantidade, o valor estimado e o destino do Pix. Ela confirma com a digital ou o PIN do celular: é uma passkey, e a assinatura vale só para aquela operação, com aquela quantidade. Então as cotas são queimadas on-chain na Sepolia, o Pix simulado é creditado e o recibo mostra a transação. O Pix é simulado; o token não: emissão, transferência e queima acontecem na rede de teste."

## 2:15 – 2:40 · Honestidade e próximos passos

**[TELA: LIMITATIONS.md]**

"Dizemos o que ainda não é real: a Lina ainda é custodial, quem envia as transações é o emissor, sem Safe nem ERC-4337; e a carteira fica salva só no aparelho, sem conta persistente para entrar em outro. A passkey já funciona na web e no Android, testada em aparelhos reais. O código é público, funciona na web e no Android, e a demo abre no navegador sem cadastro. Lina: do Pix à cota, sem a Luiza precisar saber o que é uma carteira."

---

## Para revisar antes de gravar

- [ ] A saudação diz "menos de 20 segundos"; a mediana medida foi 14,5 s sem o toque da digital. Confira ao gravar e, se passar, troque o áudio (`npm run voice:generate welcome_new`).
- [ ] Confirmar a mediana de tempo gravando de novo no dia (veja [TEMPO.md](TEMPO.md)).
- [ ] Trocar "cerca de 15 segundos" pelo número que aparecer na gravação.
- [ ] Gravar a criação da carteira e o resgate no Android real; se não der, mostre só a web e retire a frase sobre Android.
- [ ] O roteiro cresceu cerca de 15 s (agora ~2m55): confira o tempo ao gravar e corte o bloco "Honestidade" se passar de 3 minutos.
- [ ] Publicar o vídeo (ou slides) e colocar o link na área de Times.
- [ ] Se passar de 3 minutos, corte o bloco "Honestidade" para uma frase.
