import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const apiKey = process.env.ELEVENLABS_API_KEY;
if (!apiKey) throw new Error("Configure ELEVENLABS_API_KEY para gerar os áudios.");
const voiceId = "GDzHdQOi6jjf8zaXhCYD";
const catalog = JSON.parse(await readFile(resolve(root, "lib/voice-catalog.json"), "utf8"));
const android = resolve(root, "../android/app/src/main/res/raw");
const webCues = resolve(root, "lib/voice-cues.json");
const requested = new Set(process.argv.slice(2));
const items = catalog.filter(item => !requested.size || requested.has(item.id));
if (requested.size && items.length !== requested.size) throw new Error("ID de áudio desconhecido.");

const phrases = {
  wallet_help_buy: [["holdings", "Seu saldo de cotas aparece no quadro verde"], ["buy", "toque em Investir"]],
  wallet_created: [["buy", "Toque em investir"]],
  wallet_buy_help: [["buy", "toque em Investir"]],
  wallet_pending: [["pending", "Toque em Acompanhar pedido"], ["buy", "toque em Investir"]],
};
function cueTimes(id, alignment) {
  const spoken = alignment.characters.join("");
  return phrases[id].map(([action, phrase]) => {
    const start = spoken.indexOf(phrase);
    if (start < 0) throw new Error("Alinhamento ausente: " + id + " / " + phrase);
    const from = alignment.character_start_times_seconds[start];
    const to = alignment.character_end_times_seconds[start + phrase.length - 1];
    if (!(from >= 0 && to > from)) throw new Error("Intervalo inválido: " + id);
    return { action, from, to };
  });
}

const cues = requested.size ? JSON.parse(await readFile(webCues, "utf8")) : {};
const generated = [];
for (const item of items) {
  const response = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + voiceId + "/with-timestamps?output_format=mp3_44100_128", {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_id: "eleven_v4", language_code: "pt",
      text: "[warm, reassuring] " + item.text.replace(/\bEUA\b/g, "Estados Unidos"),
      voice_settings: { stability: 0.5, similarity_boost: 0.8 },
    }),
  });
  if (!response.ok) throw new Error("Falha ao gerar " + item.id + ": HTTP " + response.status);
  const { audio_base64, alignment } = await response.json();
  const bytes = Buffer.from(audio_base64, "base64");
  if (!bytes.length) throw new Error("Áudio vazio: " + item.id);
  if (phrases[item.id]) cues[item.id] = cueTimes(item.id, alignment);
  generated.push({ name: item.id + ".mp3", bytes });
  console.log("Gerado", item.id);
}

// A failed synthesis leaves the installed catalog and its cue timings together.
for (const { name, bytes } of generated) {
  await Promise.all([resolve(root, "public/voice", name), resolve(android, name)].map(path => writeFile(path, bytes)));
}
const json = JSON.stringify(cues, null, 2) + "\n";
await Promise.all([webCues, resolve(android, "voice_cues.json")].map(path => writeFile(path, json)));
await Promise.all([resolve(root, "public/voice"), android].map(directory =>
  rm(resolve(directory, "redeem_progress.mp3"), { force: true })
));
