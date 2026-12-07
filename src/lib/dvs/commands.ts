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

/** Run a registered command by id (keyboard shortcuts reuse palette actions). False when it isn't registered. */
export function runCommand(id: string, lang: UiLang): boolean {
  const command = allCommands(lang).find((item) => item.id === id);
  if (!command) return false;
  command.run();
  return true;
}

/* ------------------------------------------------------------------ */
/* Frecency: commands you run often and lately float up in search      */
/* ------------------------------------------------------------------ */

const USE_KEY = "dvs-palette-use";
type Uses = Record<string, { n: number; at: number }>;

function readUses(): Uses {
  try {
    return JSON.parse(localStorage.getItem(USE_KEY) || "{}") as Uses;
  } catch {
    return {};
  }
}

export function recordCommandUse(id: string) {
  const uses = readUses();
  const prev = uses[id];
  uses[id] = { n: (prev?.n ?? 0) + 1, at: Date.now() };
  // Keep the 150 most recent so the store never grows without bound.
  const trimmed = Object.fromEntries(
    Object.entries(uses)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 150),
  );
  try {
    localStorage.setItem(USE_KEY, JSON.stringify(trimmed));
  } catch {
    /* private mode */
  }
}

export function clearCommandUse() {
  try {
    localStorage.removeItem(USE_KEY);
  } catch {
    /* ignore */
  }
}

/** Score bonus (0–120) from how often and how recently a command ran. */
export function frecencyBoosts(): Map<string, number> {
  const out = new Map<string, number>();
  const now = Date.now();
  for (const [id, use] of Object.entries(readUses())) {
    const days = (now - use.at) / 86_400_000;
    const recency = days < 1 ? 1 : days < 7 ? 0.7 : days < 30 ? 0.4 : 0.15;
    out.set(id, Math.min(120, Math.round(Math.log2(1 + use.n) * 30 * recency)));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Matching helpers                                                    */
/* ------------------------------------------------------------------ */

/** Lower case without accents, so "jose" finds "José" and "pena" finds "Peña". */
export function foldText(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/* Typed on the wrong keyboard layout: Hebrew letters on the keys of an
   English word ("פרןמא" is "print"), and the other way round. */
const EN_KEYS = "qwertyuiopasdfghjkl;zxcvbnm,.";
const HE_KEYS = "/'קראטוןםפשדגכעיחלךףזסבהנמצתץ";

export function swapLayout(text: string): string | null {
  let out = "";
  let changed = false;
  for (const ch of text.toLowerCase()) {
    const he = HE_KEYS.indexOf(ch);
    const en = EN_KEYS.indexOf(ch);
    if (he >= 0 && /[֐-׿]/.test(ch)) {
      out += EN_KEYS[he];
      changed = true;
    } else if (en >= 0 && /[a-z]/.test(ch)) {
      out += HE_KEYS[en];
      changed = true;
    } else out += ch;
  }
  return changed ? out : null;
}

/* ------------------------------------------------------------------ */
/* Calculator                                                          */
/* ------------------------------------------------------------------ */

/**
 * Safe arithmetic for the palette: + - * / % ^ ( ), decimals, "x" for times,
 * thousands commas, and a trailing "%"-of ("15% of 240"). No eval. Returns
 * null for anything that isn't a complete expression.
 */
export function evaluateMath(input: string): number | null {
  let src = input.trim().replace(/^=/, "").replace(/[$₪€£]/g, "").replace(/(\d),(?=\d{3}\b)/g, "$1").toLowerCase();
  src = src.replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*/g, "($1/100)*");
  src = src.replace(/×|x/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!src || !/^[\d.+\-*/%^()]+$/.test(src) || !/\d/.test(src)) return null;
  let pos = 0;
  const peek = () => src[pos];
  function number(): number {
    const match = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\./.exec(src.slice(pos));
    if (!match) throw new Error("num");
    pos += match[0].length;
    return Number(match[0]);
  }
  function atom(): number {
    if (peek() === "-") {
      pos++;
      return -atom();
    }
    if (peek() === "+") {
      pos++;
      return atom();
    }
    if (peek() === "(") {
      pos++;
      const v = sum();
      if (peek() !== ")") throw new Error("paren");
      pos++;
      return v;
    }
    let v = number();
    // "15%" on its own is 0.15.
    if (peek() === "%" && !/[\d(]/.test(src[pos + 1] ?? "")) {
      pos++;
      v /= 100;
    }
    return v;
  }
  function power(): number {
    const base = atom();
    if (peek() === "^") {
      pos++;
      return Math.pow(base, power());
    }
    return base;
  }
  function product(): number {
    let v = power();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = src[pos++];
      const rhs = power();
      v = op === "*" ? v * rhs : op === "/" ? v / rhs : v % rhs;
    }
    return v;
  }
  function sum(): number {
    let v = product();
    while (peek() === "+" || peek() === "-") {
      const op = src[pos++];
      const rhs = product();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  try {
    const value = sum();
    if (pos !== src.length || !Number.isFinite(value)) return null;
    return value;
  } catch {
    return null;
  }
}

/** Looks like a phone number someone would want to call (7+ digits). */
export function asPhone(text: string): string | null {
  const t = text.trim();
  if (!/^[+\d][\d\s().\-]{6,}$/.test(t)) return null;
  const digits = t.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 7 ? digits : null;
}

/** Looks like a street address: a house number and a street word. */
export function asAddress(text: string): boolean {
  return /^\d+[a-z]?\s+\S+.*\s(st|street|ave|avenue|blvd|rd|road|dr|drive|ln|lane|pl|place|ct|court|way|pkwy|hwy|ter|terrace|loop|sq)\b/i.test(text.trim()) || /^\d+\s+\S+.*,\s*\S+/.test(text.trim());
}
