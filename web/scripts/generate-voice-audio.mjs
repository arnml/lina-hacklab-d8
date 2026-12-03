import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) throw new Error("Configure OPENAI_API_KEY no ambiente antes de gerar os áudios.");

const catalog = JSON.parse(await readFile(resolve(root, "lib/voice-catalog.json"), "utf8"));
const outputs = [resolve(root, "public/voice"), resolve(root, "../android/app/src/main/res/raw")];
await mkdir(resolve(root, "../android/app/src/main/assets"), { recursive: true });
await writeFile(resolve(root, "../android/app/src/main/assets/voice-catalog.json"), JSON.stringify(catalog, null, 2) + "\n");

for (const item of catalog) {
  const filename = `${item.id.replaceAll(".", "_")}.mp3`;
  const targets = outputs.map(directory => resolve(directory, filename));
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: "shimmer",
      input: item.text,
      instructions: "Fale em português brasileiro, com voz feminina acolhedora, clara e natural. Ritmo ágil e fluido, sem pausas longas ou entusiasmo exagerado. Pronuncie Pix como 'pix'.",
      response_format: "mp3",
      speed: 1.2,
    }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Falha ao gerar ${item.id} (${response.status}): ${message.slice(0, 300)}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await Promise.all(targets.map(async target => {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }));
  process.stdout.write(`Gerado ${item.id}\n`);
}
