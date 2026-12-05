// Roteamento semântico: compara a pergunta com frases de exemplo por embeddings.
// Acima do limiar devolve um audioId permitido; senão null e o modelo decide.
const MODEL = "text-embedding-3-small";
export const THRESHOLD = 0.5;
const MARGIN = 0.03;

// "main" = ajuda principal da tela (primeira opção permitida).
const INTENTS = {
  main: [
    "o que eu posso fazer aqui?", "o que eu faço aqui?", "o que é essa tela?", "como funciona?", "me ajuda",
    "não sei o que fazer", "para que serve isso?", "o que tem aqui?", "pode me explicar essa tela?", "preciso de ajuda",
    "o que que essa tela faz?", "me explica esta tela", "onde eu estou?", "o que significa isso aqui?",
  ],
  wallet_buy_help: [
    "como faço para comprar cotas?", "como eu invisto?", "como compro?", "onde eu invisto meu dinheiro?", "quero investir, o que eu aperto?",
    "como colocar dinheiro nas cotas?", "como aplico?", "qual botão eu toco para comprar?",
  ],
  wallet_pending: [
    "onde está meu pedido?", "como acompanho minha compra?", "cadê minha compra?", "como vejo meu pedido em andamento?", "o que acontece com meu Pix?",
  ],
  wallet_redeem_help: [
    "como faço para resgatar?", "como eu saco meu dinheiro?", "quero tirar meu dinheiro", "como vendo minhas cotas?", "como recebo de volta no Pix?",
  ],
  wallet_transfer_help: [
    "como envio cotas para outra pessoa?", "como transfiro minhas cotas?", "posso mandar cotas para um amigo?", "como passo cotas para outra carteira?",
  ],
  pix_code: [
    "onde está o código do Pix?", "como pago esse Pix?", "como copio o código?", "qual código eu uso para pagar?",
  ],
};
// Pedidos de execução ficam com o modelo (precisam de action_required).
const COMMAND = /\b(compre|pague|resgate|transfira|confirme|cancele)\b|(faz|faca) por mim/;
const normalize = text => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

let indexPromise = null;

async function embed(inputs, apiKey) {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, input: inputs }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("embedding");
  return (await response.json()).data.map(item => item.embedding);
}

function loadIndex(apiKey) {
  indexPromise ??= (async () => {
    const entries = Object.entries(INTENTS).flatMap(([intent, phrases]) => phrases.map(phrase => ({ intent, phrase })));
    const vectors = await embed(entries.map(entry => entry.phrase), apiKey);
    return entries.map((entry, i) => ({ intent: entry.intent, vector: vectors[i] }));
  })().catch(error => { indexPromise = null; throw error; });
  return indexPromise;
}

// Vetores do OpenAI já vêm normalizados: produto escalar = cosseno.
const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * b[i]; return sum; };

export function pickIntent(scores, allowedIds) {
  const best = new Map();
  for (const { intent, score } of scores) {
    const id = intent === "main" ? allowedIds[0] : intent;
    if (!id || id === "action_required" || id === "fallback" || !allowedIds.includes(id)) continue;
    if (!best.has(id) || score > best.get(id)) best.set(id, score);
  }
  const ranked = [...best.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < THRESHOLD) return null;
  if (ranked[1] && ranked[0][1] - ranked[1][1] < MARGIN) return null;
  return ranked[0][0];
}

export async function quickAudioId(transcript, allowedIds, apiKey) {
  if (COMMAND.test(normalize(transcript))) return null;
  try {
    const [index, [query]] = await Promise.all([loadIndex(apiKey), embed([transcript], apiKey)]);
    return pickIntent(index.map(entry => ({ intent: entry.intent, score: dot(entry.vector, query) })), allowedIds);
  } catch {
    return null;
  }
}
