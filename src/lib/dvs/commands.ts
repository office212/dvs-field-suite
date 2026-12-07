import type { UiLang } from "./types";

/**
 * Command registry behind the ⌘K palette. Anything in the app can add
 * commands: call registerCommands() at module load with a function that
 * returns the current list (it runs every time the palette opens, so it can
 * read fresh state).
 */
export type Command = {
  id: string;
  group: string;
  title: string;
  /** Extra words the fuzzy search should match (synonyms, Hebrew/English twins). */
  keywords?: string;
  hint?: string;
  run: () => void;
};

type Source = (lang: UiLang) => Command[];

const sources: Source[] = [];

export function registerCommands(source: Source) {
  sources.push(source);
}

export function allCommands(lang: UiLang): Command[] {
  const out: Command[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    try {
      for (const command of source(lang)) {
        if (seen.has(command.id)) continue;
        seen.add(command.id);
        out.push(command);
      }
    } catch {
      /* a broken source must not take the palette down */
    }
  }
  return out;
}

/**
 * Small fuzzy scorer: every query character must appear in order. Matches at
 * word starts and consecutive runs score higher; shorter titles win ties.
 * Returns -1 for no match.
 */
export function fuzzyScore(query: string, text: string) {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const s = text.toLowerCase();
  const direct = s.indexOf(q);
  if (direct >= 0) return 1000 - direct * 2 - s.length * 0.1 + (direct === 0 || /\s/.test(s[direct - 1] ?? " ") ? 200 : 0);
  let score = 0;
  let pos = 0;
  let run = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const at = s.indexOf(ch, pos);
    if (at < 0) return -1;
    const wordStart = at === 0 || /[\s\-·:/]/.test(s[at - 1]);
    run = at === pos ? run + 1 : 0;
    score += 10 + run * 6 + (wordStart ? 15 : 0) - Math.min(9, at - pos);
    pos = at + 1;
  }
  return score - s.length * 0.1;
}
