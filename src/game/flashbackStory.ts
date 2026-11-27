// The photo flashback: 26 July 1987, the last day of Happy Hills. Lines live in flashbackLines.json
// (shared with tools/gen_voice.py, which renders them to speech).
import data from "./flashbackLines.json";
import type { Lang } from "./story";

export type FbLine = { who: string; name: Record<Lang, string>; ru: string; en: string };
export const FB_LINES = data as Record<string, FbLine>;

/** Subtitle text with the speaker's name (the narrator is the player's own thoughts). */
export function fbSubtitle(id: string, lang: Lang) {
  const l = FB_LINES[id];
  if (!l) return "";
  return l.who === "narr" ? l[lang] : `${l.name[lang]}: ${l[lang]}`;
}
