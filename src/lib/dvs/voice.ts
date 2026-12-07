import { ACTIONS, CATALOG, HAZARDS, type CatalogItem } from "./content";
import type { JobStep, Unit } from "./types";

/*
 * Hands-free visit commands. This file is pure: it turns what the speech
 * recognizer heard into structured intents and describes them in English and
 * Hebrew. Applying an intent to the store lives with the UI
 * (components/dvs/voice/engine.ts), so this can be checked in plain node.
 *
 * The recognizer is messy: numbers come back as digits or words ("forty two",
 * "ארבעים ושתיים"), units get spelled out ("miles per hour", "מייל לשעה"),
 * "three ninety elbows" may arrive as "390 elbows". The parser normalizes all
 * of that first, then runs a short list of matchers in priority order.
 */

export type VoiceLang = "en" | "he";
export type Reading = "airBefore" | "airAfter";

export type VoiceIntent =
  | { kind: "reading"; which: Reading; value: number; unit?: Unit }
  | { kind: "traverse"; value: number; unit?: Unit; where?: string }
  | { kind: "unit"; unit: Unit }
  | { kind: "co"; value: number }
  | { kind: "duct"; feet: number }
  | { kind: "elbows"; angle: 90 | 45; value: number; add?: boolean }
  | { kind: "hazard"; id: string; on: boolean }
  | { kind: "action"; id: string; on: boolean }
  | { kind: "catalog"; id: string; on: boolean }
  | { kind: "clock"; run: boolean }
  | { kind: "step"; dir: 1 | -1 }
  | { kind: "goto"; step: JobStep }
  | { kind: "note"; text: string }
  | { kind: "safetyAll" }
  | { kind: "save" }
  | { kind: "undo" }
  | { kind: "help" }
  | { kind: "stopListening" };

export type VoiceIntentKind = VoiceIntent["kind"];

/* ------------------------------------------------------------------ */
/* Text normalization                                                  */
/* ------------------------------------------------------------------ */

const FINALS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };

/** Hebrew final letters to their regular form, so "מעוך" and "מעוכה" share a stem. */
function unfinal(word: string) {
  return word.replace(/[ךםןףץ]/g, (ch) => FINALS[ch] ?? ch);
}

const HE_PREFIX = /^[והבלמשכ]/;
const isHebrew = (word: string) => /[֐-׿]/.test(word);

