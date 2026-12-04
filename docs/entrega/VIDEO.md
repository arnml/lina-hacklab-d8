# Como o vídeo do pitch foi feito

O vídeo de 2 minutos e meio segue o arco que a banca avalia: **desafio → solução → por que importa**. Ele mistura três linguagens:
- **Demo:** a interface real da Lina em movimento.
- **Lançamento:** revelação do produto com ritmo e trilha.
- **Explicação:** dados com fonte e diagramas simples.

Tudo é gerado por código. Assim, cada ajuste vira um novo render, sem edição manual.

## Ferramentas

| Etapa | Ferramenta |
|---|---|
| Composição e animação | [Remotion](https://www.remotion.dev) 4 (React → MP4, 1920×1080, 30 fps) |
| Captura da interface | Playwright, gravando a demo pública em tamanho de celular (390×844) e de desktop |
| Narração | ElevenLabs `eleven_v4`, com a **voz clonada do próprio fundador** |
| Trilha e efeitos | ElevenLabs Sound Effects, mais camadas sintetizadas e mixadas com ffmpeg |
| Personagem Luiza | OpenAI Images API, imagens estáticas de uma personagem fictícia |
| Cortes de câmera | Gravações curtas do fundador e uma gravação real do app Android |
| Tipografia e cores | Roboto, a mesma fonte do app, sobre o verde da marca Lina |

## Etapas

1. **Roteiro em 13 blocos** (`PITCH.md`, B01–B13). Cada bloco tem a fala, o visual e a fonte da cena. O script de narração lê o próprio roteiro, então texto e áudio nunca divergem.
2. **Narração.** `generate-vo.mjs` gera um MP3 por bloco com a voz clonada. A duração real de cada áudio define a duração de cada cena, e o vídeo é cortado na fala, não no chute.
3. **Interface real.** `capture-journey.mjs` percorre a jornada completa na demo pública: entrar como Luiza, escolher as cotas, Pix, Banco Aurora, registro, recibo e resgate. O que aparece no vídeo é o produto funcionando, não um mockup.
4. **Personagem.** A Luiza, 55, empresária, é a cliente típica de um gestor como a Glina. As imagens foram geradas com um estilo documental natural, sem cara de banco de imagens. Toda imagem gerada traz a legenda **"Imagem gerada por IA · personagem fictícia"**.
5. **Cortes reais.**
   - O fundador prende na geladeira as "12 palavras" que a Lina elimina.
   - O fundador fala a linha de fechamento.
   - Um Android real mostra a confirmação pelo bloqueio de tela. Esse trecho saiu de uma gravação de teste, revisada quadro a quadro para mostrar só as telas de confirmação, sem nenhum dado pessoal.
6. **Movimento.** As composições Remotion fazem o trabalho visual:
   - celular girando em 3D na revelação;
   - tipografia cinética;
   - cartões de dados com fonte (Banco Central);
   - câmera que acompanha cada toque na interface.
7. **Som.** O desenho de som segue os vídeos de lançamento de produto:
   - uma trilha de fundo que sempre se ouve e abaixa sob a narração, sem sumir;
   - uma subida que leva à revelação e um impacto grave quando a Lina aparece;
   - um pulso leve durante a demo e um acorde quente no final;
   - "whoosh" nas transições e cliques sutis nos toques da interface.

   A mixagem final mira o padrão do YouTube: cerca de −14 LUFS, com pico máximo de −1 dBTP.
8. **Render e revisão.** Cada versão (`draft-v1` … `draft-vN`) foi revisada em quadros-chave. Os retornos do time viravam mudanças no código:
   - fundo verde e fonte do app;
   - imagens mais naturais;
   - Luiza como empresária;
   - começo mais rápido;
   - trilha audível.

## Reproduzir

O projeto do vídeo fica fora deste repositório, porque tem mídia pesada. Com ele em mãos:

```powershell
npm install
node scripts/generate-vo.mjs        # narração (ELEVENLABS_API_KEY e ELEVENLABS_VOICE_ID)
node scripts/capture-journey.mjs    # grava a jornada na demo pública
node scripts/generate-sfx.mjs       # efeitos sonoros (ELEVENLABS_API_KEY)
node scripts/make-score.mjs         # mixa a trilha
npm run render:final                # out/final.mp4
```

As chaves de API vêm de variáveis de ambiente e nunca entram no código.

## Transparência

O uso de IA no vídeo também está declarado em [USO-DE-IA.md](USO-DE-IA.md#vídeo-do-pitch):
- **Personagem e imagens:** a Luiza é fictícia e as imagens dela são geradas por IA.
- **Narração:** a voz é do fundador, clonada com autorização dele próprio.
- **Interface:** as telas são do app real, rodando na demo pública.
