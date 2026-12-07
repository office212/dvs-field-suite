import { saveWithToast } from "@/lib/dvs/actions";
import { fromCfm, isClockRunning, toCfm } from "@/lib/dvs/calc";
import { catalogAll } from "@/lib/dvs/content";
import { buzz, useDvs } from "@/lib/dvs/store";
import type { Job, Screen, Unit } from "@/lib/dvs/types";
import { describeIntent, parseVoice, speakText, type VoiceIntent, type VoiceLang } from "@/lib/dvs/voice";
import { STEP_IDS, isStep } from "@/components/dvs/nav";

/* ------------------------------------------------------------------ */
/* Speech recognition plumbing                                         */
/* ------------------------------------------------------------------ */

type ResultList = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;

export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { resultIndex: number; results: ResultList }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
};

export function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/* ------------------------------------------------------------------ */
/* Speaking back                                                       */
/* ------------------------------------------------------------------ */

let speakingUntil = 0;

/** True while (or just after) the phone is talking, so the mic ignores its own voice. */
export function isSpeaking() {
  return Date.now() < speakingUntil || (typeof speechSynthesis !== "undefined" && speechSynthesis.speaking);
}

export function speak(text: string, lang: VoiceLang) {
  if (typeof speechSynthesis === "undefined" || !text) return;
  try {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "he" ? "he-IL" : "en-US";
    const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang === "he" ? "he" : "en") || (lang === "he" && v.lang.toLowerCase().startsWith("iw")));
    if (voice) utterance.voice = voice;
    utterance.rate = 1.08;
    speakingUntil = Date.now() + 600 + text.length * 70;
    utterance.onend = () => {
      speakingUntil = Date.now() + 350;
    };
    speechSynthesis.speak(utterance);
  } catch {
    /* no voice output on this device */
  }
}

/* ------------------------------------------------------------------ */
/* Applying intents                                                    */
/* ------------------------------------------------------------------ */

export type AppliedLine = {
  intent: VoiceIntent;
  /** Pill / spoken text in the UI language. */
  text: string;
  speech: string;
  ok: boolean;
};

export type AppliedBatch = {
  id: number;
  transcript: string;
  lines: AppliedLine[];
  /** Restores what this batch changed; null when nothing can be taken back. */
  undo: (() => void) | null;
  /** UI-only intents the dock handles itself. */
  ui: ("help" | "stopListening")[];
};

type Snapshot = { job: Job; screen: Screen };

function snapshot(): Snapshot {
  const { job, screen } = useDvs.getState();
  return { job, screen };
}

/**
 * Build an undo that puts back only the job fields this batch touched (and the
 * screen, if it moved). Anything the tech changed by hand in between stays.
 */
function restorer(before: Snapshot): (() => void) | null {
  const after = snapshot();
  const keys = (Object.keys(after.job) as (keyof Job)[]).filter((key) => after.job[key] !== before.job[key]);
  const screenMoved = after.screen !== before.screen;
  if (after.job.id !== before.job.id) return null;
  if (!keys.length && !screenMoved) return null;
  const previous: Partial<Job> = {};
  for (const key of keys) (previous as Record<string, unknown>)[key] = before.job[key];
  return () => {
    const state = useDvs.getState();
    if (state.job.id === before.job.id && keys.length) state.patch(previous);
    if (screenMoved) state.setScreen(before.screen);
  };
}

function convert(value: number, from: Unit | undefined, to: Unit) {
  if (!from || from === to) return value;
  return fromCfm(toCfm(value, from), to);
}

/** Put a spoken reading in the job's unit; on a fresh job, adopt the spoken unit instead. */
function readingUnit(spoken: Unit | undefined): Unit {
  const state = useDvs.getState();
  const { job } = state;
  if (spoken && spoken !== job.unit && job.airBefore === 0 && job.airAfter === 0 && job.traverse.length === 0) {
    state.setUnit(spoken);
    return spoken;
  }
  return job.unit;
}

type Outcome = { ok: boolean; en?: string; he?: string };

