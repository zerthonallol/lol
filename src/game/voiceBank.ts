// Every voice line is a pre-rendered mp3 (Piper TTS + per-character processing, see tools/gen_voice.py).
// Vite inlines them, so the game stays a single index.html.
const files = import.meta.glob("../assets/voice/*/*.mp3", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const bank = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  const m = path.match(/voice\/(ru|en)\/([^/]+)\.mp3$/);
  if (m) bank.set(`${m[1]}/${m[2]}`, url);
}

export const voiceSrc = (lang: "ru" | "en", id: string) => bank.get(`${lang}/${id}`) ?? "";
export const hasVoice = (lang: "ru" | "en", id: string) => bank.has(`${lang}/${id}`);