/** Spelled-out units the recognizer produces, mapped to one canonical token. */
const UNIT_PHRASES: [RegExp, string][] = [
  [/cubic (?:feet|foot) (?:per|a|an) minute/g, " cfm "],
  [/(?:feet|foot) (?:per|a|an) minute/g, " fpm "],
  [/(?:miles?|mi) (?:per|an|a) hour/g, " mph "],
  [/(?:kilomet(?:er|re)s?|km) (?:per|an|a) hour/g, " kmh "],
  [/\bc\.? ?f\.? ?m\.?(?=\s|$|\d)/g, " cfm "],
  [/\bcfms\b/g, " cfm "],
  [/\bm\.? ?p\.? ?h\.?(?=\s|$|\d)/g, " mph "],
  [/\bf\.? ?p\.? ?m\.?(?=\s|$|\d)/g, " fpm "],
  [/\bk\.? ?p\.? ?h\.?(?=\s|$|\d)|\bkm ?\/ ?h\b|\bkmh\b/g, " kmh "],
  [/סי[ .-]?אף[ .-]?אמ?ם?/g, " cfm "],
  [/מיילי?ם? (?:לשעה|בשעה)/g, " mph "],
  [/קילומטרי?ם? (?:לשעה|בשעה)|קמ"ש|קמש/g, " kmh "],
  [/(?:רגל|פיט) (?:לדקה|בדקה)/g, " fpm "],
];

const UNIT_TOKENS: Record<string, Unit> = { cfm: "CFM", mph: "MPH", kmh: "km/h", fpm: "FPM" };

/* Number vocabulary. Every word maps to a role; Hebrew forms with the "and"
   prefix (ושתיים) are handled by stripping the ו before lookup. */
type NumRole = "unit" | "teen" | "tens" | "hundred" | "hundreds" | "thousand" | "thousands" | "heTeen" | "half";
const NUM_WORDS: Record<string, [NumRole, number]> = {
  zero: ["unit", 0],
  one: ["unit", 1],
  two: ["unit", 2],
  three: ["unit", 3],
  four: ["unit", 4],
  five: ["unit", 5],
  six: ["unit", 6],
  seven: ["unit", 7],
  eight: ["unit", 8],
  nine: ["unit", 9],
  ten: ["teen", 10],
  eleven: ["teen", 11],
  twelve: ["teen", 12],
  thirteen: ["teen", 13],
  fourteen: ["teen", 14],
  fifteen: ["teen", 15],
  sixteen: ["teen", 16],
  seventeen: ["teen", 17],
  eighteen: ["teen", 18],
  nineteen: ["teen", 19],
  twenty: ["tens", 20],
  thirty: ["tens", 30],
  forty: ["tens", 40],
  fourty: ["tens", 40],
  fifty: ["tens", 50],
  sixty: ["tens", 60],
  seventy: ["tens", 70],
  eighty: ["tens", 80],
  ninety: ["tens", 90],
  hundred: ["hundreds", 100],
  thousand: ["thousands", 1000],
  half: ["half", 0.5],
  אפס: ["unit", 0],
  אחת: ["unit", 1],
  אחד: ["unit", 1],
  שתיים: ["unit", 2],
  שתים: ["unit", 2],
  שניים: ["unit", 2],
  שנים: ["unit", 2],
  שתי: ["unit", 2],
  שני: ["unit", 2],
  שלוש: ["unit", 3],
  שלושה: ["unit", 3],
  שלש: ["unit", 3],
  שלשה: ["unit", 3],
  ארבע: ["unit", 4],
  ארבעה: ["unit", 4],
  חמש: ["unit", 5],
  חמישה: ["unit", 5],
  חמשה: ["unit", 5],
  שש: ["unit", 6],
  שישה: ["unit", 6],
  ששה: ["unit", 6],
  שבע: ["unit", 7],
  שבעה: ["unit", 7],
  שמונה: ["unit", 8],
  תשע: ["unit", 9],
  תשעה: ["unit", 9],
  עשר: ["heTeen", 10],
  עשרה: ["heTeen", 10],
  עשרים: ["tens", 20],
  שלושים: ["tens", 30],
  שלשים: ["tens", 30],
  ארבעים: ["tens", 40],
  חמישים: ["tens", 50],
  חמשים: ["tens", 50],
  שישים: ["tens", 60],
  ששים: ["tens", 60],
  שבעים: ["tens", 70],
  שמונים: ["tens", 80],
  תשעים: ["tens", 90],
  מאה: ["hundred", 100],
  מאתיים: ["hundred", 200],
  מאות: ["hundreds", 100],
  אלף: ["thousand", 1000],
  אלפיים: ["thousand", 2000],
  אלפים: ["thousands", 1000],
  חצי: ["half", 0.5],
};

function numWord(word: string): [NumRole, number] | null {
  const direct = NUM_WORDS[word];
  if (direct) return direct;
  if (word.length > 2 && word.startsWith("ו")) return NUM_WORDS[word.slice(1)] ?? null;
  return null;
}

const DIGIT_WORDS = new Set(["point", "dot", "נקודה"]);

type Tok = { w: string; n?: number };
type Role = NumRole | "digit" | "none";

/**
 * Collapse number words and digit strings into numeric tokens. Grammar is
 * strict on purpose so "three ninety elbows" stays two numbers (3 and 90)
 * while "forty two" and "a hundred and fifty" become one.
 */
function numberize(words: string[]): Tok[] {
  const out: Tok[] = [];
  let total = 0;
  let cur = 0;
  let active = false;
  let last: Role = "none";

  const flush = () => {
    if (active) out.push({ w: String(total + cur), n: total + cur });
    total = 0;
    cur = 0;
    active = false;
    last = "none";
  };
  const start = (value: number, role: Role) => {
    flush();
    cur = value;
    active = true;
    last = role;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = words[i + 1] ?? "";

    if (/^\d+(?:\.\d+)?$/.test(word)) {
      const value = Number(word);
      if (active && ((last as Role) === "hundred" || (last as Role) === "hundreds") && value < 100 && cur % 100 === 0) cur += value;
      else if (active && ((last as Role) === "thousand" || (last as Role) === "thousands") && value < 1000 && cur === 0) cur += value;
      else start(value, "digit");
      if ((last as Role) !== "digit") last = "digit";
      continue;
    }

    // "point five", "42 point 5", "ארבעים נקודה חמש"
    if (DIGIT_WORDS.has(word)) {
      const digits: string[] = [];
      let j = i + 1;
      while (j < words.length) {
        const nw = numWord(words[j]);
        if (/^\d+$/.test(words[j]) && digits.length === 0) {
          digits.push(words[j]);
          j++;
          break;
        }
        if (nw && nw[0] === "unit") {
          digits.push(String(nw[1]));
          j++;
          continue;
        }
        break;
      }
      // "point 150" with nothing before it is a traverse point, not a decimal.
      if (digits.length && (active || digits.join("").length === 1)) {
        const base = active ? total + cur : 0;
        const value = Number(`${Math.trunc(base)}.${digits.join("")}`);
        active = false;
        flush();
        out.push({ w: String(value), n: value });
        i = j - 1;
        continue;
      }
      flush();
      out.push({ w: word });
      continue;
    }

    if (word === "and" && active && (numWord(next) || (next === "a" && words[i + 2] === "half"))) continue;
    if (word === "a" && (next === "hundred" || next === "thousand" || (next === "half" && active))) {
      if (!active) start(0, "digit");
      continue;
    }

    const nw = numWord(word);
    if (!nw) {
      flush();
      out.push({ w: word });
      continue;
    }
    const [role, value] = nw;
    switch (role) {
      case "unit":
        if (active && ((last as Role) === "tens" || (last as Role) === "hundred" || (last as Role) === "hundreds" || (last as Role) === "thousand" || (last as Role) === "thousands") && cur % 10 === 0) {
          cur += value;
          last = "unit";
        } else start(value, "unit");
        break;
      case "teen":
        if (active && ((last as Role) === "hundred" || (last as Role) === "hundreds" || (last as Role) === "thousand" || (last as Role) === "thousands") && cur % 100 === 0) {
          cur += value;
          last = "teen";
        } else start(value, "teen");
        break;
      case "heTeen":
        // שלוש עשרה = 13; a bare עשר is ten.
        if (active && (last as Role) === "unit" && cur % 10 > 0) {
          cur += 10;
          last = "teen";
        } else if (active && ((last as Role) === "hundred" || (last as Role) === "thousand") && cur % 100 === 0) {
          cur += 10;
          last = "teen";
        } else start(10, "teen");
        break;
      case "tens":
        if (active && ((last as Role) === "hundred" || (last as Role) === "hundreds" || (last as Role) === "thousand" || (last as Role) === "thousands") && cur % 100 === 0) {
          cur += value;
          last = "tens";
        } else start(value, "tens");
        break;
      case "hundred":
        // Hebrew מאה / מאתיים: a value on its own, may follow a thousand.
        if (active && ((last as Role) === "thousand" || (last as Role) === "thousands") && cur === 0) {
          cur += value;
          last = "hundred";
        } else start(value, "hundred");
        break;
      case "hundreds":
        // "three hundred", "שלוש מאות", "a hundred"
        if (active && ((last as Role) === "unit" || (last as Role) === "teen" || (last as Role) === "digit") && cur > 0 && cur < 100) {
          cur *= 100;
        } else if (active && (last as Role) === "digit" && cur === 0) {
          cur = 100;
        } else start(100, "hundreds");
        last = "hundreds";
        break;
      case "thousand":
        start(value, "thousand");
        total = value;
        cur = 0;
        break;
      case "thousands":
        if (active && cur > 0 && cur < 1000) {
          total += cur * 1000;
          cur = 0;
        } else if (active && cur === 0 && total === 0) {
          total = 1000;
        } else {
          start(0, "thousands");
          total = 1000;
        }
        last = "thousands";
        break;
      case "half":
        if (active) {
          cur += 0.5;
          const value2 = total + cur;
          flush();
          out.push({ w: String(value2), n: value2 });
        } else out.push({ w: word });
        break;
    }
  }
  flush();
  return out;
}

/** Lower-case, canonical units, digits split from letters, punctuation gone. */
export function normalizeTranscript(input: string): string {
  let s = ` ${input.toLowerCase().normalize("NFKC")} `;
  s = s.replace(/[֑-ׇ]/g, ""); // niqqud and cantillation
  s = s.replace(/[״“”]/g, '"').replace(/[׳‘’`]/g, "'");
  s = s.replace(/(\d),(\d{3})(?!\d)/g, "$1$2"); // 1,200
  s = s.replace(/(\d),(\d)/g, "$1.$2"); // 42,5 (comma decimals)
  for (const [re, rep] of UNIT_PHRASES) s = s.replace(re, rep);
  s = s.replace(/(\d)(cfm|mph|kmh|fpm|ft|feet|m)\b/g, "$1 $2");
  s = s.replace(/([א-ת])-?(\d)/g, "$1 $2"); // ב-90, ב90
  s = s.replace(/(\d)([א-ת])/g, "$1 $2");
  s = s.replace(/(\d)\s*°/g, "$1 degree");
  s = s.replace(/-/g, " ");
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  s = s.replace(/[^\p{L}\p{N}\s.]/gu, " ");
  // "nineties", "90s", "forty fives": an elbow count is coming.
  s = s.replace(/\b(?:nineties|ninetys|90s|90's)\b/g, " 90 elbows ");
  s = s.replace(/\b(?:forty|fourty) ?fives\b|\b45s\b/g, " 45 elbows ");
  const words = s.split(/\s+/).filter(Boolean);
  return numberize(words)
    .map((tok) => tok.w)
    .join(" ");
}

function tokenize(normalized: string): Tok[] {
  return normalized
    .split(" ")
    .filter(Boolean)
    .map((w) => (/^\d+(?:\.\d+)?$/.test(w) ? { w, n: Number(w) } : { w }));
}

/* ------------------------------------------------------------------ */
/* Word matching helpers                                               */
/* ------------------------------------------------------------------ */

/** Does the token equal one of the words, allowing one Hebrew prefix letter (ו, ה, ב, ל...)? */
function isWord(token: string, words: readonly string[]) {
  if (words.includes(token)) return true;
  if (isHebrew(token) && token.length > 2 && HE_PREFIX.test(token)) {
    const bare = token.slice(1);
    if (words.includes(bare)) return true;
    if (bare.length > 2 && HE_PREFIX.test(bare) && words.includes(bare.slice(1))) return true;
  }
  return false;
}

function indexOfWord(toks: Tok[], words: readonly string[], from = 0) {
  for (let i = from; i < toks.length; i++) if (isWord(toks[i].w, words)) return i;
  return -1;
}

function hasWord(toks: Tok[], words: readonly string[]) {
  return indexOfWord(toks, words) >= 0;
}

/** Phrase match on the normalized text (space-delimited, so Hebrew works too). */
function hasPhrase(normalized: string, phrases: readonly string[]) {
  const padded = ` ${normalized} `;
  return phrases.some((p) => padded.includes(` ${p} `));
}

/** The number nearest a keyword: up to `after` tokens after, else `before` tokens before. */
function numberNear(toks: Tok[], idx: number, after = 3, before = 2): { n: number; at: number } | null {
  for (let i = idx + 1; i <= Math.min(toks.length - 1, idx + after); i++) {
    const n = toks[i].n;
    if (n !== undefined) return { n, at: i };
  }
  for (let i = idx - 1; i >= Math.max(0, idx - before); i--) {
    const n = toks[i].n;
    if (n !== undefined) return { n, at: i };
  }
  return null;
}

function unitIn(toks: Tok[], from = 0, to = toks.length): Unit | undefined {
  for (let i = from; i < Math.min(to, toks.length); i++) {
    const unit = UNIT_TOKENS[toks[i].w];
    if (unit) return unit;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Vocabulary                                                          */
/* ------------------------------------------------------------------ */

const W = {
  before: ["before", "initial", "pre", "prior", "beginning", "לפני", "התחלה", "התחלתי"],
  after: ["after", "final", "post", "ending", "אחרי", "סופי", "סוף", "סיום"],
  reading: ["reading", "readings", "read", "point", "traverse", "measure", "measurement", "measured", "קריאה", "מדידה", "מדדתי", "מדידות", "נקודה", "נקודת"],
  unitCmd: ["unit", "units", "switch", "change", "use", "set", "יחידה", "יחידות", "יחידת", "החלף", "תחליף", "עבור", "שנה", "תשנה"],
  co: ["co", "monoxide", "ppm", "פחמן", "חמצני"],
  duct: ["duct", "ducting", "length", "run", "vent", "pipe", "line", "תעלה", "אורך", "צינור", "צנרת"],
  feet: ["feet", "foot", "ft", "רגל", "רגליים", "פיט", "פוט"],
  meters: ["meters", "meter", "metres", "metre", "m", "מטר", "מטרים"],
  elbow: ["elbow", "elbows", "bend", "bends", "turn", "turns", "ברך", "ברכיים", "ברכים", "כיפוף", "כיפופים", "זווית", "זוויות", "קשת", "קשתות"],
  more: ["add", "another", "more", "plus", "extra", "עוד", "הוסף", "תוסיף", "נוספת", "נוסף"],
  clock: ["clock", "timer", "time", "stopwatch", "שעון", "טיימר", "השעון", "זמן"],
  clockOn: ["start", "resume", "begin", "on", "in", "run", "הפעל", "תפעיל", "התחל", "תתחיל", "המשך", "תמשיך"],
  clockOff: ["stop", "pause", "end", "off", "out", "halt", "עצור", "תעצור", "הפסק", "תפסיק", "השהה", "סיים", "תסיים"],
  safety: ["safety", "בטיחות", "הבטיחות"],
  allDone: ["done", "complete", "completed", "finished", "checked", "all", "everything", "ok", "okay", "good", "הושלם", "הושלמה", "בוצע", "בוצעה", "סיימתי", "הכל", "הכול", "תקין", "גמור", "גמרתי", "סמן", "בסדר"],
  next: ["next", "continue", "forward", "onward", "הבא", "הבאה", "הלאה", "קדימה", "המשך"],
  back: ["back", "previous", "prev", "backward", "חזור", "חזרה", "אחורה", "הקודם", "הקודמת", "קודם"],
  goto: ["go", "open", "show", "jump", "goto", "עבור", "פתח", "תפתח", "לך", "תעבור", "הצג", "תראה"],
  negate: ["no", "not", "remove", "clear", "delete", "uncheck", "unmark", "cancel", "without", "הסר", "תסיר", "תוריד", "הורד", "מחק", "תמחק", "אין", "לא", "בלי"],
  actionVerb: ["done", "did", "finished", "complete", "completed", "cleaned", "sealed", "replaced", "installed", "upgraded", "freed", "tested", "verified", "purged", "brushed", "serviced", "performed", "סיימתי", "עשיתי", "בוצע", "ביצעתי", "ניקיתי", "אטמתי", "החלפתי", "התקנתי", "שדרגתי", "שחררתי", "בדקתי", "טיפלתי"],
  hazardWord: ["hazard", "found", "problem", "issue", "danger", "dangerous", "finding", "סכנה", "מפגע", "בעיה", "מצאתי", "ממצא", "יש", "סיכון"],
  catalogVerb: ["add", "charge", "bill", "price", "include", "הוסף", "תוסיף", "חייב", "תחייב", "תמחר", "לחייב"],
};

const STEP_WORDS: Record<JobStep, string[]> = {
  intake: ["intake", "client", "customer", "details", "info", "לקוח", "פרטים", "קליטה"],
  air: ["air", "airflow", "readings", "flow", "meter", "אוויר", "זרימה", "מדידות", "אויר"],
  work: ["work", "findings", "hazards", "job", "עבודה", "ממצאים", "מפגעים"],
  quote: ["quote", "price", "pricing", "invoice", "bill", "estimate", "מחיר", "הצעה", "הצעת", "חשבון", "חשבונית", "תמחור"],
  send: ["send", "finish", "signature", "sign", "report", "certificate", "שליחה", "שלח", "חתימה", "דוח", "תעודה", "סיום"],
};

/** Spoken shorthands for each hazard, action and add-on; names are matched too. */
const SYNONYMS: Record<string, string[]> = {
  h1: ["heavy lint", "lots of lint", "lot of lint", "so much lint", "lint buildup", "lint build up", "full of lint", "clogged", "packed", "blocked with lint", "הרבה מוך", "מוך כבד", "הצטברות מוך", "מלא מוך", "סתום"],
  h2: ["crushed", "kinked", "crushed transition", "kinked hose", "crushed hose", "flattened", "squashed", "מעוך", "מקופל", "צינור מעוך", "צינור מקופל", "מעוכה"],
  h3: ["foil", "vinyl", "flex hose", "foil hose", "plastic hose", "slinky", "flexible", "ויניל", "פלסטיק", "צינור גמיש", "אלומיניום דק", "נייר כסף"],
  h4: ["stuck damper", "clogged damper", "damper stuck", "flap stuck", "stuck flap", "מדף תקוע", "דש תקוע", "מדף סתום"],
  h5: ["bird screen", "screen", "mesh", "bird guard", "rodent screen", "רשת ציפורים", "רשת"],
  h6: ["unsealed", "gap", "unsealed wall", "open penetration", "hole in the wall", "draft", "לא אטום", "חדירת קיר", "חור בקיר", "לא אטומה"],
  h7: ["moisture", "condensation", "water", "wet", "damp", "לחות", "עיבוי", "מים", "רטוב", "רטיבות"],
  h8: ["bird nest", "nest", "birds nest", "rodent nest", "mouse", "mice", "rodent", "rat", "קן", "קן ציפור", "קן ציפורים", "ציפור", "מכרסם", "עכבר", "עכברים"],
  h9: ["disconnected", "came apart", "separated", "fell off", "loose duct", "מנותק", "מנותקת", "התנתק", "התנתקה", "נפל"],
  a1: ["brush", "brushing", "brushed", "rotary brush", "vacuum", "extraction", "cleaned the line", "cleaning", "מברשת", "הברשה", "שאיבה", "שאבתי", "ניקיתי", "ניקוי"],
  a2: ["blower", "blow out", "blew out", "purge", "turbo", "air purge", "מפוח", "טורבו", "ניפוח", "ניפחתי", "נשיפה"],
  a3: ["new transition", "upgraded transition", "replaced transition", "semi rigid", "transition upgrade", "שדרוג צינור", "צינור חדש", "חצי קשיח", "החלפתי צינור"],
  a4: ["sealed", "sealed wall", "fireblock", "copper mesh", "foam", "seal", "אטמתי", "איטום", "רשת נחושת", "קצף", "אטמתי קיר"],
  a5: ["lint trap", "trap housing", "lint screen", "filter", "מלכודת מוך", "מסנן", "פילטר", "בית מלכודת"],
  a6: ["hood", "weather hood", "new hood", "replaced hood", "vent cap", "מכסה", "מכסה חיצוני", "כובע"],
  a7: ["gas check", "gas connection", "backpressure", "back pressure", "checked gas", "leak test", "גז", "בדיקת גז", "לחץ נגדי", "חיבור גז"],
  a8: ["freed damper", "damper freed", "fixed damper", "damper tested", "damper", "שחררתי מדף", "מדף", "דש", "תיקנתי מדף"],
  c4: ["transition", "semi rigid transition", "new transition", "צינור חצי קשיח", "צינור חדש"],
  c5: ["wall seal", "fireblock", "copper mesh", "איטום קיר", "רשת נחושת"],
  c6: ["hood", "vent hood", "pest guard", "new hood", "מכסה", "מגן מזיקים", "מכסה חדש"],
  c7: ["bird nest", "nest removal", "nest extraction", "sanitizing", "הוצאת קן", "קן", "חיטוי"],
  c8: ["diagnostic", "service call", "אבחון", "דמי אבחון"],
  c9: ["after hours", "emergency", "rush", "חירום", "אחרי שעות"],
};

const STOP = new Set([
  "the", "a", "an", "of", "and", "or", "that", "s", "its", "so", "in", "on", "at", "to", "with", "is", "was", "it", "for", "my", "this", "that", "there", "i", "we", "has", "have", "very",
  "של", "את", "עם", "בבקשה", "על", "יש", "זה", "הוא", "היא", "או", "גם", "כל", "מאוד", "וגם", "אני", "לי",
]);

/** Talking to someone else ("hand me the brush"), not to the app. */
const REQUEST = new Set(["can", "could", "hand", "give", "bring", "pass", "grab", "where", "get", "need", "תביא", "תביאי", "תן", "תני", "תעביר", "איפה", "צריך"]);

function stem(word: string) {
  let w = unfinal(word);
  if (isHebrew(w)) {
    if (w.length > 4 && /(ים|ות)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && /[הת]$/.test(w)) w = w.slice(0, -1);
    return w;
  }
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

function editDistanceAtMostOne(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Stemmed content-word forms of one token (with and without a Hebrew prefix). */
function forms(token: string): string[] {
  const out = [stem(token)];
  if (isHebrew(token) && token.length > 3 && HE_PREFIX.test(token)) out.push(stem(token.slice(1)));
  return out;
}

function tokenMatches(spoken: string[], target: string) {
  return spoken.some((s) => s === target || (target.length >= 5 && s.length >= 5 && editDistanceAtMostOne(s, target)));
}

function contentWords(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
}

type Candidate = { id: string; group: "hazard" | "action" | "catalog"; names: string[] };

function candidates(catalog: CatalogItem[]): Candidate[] {
  return [
    ...HAZARDS.map((item) => ({ id: item.id, group: "hazard" as const, names: [item.name.en, item.name.he] })),
    ...ACTIONS.map((item) => ({ id: item.id, group: "action" as const, names: [item.name.en, item.name.he] })),
    ...catalog.filter((item) => item.group === "addon").map((item) => ({ id: item.id, group: "catalog" as const, names: [item.name.en, item.name.he] })),
  ];
}

/**
 * Score how well the spoken words match a hazard / action / add-on. A full
 * synonym hit is strong (and longer synonyms win); matching words of the
 * official name adds weaker evidence.
 */
function scoreCandidate(spokenForms: string[][], cand: Candidate) {
  let best = 0;
  for (const syn of SYNONYMS[cand.id] ?? []) {
    const parts = contentWords(syn).map(stem);
    if (!parts.length) continue;
    if (parts.every((p) => spokenForms.some((f) => tokenMatches(f, p)))) best = Math.max(best, 2 + parts.length);
  }
  let nameHits = 0;
  const seen = new Set<string>();
  for (const name of cand.names) {
    for (const word of contentWords(name)) {
      const s = stem(word);
      if (s.length < 3 || seen.has(s)) continue;
      seen.add(s);
      if (spokenForms.some((f) => tokenMatches(f, s))) nameHits++;
    }
  }
  return best + nameHits * 0.75;
}

/* ------------------------------------------------------------------ */
/* Matchers                                                            */
/* ------------------------------------------------------------------ */

export type ParseOptions = {
  /** Catalog lines to match "add ..." against. Defaults to the built-in list. */
  catalog?: CatalogItem[];
};

const NOTE_RE =
  /^\s*(?:(?:add|new|take|make|write)\s+(?:a\s+)?)?(?:note|notes|memo|comment)\s*(?:that\s+|:|,|-)?\s*(.*)$|^\s*(?:הוסף\s+|תוסיף\s+|כתוב\s+|תכתוב\s+|רשום\s+|תרשום\s+)?(?:הערה|הערות|פתק)\s*(?:ש|:|,|-)?\s*(.*)$|^\s*(?:תרשום|רשום|תכתוב|כתוב)\s*(?::|,|-)?\s*(.+)$/i;

function matchNote(raw: string): VoiceIntent | null {
  const m = raw.match(NOTE_RE);
  if (!m) return null;
  // "תרשום שהלקוח..." : the ש there is "that", not part of the note.
  const text = (m[1] ?? m[2] ?? m[3] ?? "").trim().replace(/^ש(?=ה[א-ת])/, "");
  if (!text) return null;
  const clean = text.charAt(0).toUpperCase() + text.slice(1);
  return { kind: "note", text: clean };
}

function matchSimple(norm: string, toks: Tok[]): VoiceIntent | null {
  if (toks.length <= 4 && (hasPhrase(norm, ["undo", "undo that", "scratch that", "oops", "go back one", "cancel that", "never mind", "nevermind"]) || hasWord(toks, ["בטל", "ביטול", "תבטל", "אופס", "טעות"]))) {
    return { kind: "undo" };
  }
  if (toks.length <= 5 && (hasPhrase(norm, ["help", "voice help", "what can i say", "commands", "show commands"]) || hasWord(toks, ["עזרה", "פקודות"]))) {
    return { kind: "help" };
  }
  if (["stop", "עצור", "תפסיק", "די"].includes(norm)) return { kind: "stopListening" };
  if (toks.length <= 4 && (hasPhrase(norm, ["stop listening", "stop voice", "mic off", "microphone off", "go to sleep", "that's all", "thats all"]) || hasPhrase(norm, ["תפסיק להקשיב", "הפסק להקשיב", "עצור הקשבה", "כבה מיקרופון", "סיימנו"]))) {
    return { kind: "stopListening" };
  }
  if (toks.length <= 4 && (hasPhrase(norm, ["save", "save job", "save the job", "save visit", "save it", "save this job"]) || hasWord(toks, ["שמור", "תשמור", "לשמור", "שמירה"]))) {
    return { kind: "save" };
  }
  return null;
}

function matchReadings(toks: Tok[]): VoiceIntent[] {
  const out: VoiceIntent[] = [];
  const used = new Set<number>();
  for (const [which, words] of [
    ["airBefore", W.before],
    ["airAfter", W.after],
  ] as const) {
    const idx = indexOfWord(toks, words);
    if (idx < 0) continue;
    // Prefer the number after the keyword; only look back if nothing follows.
    let hit: { n: number; at: number } | null = null;
    for (let i = idx + 1; i <= Math.min(toks.length - 1, idx + 4); i++) {
      if (isWord(toks[i].w, which === "airBefore" ? W.after : W.before)) break;
      if (toks[i].n !== undefined && !used.has(i)) {
        hit = { n: toks[i].n!, at: i };
        break;
      }
    }
    if (!hit) {
      const back = idx - 1;
      if (back >= 0 && toks[back].n !== undefined && !used.has(back)) hit = { n: toks[back].n!, at: back };
    }
    if (!hit) continue;
    used.add(hit.at);
    out.push({ kind: "reading", which, value: hit.n, unit: unitIn(toks, hit.at, hit.at + 3) });
  }
  return out.sort((a, b) => (a.kind === "reading" && b.kind === "reading" && a.which === "airBefore" ? -1 : 1));
}

function matchTraverse(toks: Tok[]): VoiceIntent | null {
  const idx = indexOfWord(toks, W.reading);
  if (idx < 0) return null;
  const hit = numberNear(toks, idx, 3, 1);
  if (!hit) return null;
  const whereIdx = toks.findIndex((t, i) => i > hit.at && ["at", "near", "by", "from", "ב", "ליד", "על", "מה"].includes(t.w));
  let where: string | undefined;
  if (whereIdx >= 0) {
    where = toks
      .slice(whereIdx + 1)
      .filter((t) => !UNIT_TOKENS[t.w])
      .map((t) => t.w)
      .filter((w) => w !== "the")
      .join(" ")
      .trim() || undefined;
  } else {
    // Hebrew glues "at" on: "בתעלה", "במכסה".
    const glued = toks.slice(hit.at + 1).find((t) => /^ב[א-ת]{2,}/.test(t.w) && !UNIT_TOKENS[t.w]);
    if (glued) where = glued.w.slice(1);
  }
  return { kind: "traverse", value: hit.n, unit: unitIn(toks, hit.at, hit.at + 3), where };
}

function matchCo(toks: Tok[], norm: string): VoiceIntent | null {
  const idx = toks.findIndex((t) => t.w === "co" || t.w === "ppm" || t.w === "monoxide" || t.w === "פחמן");
  if (idx < 0 && !hasPhrase(norm, ["סי או"])) return null;
  const at = idx >= 0 ? idx : toks.findIndex((t) => t.w === "או");
  const hit = numberNear(toks, at, 4, 2);
  if (!hit) return null;
  return { kind: "co", value: hit.n };
}

function matchUnit(toks: Tok[]): VoiceIntent | null {
  const unit = unitIn(toks);
  if (!unit) return null;
  const hasNumber = toks.some((t) => t.n !== undefined);
  if (hasNumber) return null;
  // A bare "mph" or "unit mph" / "switch to cfm" / "יחידה מייל לשעה".
  const extra = toks.filter((t) => !UNIT_TOKENS[t.w] && !isWord(t.w, W.unitCmd) && !["to", "in", "the", "ל", "את", "ב"].includes(t.w));
  if (extra.length > 1) return null;
  return { kind: "unit", unit };
}

function matchElbows(toks: Tok[]): Extract<VoiceIntent, { kind: "elbows" }> | null {
  const idx = indexOfWord(toks, W.elbow);
  if (idx < 0) return null;
  const lo = Math.max(0, idx - 3);
  const hi = Math.min(toks.length - 1, idx + 4);
  const nums: { n: number; at: number; d: number }[] = [];
  for (let i = lo; i <= hi; i++) {
    const n = toks[i].n;
    if (n !== undefined) nums.push({ n, at: i, d: Math.abs(i - idx) });
  }
  const add = toks.slice(Math.max(0, idx - 3), idx).some((t) => isWord(t.w, W.more)) || (idx > 0 && isWord(toks[0].w, W.more));
  const forty5 = toks.some((t) => t.w === "45");
  let angle: 90 | 45 = forty5 ? 45 : 90;
  let count: number | undefined;

  const angleTok = nums.find((x) => x.n === 90 || x.n === 45);
  if (angleTok) angle = angleTok.n as 90 | 45;
  const others = nums.filter((x) => x !== angleTok).sort((a, b) => a.d - b.d);
  if (others.length) count = others[0].n;
  else if (!angleTok && nums.length === 0) count = add ? 1 : undefined;
  else if (angleTok) count = 1; // "a ninety elbow"
  // "390 elbows" heard for "three ninety elbows": peel the angle off.
  if (others.length && angleTok === undefined) {
    const raw = String(others[0].n);
    if (/^[1-9](90|45)$/.test(raw)) {
      angle = Number(raw.slice(1)) as 90 | 45;
      count = Number(raw[0]);
    }
  }
  if (toks.some((t) => ["no", "zero", "אין", "בלי"].includes(t.w)) && !nums.length) count = 0;
  if (count === undefined || count < 0 || count > 40 || !Number.isInteger(count)) return null;
  return add ? { kind: "elbows", angle, value: count, add: true } : { kind: "elbows", angle, value: count };
}

function matchDuct(toks: Tok[]): VoiceIntent | null {
  // "22 feet", "22 רגל" (number right before the unit word)
  for (let i = 1; i < toks.length; i++) {
    const meters = isWord(toks[i].w, W.meters);
    if ((isWord(toks[i].w, W.feet) || (meters && hasWord(toks, W.duct))) && toks[i - 1].n !== undefined) {
      const n = toks[i - 1].n!;
      return { kind: "duct", feet: meters ? Math.round(n * 3.281) : Math.round(n) };
    }
  }
  const idx = indexOfWord(toks, W.duct);
  if (idx < 0) return null;
  const hit = numberNear(toks, idx, 3, 2);
  if (!hit) return null;
  const meters = toks.slice(hit.at + 1, hit.at + 2).some((t) => isWord(t.w, W.meters));
  return { kind: "duct", feet: meters ? Math.round(hit.n * 3.281) : Math.round(hit.n) };
}

function matchClock(toks: Tok[], norm: string): VoiceIntent | null {
  if (hasPhrase(norm, ["clock in", "punch in"])) return { kind: "clock", run: true };
  if (hasPhrase(norm, ["clock out", "punch out"])) return { kind: "clock", run: false };
  if (!hasWord(toks, W.clock)) return null;
  if (hasWord(toks, W.clockOff)) return { kind: "clock", run: false };
  if (hasWord(toks, W.clockOn)) return { kind: "clock", run: true };
  return null;
}

function matchSafety(toks: Tok[]): VoiceIntent | null {
  if (!hasWord(toks, W.safety)) return null;
  if (hasWord(toks, W.allDone)) return { kind: "safetyAll" };
  return null;
}

function matchSteps(toks: Tok[]): VoiceIntent | null {
  if (toks.length <= 3) {
    const filler = ["step", "page", "screen", "go", "the", "please", "בבקשה", "שלב", "מסך", "לשלב", "השלב", "ל"];
    const rest = toks.filter((t) => !isWord(t.w, filler) && !filler.includes(t.w));
    if (rest.length === 1 && isWord(rest[0].w, W.next)) return { kind: "step", dir: 1 };
    if (rest.length === 1 && isWord(rest[0].w, W.back)) return { kind: "step", dir: -1 };
    if (rest.length === 2 && rest[0].w === "go" && rest[1].w === "back") return { kind: "step", dir: -1 };
    if (rest.length === 0 && toks.some((t) => t.w === "go") && toks.some((t) => t.w === "back")) return { kind: "step", dir: -1 };
  }
  if (toks.length > 5) return null;
  const verb = indexOfWord(toks, W.goto);
  const lead = verb >= 0 ? verb + 1 : 0;
  if (verb < 0 && toks.length > 2) return null;
  for (let i = lead; i < toks.length; i++) {
    for (const [step, words] of Object.entries(STEP_WORDS) as [JobStep, string[]][]) {
      if (isWord(toks[i].w, words)) {
        if (verb < 0 && toks.length > 1 && !["step", "screen", "page", "שלב", "מסך"].some((w) => toks.some((t) => t.w === w))) continue;
        return { kind: "goto", step };
      }
    }
  }
  return null;
}

function matchThing(toks: Tok[], catalog: CatalogItem[]): VoiceIntent | null {
  const negate = toks.slice(0, 3).some((t) => isWord(t.w, W.negate));
  const actionVerb = toks.some((t) => isWord(t.w, W.actionVerb));
  const hazardWord = toks.some((t) => isWord(t.w, W.hazardWord));
  const catalogVerb = toks.length > 0 && isWord(toks[0].w, W.catalogVerb);

  const spokenForms = toks.filter((t) => t.n === undefined && !STOP.has(t.w)).map((t) => forms(t.w));
  if (!spokenForms.length) return null;

  let best: { cand: Candidate; score: number } | null = null;
  for (const cand of candidates(catalog)) {
    let score = scoreCandidate(spokenForms, cand);
    if (score <= 0) continue;
    if (cand.group === "catalog") score = catalogVerb ? score + 2 : score - 3;
    if (cand.group === "action" && actionVerb) score += 1.5;
    if (cand.group === "hazard" && hazardWord) score += 1.5;
    if (cand.group === "hazard" && actionVerb && !hazardWord) score -= 1;
    if (!best || score > best.score) best = { cand, score };
  }
  const prefixed = hazardWord || actionVerb || catalogVerb;
  // Without a cue word, only short phrases count: in continuous mode the mic
  // also hears small talk ("hand me the brush").
  if (!prefixed && toks.some((t) => REQUEST.has(t.w))) return null;
  if (!prefixed && toks.filter((t) => !STOP.has(t.w) && t.w.length > 1).length > 3) return null;
  const threshold = prefixed ? 1.5 : 2.5;
  if (!best || best.score < threshold) return null;
  const { cand } = best;
  return { kind: cand.group, id: cand.id, on: !negate };
}

/** Split one utterance into separate commands ("before 42 then after 168"). */
function splitSegments(raw: string) {
  return raw
    .split(/\s*(?:[;\n]|,\s+(?=\D)|\b(?:and then|then|also|next one)\b|(?:^|\s)(?:ואז|אחר כך|אחרי זה|וגם)(?=\s|$))\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * People read 155 as "one fifty five". The number grammar keeps that as 1 and
 * 55 (so "three ninety elbows" survives); outside elbow talk, glue them back.
 */
function mergeColloquial(toks: Tok[]): Tok[] {
  if (hasWord(toks, W.elbow)) return toks;
  const out: Tok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i].n;
    const b = toks[i + 1]?.n;
    if (a !== undefined && b !== undefined && Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 9 && b >= 10 && b <= 99) {
      const n = a * 100 + b;
      out.push({ w: String(n), n });
      i++;
      continue;
    }
    out.push(toks[i]);
  }
  return out;
}

function parseSegment(raw: string, opts: ParseOptions): VoiceIntent[] {
  const norm = normalizeTranscript(raw);
  const toks = mergeColloquial(tokenize(norm));
  if (!toks.length) return [];
  const simple = matchSimple(norm, toks);
  if (simple) return [simple];
  const safety = matchSafety(toks);
  if (safety) return [safety];
  const clock = matchClock(toks, norm);
  if (clock) return [clock];
  const readings = matchReadings(toks);
  if (readings.length) return readings;
  const elbows = matchElbows(toks);
  if (elbows) {
    // "duct 22 feet with three elbows" carries both.
    const withoutElbows = toks.filter((t) => !isWord(t.w, W.elbow));
    const duct = withoutElbows.some((t) => isWord(t.w, W.feet) || isWord(t.w, W.duct)) ? matchDuct(withoutElbows) : null;
    return duct ? [duct, elbows] : [elbows];
  }
  const co = matchCo(toks, norm);
  if (co) return [co];
  const traverse = matchTraverse(toks);
  if (traverse) return [traverse];
  const duct = matchDuct(toks);
  if (duct) return [duct];
  const unit = matchUnit(toks);
  if (unit) return [unit];
  const step = matchSteps(toks);
  if (step) return [step];
  const thing = matchThing(toks, opts.catalog ?? CATALOG);
  if (thing) return [thing];
  return [];
}

/**
 * Turn one recognizer transcript into intents. Empty when nothing was
 * understood. A note swallows the whole utterance (so "note: check the
 * damper then call back" stays one note).
 */
export function parseVoice(transcript: string, opts: ParseOptions = {}): VoiceIntent[] {
  const raw = transcript.trim();
  if (!raw) return [];
  const note = matchNote(raw);
  if (note) return [note];
  const out: VoiceIntent[] = [];
  for (const segment of splitSegments(raw)) out.push(...parseSegment(segment, opts));
  return out;
}

/* ------------------------------------------------------------------ */
/* Descriptions                                                        */
/* ------------------------------------------------------------------ */

const STEP_NAMES: Record<JobStep, [string, string]> = {
  intake: ["Client", "לקוח"],
  air: ["Airflow", "זרימת אוויר"],
  work: ["Work", "עבודה"],
  quote: ["Price", "מחיר"],
  send: ["Send", "שליחה"],
};

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** "42 CFM" inside Hebrew text: isolate it so it doesn't render as "CFM 42". */
function ltr(text: string, lang: VoiceLang) {
  return lang === "he" ? `\u2066${text}\u2069` : text;
}

function itemName(id: string, lang: VoiceLang, catalog: CatalogItem[]) {
  const item = HAZARDS.find((x) => x.id === id) ?? ACTIONS.find((x) => x.id === id) ?? catalog.find((x) => x.id === id);
  if (!item) return id;
  const name = lang === "he" ? item.name.he : item.name.en;
  // Keep spoken confirmations short: drop the parenthetical and long tails.
  return name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+—.*$/, "");
}

export type DescribeContext = { unit?: Unit; catalog?: CatalogItem[] };

/** One short line for the pill and the spoken confirmation. */
export function describeIntent(intent: VoiceIntent, lang: VoiceLang, ctx: DescribeContext = {}): string {
  const he = lang === "he";
  const L = (en: string, hebrew: string) => (he ? hebrew : en);
  const catalog = ctx.catalog ?? CATALOG;
  switch (intent.kind) {
    case "reading": {
      const unit = intent.unit ?? ctx.unit ?? "CFM";
      return `${intent.which === "airBefore" ? L("Before", "לפני") : L("After", "אחרי")}: ${ltr(`${fmt(intent.value)} ${unit}`, lang)}`;
    }
    case "traverse": {
      const unit = intent.unit ?? ctx.unit ?? "CFM";
      const where = intent.where ? ` ${L("at", "ב")}${he ? "" : " "}${intent.where}` : "";
      return `${L("Traverse point", "נקודת מדידה")}: ${ltr(`${fmt(intent.value)} ${unit}`, lang)}${where}`;
    }
    case "unit":
      return `${L("Unit", "יחידה")}: ${ltr(intent.unit, lang)}`;
    case "co":
      return ltr(`CO: ${fmt(intent.value)} ppm`, lang);
    case "duct":
      return `${L("Duct", "תעלה")}: ${intent.feet} ${L("ft", "רגל")}`;
    case "elbows": {
      const label = intent.angle === 90 ? L("90° elbows", "ברכיים 90°") : L("45° elbows", "ברכיים 45°");
      return intent.add ? `${label}: +${intent.value}` : `${label}: ${intent.value}`;
    }
    case "hazard":
      return `${intent.on ? L("Hazard", "מפגע") : L("Removed hazard", "הוסר מפגע")}: ${itemName(intent.id, lang, catalog)}`;
    case "action":
      return `${intent.on ? L("Done", "בוצע") : L("Unmarked", "בוטל")}: ${itemName(intent.id, lang, catalog)}`;
    case "catalog":
      return `${intent.on ? L("Added", "נוסף") : L("Removed", "הוסר")}: ${itemName(intent.id, lang, catalog)}`;
    case "clock":
      return intent.run ? L("Clock started", "השעון הופעל") : L("Clock stopped", "השעון נעצר");
    case "step":
      return intent.dir === 1 ? L("Next step", "השלב הבא") : L("Previous step", "השלב הקודם");
    case "goto":
      return `${L("Go to", "מעבר ל")}${he ? "" : " "}${he ? STEP_NAMES[intent.step][1] : STEP_NAMES[intent.step][0]}`;
    case "note":
      return `${L("Note", "הערה")}: ${intent.text}`;
    case "safetyAll":
      return L("Safety checklist complete", "רשימת הבטיחות הושלמה");
    case "save":
      return L("Job saved", "העבודה נשמרה");
    case "undo":
      return L("Undone", "בוטל");
    case "help":
      return L("Voice commands", "פקודות קוליות");
    case "stopListening":
      return L("Stopped listening", "ההקשבה הופסקה");
  }
}

/** What to say back. Shorter than the pill text where the pill is wordy. */
export function speakText(intent: VoiceIntent, lang: VoiceLang, ctx: DescribeContext = {}): string {
  if (intent.kind === "note") return lang === "he" ? "הערה נוספה" : "Note added";
  return describeIntent(intent, lang, ctx)
    .replace(/[\u2066-\u2069]/g, "")
    .replace(/°/g, lang === "he" ? "" : " degree")
    .replace(/: /, ", ");
}

/* ------------------------------------------------------------------ */
/* Examples: the help sheet shows them, and the node check runs them.  */
/* ------------------------------------------------------------------ */

export type VoiceExample = {
  lang: VoiceLang;
  say: string;
  /** Expected intents (compared field by field; omitted fields are not checked). */
  expect: Partial<VoiceIntent>[];
  /** Starts a group on the help sheet, under this heading. */
  help?: string;
  /** A recognizer oddity worth testing but not worth teaching. */
  quirk?: boolean;
};

export const VOICE_EXAMPLES: VoiceExample[] = [
  /* English: readings */
  { lang: "en", say: "before 42", expect: [{ kind: "reading", which: "airBefore", value: 42 }], help: "Air readings" },
  { lang: "en", say: "after 168", expect: [{ kind: "reading", which: "airAfter", value: 168 }], help: "Air readings" },
  { lang: "en", say: "before forty two", expect: [{ kind: "reading", which: "airBefore", value: 42 }] },
  { lang: "en", say: "Before is forty-two CFM.", quirk: true, expect: [{ kind: "reading", which: "airBefore", value: 42, unit: "CFM" }] },
  { lang: "en", say: "after a hundred and sixty eight", expect: [{ kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "en", say: "after one hundred sixty eight c f m", quirk: true, expect: [{ kind: "reading", which: "airAfter", value: 168, unit: "CFM" }] },
  { lang: "en", say: "before 4.5 miles per hour", quirk: true, expect: [{ kind: "reading", which: "airBefore", value: 4.5, unit: "MPH" }] },
  { lang: "en", say: "before four point five mph", expect: [{ kind: "reading", which: "airBefore", value: 4.5, unit: "MPH" }] },
  { lang: "en", say: "before 42 after 168", expect: [{ kind: "reading", which: "airBefore", value: 42 }, { kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "en", say: "before 42 and then after 168", expect: [{ kind: "reading", which: "airBefore", value: 42 }, { kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "en", say: "42 before", quirk: true, expect: [{ kind: "reading", which: "airBefore", value: 42 }] },
  { lang: "en", say: "final reading 1,250 feet per minute", quirk: true, expect: [{ kind: "reading", which: "airAfter", value: 1250, unit: "FPM" }] },
  { lang: "en", say: "reading 150 at the hood", expect: [{ kind: "traverse", value: 150, where: "hood" }], help: "Traverse point" },
  { lang: "en", say: "point 150", quirk: true, expect: [{ kind: "traverse", value: 150 }] },
  { lang: "en", say: "add reading one fifty five", expect: [{ kind: "traverse", value: 155 }] },
  { lang: "en", say: "after one sixty eight", quirk: true, expect: [{ kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "en", say: "Before: 42 CFM. After: 168 CFM.", quirk: true, expect: [{ kind: "reading", which: "airBefore", value: 42 }, { kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "en", say: "before forty two point five", quirk: true, expect: [{ kind: "reading", which: "airBefore", value: 42.5 }] },
  { lang: "en", say: "after twelve hundred fpm", expect: [{ kind: "reading", which: "airAfter", value: 1200, unit: "FPM" }] },
  { lang: "en", say: "after 2 thousand 50", quirk: true, expect: [{ kind: "reading", which: "airAfter", value: 2050 }] },
  { lang: "en", say: "unit mph", expect: [{ kind: "unit", unit: "MPH" }], help: "Unit" },
  { lang: "en", say: "switch to miles per hour", expect: [{ kind: "unit", unit: "MPH" }] },
  { lang: "en", say: "units CFM", expect: [{ kind: "unit", unit: "CFM" }] },
  { lang: "en", say: "kilometers per hour", expect: [{ kind: "unit", unit: "km/h" }] },
  { lang: "en", say: "CO 5 ppm", expect: [{ kind: "co", value: 5 }] },
  /* English: system */
  { lang: "en", say: "duct 22 feet", expect: [{ kind: "duct", feet: 22 }], help: "Duct length" },
  { lang: "en", say: "duct length twenty two", expect: [{ kind: "duct", feet: 22 }] },
  { lang: "en", say: "18 ft", expect: [{ kind: "duct", feet: 18 }] },
  { lang: "en", say: "duct 6 meters", expect: [{ kind: "duct", feet: 20 }] },
  { lang: "en", say: "three ninety elbows", expect: [{ kind: "elbows", angle: 90, value: 3 }], help: "Elbows" },
  { lang: "en", say: "390 elbows", quirk: true, expect: [{ kind: "elbows", angle: 90, value: 3 }] },
  { lang: "en", say: "3 nineties", expect: [{ kind: "elbows", angle: 90, value: 3 }] },
  { lang: "en", say: "two forty fives", expect: [{ kind: "elbows", angle: 45, value: 2 }] },
  { lang: "en", say: "two 45 degree elbows", expect: [{ kind: "elbows", angle: 45, value: 2 }] },
  { lang: "en", say: "elbows 4", expect: [{ kind: "elbows", angle: 90, value: 4 }] },
  { lang: "en", say: "add an elbow", expect: [{ kind: "elbows", angle: 90, value: 1, add: true }] },
  { lang: "en", say: "two elbows", expect: [{ kind: "elbows", angle: 90, value: 2 }] },
  { lang: "en", say: "elbows three nineties", expect: [{ kind: "elbows", angle: 90, value: 3 }] },
  { lang: "en", say: "no elbows", quirk: true, expect: [{ kind: "elbows", value: 0 }] },
  { lang: "en", say: "duct 22 feet with three elbows", expect: [{ kind: "duct", feet: 22 }, { kind: "elbows", value: 3 }] },
  /* English: findings */
  { lang: "en", say: "hazard crushed transition", expect: [{ kind: "hazard", id: "h2", on: true }], help: "Hazards" },
  { lang: "en", say: "bird nest", expect: [{ kind: "hazard", id: "h8", on: true }] },
  { lang: "en", say: "hazard foil", expect: [{ kind: "hazard", id: "h3" }] },
  { lang: "en", say: "Bird's nest.", quirk: true, expect: [{ kind: "hazard", id: "h8" }] },
  { lang: "en", say: "heavy lint", expect: [{ kind: "hazard", id: "h1" }] },
  { lang: "en", say: "found a vinyl hose", expect: [{ kind: "hazard", id: "h3" }] },
  { lang: "en", say: "damper is stuck", expect: [{ kind: "hazard", id: "h4" }] },
  { lang: "en", say: "duct disconnected in the ceiling", expect: [{ kind: "hazard", id: "h9" }] },
  { lang: "en", say: "remove hazard bird nest", expect: [{ kind: "hazard", id: "h8", on: false }] },
  { lang: "en", say: "condensation in the duct", expect: [{ kind: "hazard", id: "h7" }] },
  { lang: "en", say: "done brushing", expect: [{ kind: "action", id: "a1", on: true }], help: "Work done" },
  { lang: "en", say: "sealed the wall", expect: [{ kind: "action", id: "a4" }] },
  { lang: "en", say: "replaced the hood", expect: [{ kind: "action", id: "a6" }] },
  { lang: "en", say: "freed the damper", expect: [{ kind: "action", id: "a8" }] },
  { lang: "en", say: "cleaned the lint trap", expect: [{ kind: "action", id: "a5" }] },
  { lang: "en", say: "did the blower purge", expect: [{ kind: "action", id: "a2" }] },
  { lang: "en", say: "add bird nest extraction", expect: [{ kind: "catalog", id: "c7", on: true }], help: "Price lines" },
  { lang: "en", say: "add pest guard", expect: [{ kind: "catalog", id: "c6" }] },
  /* English: flow */
  { lang: "en", say: "start clock", expect: [{ kind: "clock", run: true }], help: "Clock" },
  { lang: "en", say: "stop the timer", expect: [{ kind: "clock", run: false }] },
  { lang: "en", say: "clock out", expect: [{ kind: "clock", run: false }] },
  { lang: "en", say: "next", expect: [{ kind: "step", dir: 1 }], help: "Steps" },
  { lang: "en", say: "next step", expect: [{ kind: "step", dir: 1 }] },
  { lang: "en", say: "back", expect: [{ kind: "step", dir: -1 }] },
  { lang: "en", say: "go back", expect: [{ kind: "step", dir: -1 }] },
  { lang: "en", say: "go to quote", expect: [{ kind: "goto", step: "quote" }] },
  { lang: "en", say: "open airflow", expect: [{ kind: "goto", step: "air" }] },
  { lang: "en", say: "note: customer wants a callback in March", expect: [{ kind: "note", text: "Customer wants a callback in March" }], help: "Notes" },
  { lang: "en", say: "note the dog is friendly then ring the bell", expect: [{ kind: "note", text: "The dog is friendly then ring the bell" }] },
  { lang: "en", say: "add a note gate code 4421", expect: [{ kind: "note", text: "Gate code 4421" }] },
  { lang: "en", say: "safety all done", expect: [{ kind: "safetyAll" }], help: "Safety" },
  { lang: "en", say: "safety checklist complete", expect: [{ kind: "safetyAll" }] },
  { lang: "en", say: "save job", expect: [{ kind: "save" }], help: "Save and undo" },
  { lang: "en", say: "undo", expect: [{ kind: "undo" }] },
  { lang: "en", say: "scratch that", expect: [{ kind: "undo" }] },
  { lang: "en", say: "next please", expect: [{ kind: "step", dir: 1 }] },
  { lang: "en", say: "that's a lot of lint", expect: [{ kind: "hazard", id: "h1" }] },
  { lang: "en", say: "can you hand me the brush", expect: [] },
  { lang: "en", say: "I need to go back to the truck", expect: [] },
  { lang: "en", say: "stop listening", expect: [{ kind: "stopListening" }] },
  { lang: "en", say: "what can I say", expect: [{ kind: "help" }] },
  { lang: "en", say: "the weather is nice today", expect: [] },
  { lang: "en", say: "42", expect: [] },

  /* Hebrew */
  { lang: "he", say: "לפני 42", expect: [{ kind: "reading", which: "airBefore", value: 42 }], help: "מדידות אוויר" },
  { lang: "he", say: "אחרי 168", expect: [{ kind: "reading", which: "airAfter", value: 168 }], help: "מדידות אוויר" },
  { lang: "he", say: "לפני ארבעים ושתיים", expect: [{ kind: "reading", which: "airBefore", value: 42 }] },
  { lang: "he", say: "אחרי מאה שישים ושמונה", expect: [{ kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "he", say: "לפני ארבע נקודה חמש מייל לשעה", expect: [{ kind: "reading", which: "airBefore", value: 4.5, unit: "MPH" }] },
  { lang: "he", say: "לפני ארבע וחצי מייל לשעה", expect: [{ kind: "reading", which: "airBefore", value: 4.5, unit: "MPH" }] },
  { lang: "he", say: "אחרי 7.2 קמ״ש", expect: [{ kind: "reading", which: "airAfter", value: 7.2, unit: "km/h" }] },
  { lang: "he", say: "אחרי אלף מאתיים רגל לדקה", expect: [{ kind: "reading", which: "airAfter", value: 1200, unit: "FPM" }] },
  { lang: "he", say: "לפני שלוש עשרה", expect: [{ kind: "reading", which: "airBefore", value: 13 }] },
  { lang: "he", say: "לפני שלוש מאות ועשרים", expect: [{ kind: "reading", which: "airBefore", value: 320 }] },
  { lang: "he", say: "לפני 42 ואז אחרי 168", expect: [{ kind: "reading", which: "airBefore", value: 42 }, { kind: "reading", which: "airAfter", value: 168 }] },
  { lang: "he", say: "מדידה 150 במכסה", expect: [{ kind: "traverse", value: 150, where: "מכסה" }], help: "נקודת מדידה" },
  { lang: "he", say: "יחידה מייל לשעה", expect: [{ kind: "unit", unit: "MPH" }], help: "יחידה" },
  { lang: "he", say: "תעלה 22 רגל", expect: [{ kind: "duct", feet: 22 }], help: "אורך תעלה" },
  { lang: "he", say: "אורך עשרים ושתיים", expect: [{ kind: "duct", feet: 22 }] },
  { lang: "he", say: "שלוש ברכיים של 90", expect: [{ kind: "elbows", angle: 90, value: 3 }], help: "ברכיים" },
  { lang: "he", say: "שתי ברכיים של ארבעים וחמש", expect: [{ kind: "elbows", angle: 45, value: 2 }] },
  { lang: "he", say: "עוד ברך", expect: [{ kind: "elbows", value: 1, add: true }] },
  { lang: "he", say: "צינור מעוך", expect: [{ kind: "hazard", id: "h2", on: true }], help: "מפגעים" },
  { lang: "he", say: "מפגע קן ציפורים", expect: [{ kind: "hazard", id: "h8" }] },
  { lang: "he", say: "יש הרבה מוך", expect: [{ kind: "hazard", id: "h1" }] },
  { lang: "he", say: "מדף תקוע", expect: [{ kind: "hazard", id: "h4" }] },
  { lang: "he", say: "לחות בתעלה", expect: [{ kind: "hazard", id: "h7" }] },
  { lang: "he", say: "סיימתי הברשה", expect: [{ kind: "action", id: "a1", on: true }], help: "עבודה שבוצעה" },
  { lang: "he", say: "אטמתי את הקיר", expect: [{ kind: "action", id: "a4" }] },
  { lang: "he", say: "הוסף הוצאת קן", expect: [{ kind: "catalog", id: "c7" }], help: "שורות מחיר" },
  { lang: "he", say: "הפעל שעון", expect: [{ kind: "clock", run: true }], help: "שעון" },
  { lang: "he", say: "עצור את השעון", expect: [{ kind: "clock", run: false }] },
  { lang: "he", say: "הבא", expect: [{ kind: "step", dir: 1 }], help: "שלבים" },
  { lang: "he", say: "חזור", expect: [{ kind: "step", dir: -1 }] },
  { lang: "he", say: "עבור למחיר", expect: [{ kind: "goto", step: "quote" }] },
  { lang: "he", say: "הערה: הלקוח רוצה שיחה בחודש הבא", expect: [{ kind: "note", text: "הלקוח רוצה שיחה בחודש הבא" }], help: "הערות" },
  { lang: "he", say: "תרשום שהלקוח לא בבית", expect: [{ kind: "note", text: "הלקוח לא בבית" }] },
  { lang: "he", say: "תרשום קוד שער 4421", expect: [{ kind: "note", text: "קוד שער 4421" }] },
  { lang: "he", say: "בטיחות הושלמה", expect: [{ kind: "safetyAll" }], help: "בטיחות" },
  { lang: "he", say: "סיימתי בטיחות", expect: [{ kind: "safetyAll" }] },
  { lang: "he", say: "שמור עבודה", expect: [{ kind: "save" }], help: "שמירה וביטול" },
  { lang: "he", say: "בטל", expect: [{ kind: "undo" }] },
  { lang: "he", say: "תפסיק להקשיב", expect: [{ kind: "stopListening" }] },
  { lang: "he", say: "מה שלומך היום", expect: [] },
];

/** Compare a parse against an example's expectation. Returns a reason or null. */
export function checkExample(example: VoiceExample, got: VoiceIntent[]): string | null {
  if (got.length !== example.expect.length) return `expected ${example.expect.length} intent(s), got ${got.length}`;
  for (let i = 0; i < got.length; i++) {
    const want = example.expect[i] as Record<string, unknown>;
    const have = got[i] as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(want)) {
      if (have[key] !== value) return `#${i} ${key}: expected ${JSON.stringify(value)}, got ${JSON.stringify(have[key])}`;
    }
  }
  return null;
}