function run(intent: VoiceIntent): Outcome {
  const state = useDvs.getState();
  const { job } = state;
  switch (intent.kind) {
    case "reading": {
      const unit = readingUnit(intent.unit);
      state.setReading(intent.which, convert(intent.value, intent.unit, unit));
      return { ok: true };
    }
    case "traverse": {
      if (job.traverse.length >= 12) return { ok: false, en: "Traverse is full (12 points)", he: "המדידה מלאה (12 נקודות)" };
      const unit = readingUnit(intent.unit);
      state.addTraverse(convert(intent.value, intent.unit, unit));
      if (intent.where) state.logEvent(`Traverse ${intent.value} ${intent.unit ?? unit} at ${intent.where}`);
      return { ok: true };
    }
    case "unit":
      state.setUnit(intent.unit);
      return { ok: true };
    case "co":
      state.patch({ coPpm: Math.max(0, intent.value) });
      return { ok: true };
    case "duct":
      state.setCount("ductFeet", intent.feet);
      return { ok: true };
    case "elbows": {
      const key = intent.angle === 45 ? "elbows45" : "elbows90";
      state.setCount(key, intent.add ? job[key] + intent.value : intent.value);
      return { ok: true };
    }
    case "hazard":
      if (job.hazards.includes(intent.id) !== intent.on) state.toggleHazard(intent.id);
      return { ok: true };
    case "action":
      if (job.actions.includes(intent.id) !== intent.on) state.toggleAction(intent.id);
      return { ok: true };
    case "catalog":
      if (job.catalogOn.includes(intent.id) !== intent.on) state.toggleCatalog(intent.id);
      return { ok: true };
    case "clock":
      if (isClockRunning(job.clock) !== intent.run) state.toggleClock();
      return { ok: true };
    case "step": {
      const at = isStep(state.screen) ? STEP_IDS.indexOf(state.screen) : -1;
      const next = STEP_IDS[at + intent.dir];
      if (at < 0 || !next) return { ok: false, en: intent.dir > 0 ? "Already on the last step" : "Already on the first step", he: intent.dir > 0 ? "זה השלב האחרון" : "זה השלב הראשון" };
      state.setScreen(next);
      return { ok: true };
    }
    case "goto":
      state.setScreen(intent.step);
      return { ok: true };
    case "note": {
      const notes = job.notes.trim() ? `${job.notes.replace(/\s+$/, "")}\n${intent.text}` : intent.text;
      state.patch({ notes });
      return { ok: true };
    }
    case "safetyAll": {
      const ids = state.settings.safetyItems.map((item) => item.id);
      if (!ids.length) return { ok: false, en: "No safety checklist set up", he: "אין רשימת בטיחות" };
      state.patch({ checklist: [...new Set([...job.checklist, ...ids])] });
      return { ok: true };
    }
    case "save":
      saveWithToast();
      return { ok: true };
    case "undo":
    case "help":
    case "stopListening":
      return { ok: true };
  }
}

let batchSeq = 0;

/**
 * Run every intent in a transcript against the store. "undo" is not handled
 * here: the dock owns the undo stack and calls `undoLast`.
 */
export function applyIntents(transcript: string, intents: VoiceIntent[], lang: VoiceLang): AppliedBatch {
  const before = snapshot();
  const lines: AppliedLine[] = [];
  const ui: AppliedBatch["ui"] = [];
  const catalog = catalogAll();
  let undoable = true;
  for (const intent of intents) {
    if (intent.kind === "help" || intent.kind === "stopListening") {
      ui.push(intent.kind);
      continue;
    }
    if (intent.kind === "undo") continue;
    const unit = useDvs.getState().job.unit;
    const outcome = run(intent);
    if (intent.kind === "save") undoable = false;
    const ctx = { unit: intent.kind === "reading" || intent.kind === "traverse" ? (intent.unit ?? unit) : unit, catalog };
    const failText = lang === "he" ? outcome.he : outcome.en;
    const text = outcome.ok ? describeIntent(intent, lang, ctx) : (failText ?? describeIntent(intent, lang, ctx));
    lines.push({ intent, text, speech: outcome.ok ? speakText(intent, lang, ctx) : text, ok: outcome.ok });
  }
  const undo = undoable && lines.some((line) => line.ok) ? restorer(before) : null;
  if (lines.some((line) => line.ok)) {
    const summary = lines
      .filter((line) => line.ok)
      .map((line) => describeIntent(line.intent, "en", { unit: useDvs.getState().job.unit, catalog }))
      .join("; ");
    // A breadcrumb in the job history, without its own undo step.
    const { job } = useDvs.getState();
    useDvs.setState({ job: { ...job, log: [...job.log, { at: new Date().toISOString(), text: `Voice: ${summary}` }].slice(-80) } });
  }
  return { id: ++batchSeq, transcript, lines, undo, ui };
}

/** Parse and apply in one go. Used by the dock and handy for testing with fake transcripts. */
export function handleTranscript(transcript: string, lang: VoiceLang) {
  const intents = parseVoice(transcript, { catalog: catalogAll() });
  return { intents, batch: applyIntents(transcript, intents, lang) };
}

export function haptic(kind: "ok" | "fail" | "start" | "stop") {
  buzz(kind === "ok" ? 15 : kind === "fail" ? [30, 60, 30] : kind === "start" ? 10 : [8, 30, 8]);
}
