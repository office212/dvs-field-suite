import { AudioLines, CircleAlert, CircleCheck, CircleHelp, Mic, MicOff, Repeat, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/cn";
import { registerCommands } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import { parseVoice, VOICE_EXAMPLES, type VoiceLang } from "@/lib/dvs/voice";
import { catalogAll } from "@/lib/dvs/content";
import { isStep } from "@/components/dvs/nav";
import { Sheet, Toggle } from "@/components/dvs/ui";
import { applyIntents, haptic, isSpeaking, recognitionCtor, speak, type AppliedBatch, type Recognition } from "./engine";
import { useVoicePrefs } from "./prefs";

/* ------------------------------------------------------------------ */
/* Outside control: the palette (and tests) talk to the dock by event. */
/* ------------------------------------------------------------------ */

const START_EVENT = "dvs:voice-start";
const HELP_EVENT = "dvs:voice-help";
const HEAR_EVENT = "dvs:voice-hear";

/** Start listening (moves to the visit first if needed). */
export function startVoice() {
  const state = useDvs.getState();
  if (!isStep(state.screen)) state.setScreen("intake");
  useVoicePrefs.getState().setPrefs({ enabled: true });
  window.setTimeout(() => window.dispatchEvent(new Event(START_EVENT)), 80);
}

export function openVoiceHelp() {
  window.dispatchEvent(new Event(HELP_EVENT));
}

/** Feed the dock a transcript as if it had been heard. Handy for testing without a mic. */
export function simulateVoice(transcript: string) {
  window.dispatchEvent(new CustomEvent<string>(HEAR_EVENT, { detail: transcript }));
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Voice", "קול");
  const enabled = useVoicePrefs.getState().enabled;
  return [
    {
      id: "voice-start",
      group,
      title: L("Voice: start listening", "קול: התחל להקשיב"),
      keywords: "voice mic microphone speak hands free dictate listen קול מיקרופון דיבור הקשבה ידיים חופשיות",
      run: startVoice,
    },
    {
      id: "voice-help",
      group,
      title: L("Voice commands help", "עזרה לפקודות קוליות"),
      keywords: "voice commands help phrases what can i say קול פקודות עזרה משפטים",
      run: () => {
        const state = useDvs.getState();
        if (!isStep(state.screen)) state.setScreen("intake");
        window.setTimeout(openVoiceHelp, 80);
      },
    },
    ...(enabled
      ? []
      : [
          {
            id: "voice-show",
            group,
            title: L("Voice: show the mic button", "קול: הצג את כפתור המיקרופון"),
            keywords: "voice mic enable קול מיקרופון הפעל",
            run: () => useVoicePrefs.getState().setPrefs({ enabled: true }),
          },
        ]),
  ];
});

/* ------------------------------------------------------------------ */
/* The dock                                                            */
/* ------------------------------------------------------------------ */

type Pill =
  | null
  | { kind: "listening" }
  | { kind: "result"; batch: AppliedBatch }
  | { kind: "missed"; transcript: string }
  | { kind: "undone"; text: string }
  | { kind: "error"; text: string };

/**
 * Floating mic for the visit steps. Tap to listen, tap again to stop; with
 * "keep listening" on it runs every phrase it hears until stopped. Mount once.
 */
export function VoiceDock() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang) as VoiceLang;
  const screen = useDvs((state) => state.screen);
  const prefs = useVoicePrefs();
  const Ctor = useMemo(() => recognitionCtor(), []);

  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [pill, setPill] = useState<Pill>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [unsupportedOpen, setUnsupportedOpen] = useState(false);

  const rec = useRef<Recognition | null>(null);
  const want = useRef(false);
  const stack = useRef<AppliedBatch[]>([]);
  const hideTimer = useRef<number | undefined>(undefined);
  const live = useRef({ lang, speak: prefs.speak, continuous: prefs.continuous });
  live.current = { lang, speak: prefs.speak, continuous: prefs.continuous };

  const onStep = isStep(screen);
  const visible = prefs.enabled && onStep;

  const scheduleHide = useCallback((ms = 6000) => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!want.current) setPill(null);
    }, ms);
  }, []);

  const say = useCallback((text: string) => {
    if (live.current.speak) speak(text, live.current.lang);
  }, []);

  const stop = useCallback(() => {
    want.current = false;
    try {
      rec.current?.stop();
    } catch {
      /* already stopped */
    }
    setListening(false);
    setInterim("");
  }, []);

  const undoLast = useCallback(() => {
    const { lang: uiLang } = live.current;
    const last = stack.current.pop();
    if (last?.undo) {
      last.undo();
      const text = `${tx(uiLang, "Undone", "בוטל")}: ${last.lines.map((line) => line.text).join(", ")}`;
      setPill({ kind: "undone", text });
      say(tx(uiLang, "Undone", "בוטל"));
    } else {
      // Nothing from voice to take back: fall back to the visit's own undo.
      const state = useDvs.getState();
      if (state.past.length) {
        state.undo();
        setPill({ kind: "undone", text: tx(uiLang, "Undid the last change", "השינוי האחרון בוטל") });
        say(tx(uiLang, "Undone", "בוטל"));
      } else {
        setPill({ kind: "error", text: tx(uiLang, "Nothing to undo", "אין מה לבטל") });
      }
    }
    haptic("ok");
    scheduleHide();
  }, [say, scheduleHide]);

  /** Everything heard ends up here, from the mic or from simulateVoice(). */
  const hear = useCallback(
    (transcript: string) => {
      const text = transcript.trim();
      if (!text) return;
      const { lang: uiLang, continuous } = live.current;
      setInterim("");
      const intents = parseVoice(text, { catalog: catalogAll() });
      if (!intents.length) {
        setPill({ kind: "missed", transcript: text });
        haptic("fail");
        if (!continuous) say(tx(uiLang, "Didn't catch that", "לא הבנתי"));
        scheduleHide(continuous ? 4000 : 7000);
        return;
      }
      if (intents.some((intent) => intent.kind === "undo")) {
        undoLast();
        return;
      }
      const batch = applyIntents(text, intents, uiLang);
      if (batch.ui.includes("help")) setHelpOpen(true);
      if (batch.ui.includes("stopListening")) {
        stop();
        haptic("stop");
      }
      if (!batch.lines.length) {
        if (batch.ui.includes("stopListening")) setPill(null);
        return;
      }
      if (batch.undo) stack.current = [...stack.current, batch].slice(-20);
      setPill({ kind: "result", batch });
      const allOk = batch.lines.every((line) => line.ok);
      haptic(allOk ? "ok" : "fail");
      say(batch.lines.map((line) => line.speech).join(". "));
      scheduleHide();
    },
    [say, scheduleHide, stop, undoLast],
  );

  const start = useCallback(() => {
    if (!Ctor) {
      setUnsupportedOpen(true);
      return;
    }
    if (want.current) return;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    want.current = true;
    const begin = () => {
      const r = new Ctor();
      r.lang = live.current.lang === "he" ? "he-IL" : "en-US";
      r.continuous = live.current.continuous;
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.onresult = (event) => {
        let partial = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const said = result[0].transcript;
          if (result.isFinal) {
            // Ignore the phone hearing its own spoken confirmation.
            if (!isSpeaking()) hear(said);
          } else partial += said;
        }
        if (partial && !isSpeaking()) {
          setInterim(partial);
          setPill({ kind: "listening" });
        }
      };
      r.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") return;
        want.current = false;
        const uiLang = live.current.lang;
        const text =
          event.error === "not-allowed" || event.error === "service-not-allowed"
            ? tx(uiLang, "Microphone is blocked. Allow it in the browser settings.", "המיקרופון חסום. יש לאשר אותו בהגדרות הדפדפן.")
            : event.error === "network"
              ? tx(uiLang, "Voice needs a connection on this phone. Try again with signal.", "זיהוי דיבור צריך חיבור לרשת בטלפון הזה. נסו שוב כשיש קליטה.")
              : tx(uiLang, "Microphone unavailable", "המיקרופון לא זמין");
        setPill({ kind: "error", text });
        haptic("fail");
        scheduleHide(8000);
      };
      r.onend = () => {
        // Chrome ends a session after a pause even in continuous mode: pick it back up.
        if (want.current && live.current.continuous) {
          try {
            begin();
            return;
          } catch {
            /* fall through and stop */
          }
        }
        want.current = false;
        rec.current = null;
        setListening(false);
        setInterim("");
        setPill((current) => (current?.kind === "listening" ? null : current));
      };
      rec.current = r;
      r.start();
    };
    try {
      begin();
      setListening(true);
      setPill((current) => (current?.kind === "result" ? current : { kind: "listening" }));
      window.clearTimeout(hideTimer.current);
      haptic("start");
    } catch {
      want.current = false;
      setListening(false);
    }
  }, [Ctor, hear, scheduleHide]);

  const toggle = useCallback(() => {
    if (want.current || listening) {
      stop();
      haptic("stop");
      scheduleHide(2500);
    } else start();
  }, [listening, scheduleHide, start, stop]);

  // Outside triggers.
  useEffect(() => {
    const onStart = () => start();
    const onHelp = () => setHelpOpen(true);
    const onHear = (event: Event) => hear(String((event as CustomEvent<string>).detail ?? ""));
    window.addEventListener(START_EVENT, onStart);
    window.addEventListener(HELP_EVENT, onHelp);
    window.addEventListener(HEAR_EVENT, onHear);
    return () => {
      window.removeEventListener(START_EVENT, onStart);
      window.removeEventListener(HELP_EVENT, onHelp);
      window.removeEventListener(HEAR_EVENT, onHear);
    };
  }, [hear, start]);

  // Leaving the visit (or turning voice off) stops the mic.
  useEffect(() => {
    if (!visible && want.current) stop();
  }, [visible, stop]);

  // Restart with the new mode / language when they change mid-session.
  useEffect(() => {
    if (!want.current) return;
    try {
      rec.current?.stop();
    } catch {
      /* onend restarts it in continuous mode */
    }
  }, [prefs.continuous, lang]);

  useEffect(
    () => () => {
      want.current = false;
      window.clearTimeout(hideTimer.current);
      try {
        rec.current?.abort();
      } catch {
        /* gone */
      }
    },
    [],
  );

  // Long-press the mic for help and settings.
  const press = useRef<{ timer?: number; long: boolean }>({ long: false });
  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    press.current.long = false;
    window.clearTimeout(press.current.timer);
    press.current.timer = window.setTimeout(() => {
      press.current.long = true;
      haptic("start");
      setHelpOpen(true);
    }, 550);
  };
  const onPointerEnd = () => window.clearTimeout(press.current.timer);

  const sheets = (
    <>
      <VoiceHelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} supported={!!Ctor} />
      <Sheet
        open={unsupportedOpen}
        onClose={() => {
          setUnsupportedOpen(false);
          prefs.setPrefs({ unsupportedSeen: true });
        }}
        title={L("Voice isn't available here", "קול לא זמין כאן")}
      >
        <UnsupportedNote />
      </Sheet>
    </>
  );

  if (!visible || (!Ctor && prefs.unsupportedSeen)) return sheets;

  return (
    <>
      {sheets}
      <div
        className={cn(
          "no-print pointer-events-none fixed end-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2",
          "bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:end-6 lg:bottom-6",
          "[:root[data-typing]_&]:hidden",
        )}
      >
        {pill ? (
          <VoicePill
            pill={pill}
            interim={interim}
            listening={listening}
            continuous={prefs.continuous}
            onContinuous={(continuous) => prefs.setPrefs({ continuous })}
            onUndo={undoLast}
            onHelp={() => setHelpOpen(true)}
            onClose={() => setPill(null)}
          />
        ) : null}
        <button
          type="button"
          onClick={() => {
            if (press.current.long) return;
            toggle();
          }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerEnd}
          onPointerLeave={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onContextMenu={(event) => event.preventDefault()}
          aria-pressed={listening}
          aria-label={listening ? L("Stop listening", "הפסק להקשיב") : L("Voice commands: tap to talk, hold for help", "פקודות קוליות: הקישו לדבר, לחיצה ארוכה לעזרה")}
          title={listening ? L("Stop listening", "הפסק להקשיב") : L("Talk to the app (hold for help)", "דברו עם האפליקציה (לחיצה ארוכה לעזרה)")}
          className={cn(
            "press pointer-events-auto relative grid size-14 shrink-0 touch-manipulation place-items-center rounded-full border shadow-lg transition-colors select-none",
            !Ctor
              ? "border-line bg-surface text-faint"
              : listening
                ? "border-danger bg-danger text-white"
                : "border-accent bg-accent text-ink",
          )}
        >
          {listening ? <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" aria-hidden /> : null}
          {!Ctor ? <MicOff className="relative size-6" /> : listening ? <AudioLines className="relative size-6" /> : <Mic className="relative size-6" />}
          {listening && prefs.continuous ? (
            <span className="absolute -top-1 -end-1 grid size-5 place-items-center rounded-full border border-line bg-surface text-danger" aria-hidden>
              <Repeat className="size-3" />
            </span>
          ) : null}
        </button>
      </div>
    </>
  );
}

/** Quote a spoken phrase: curly quotes in English, plain ones read right in Hebrew. */
function quote(lang: VoiceLang, text: string) {
  return lang === "he" ? `"${text}"` : `“${text}”`;
}

/* ------------------------------------------------------------------ */
/* Pill                                                                */
/* ------------------------------------------------------------------ */

function VoicePill({
  pill,
  interim,
  listening,
  continuous,
  onContinuous,
  onUndo,
  onHelp,
  onClose,
}: {
  pill: Exclude<Pill, null>;
  interim: string;
  listening: boolean;
  continuous: boolean;
  onContinuous: (on: boolean) => void;
  onUndo: () => void;
  onHelp: () => void;
  onClose: () => void;
}) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang) as VoiceLang;
  const showInterim = listening && interim;
  return (
    <div
      role="status"
      aria-live="polite"
      className="sheet-in pointer-events-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface/95 p-3 shadow-xl backdrop-blur"
    >
      {showInterim || pill.kind === "listening" ? (
        <div className="flex items-start gap-2">
          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
            <Mic className="size-3.5" />
          </span>
          <p className={cn("min-w-0 flex-1 text-sm", interim ? "font-semibold text-fg" : "text-muted")}>
            {interim ? quote(lang, interim) : L("Listening… say “before 42” or “bird nest”", "מקשיב… אמרו ״לפני 42״ או ״קן ציפורים״")}
          </p>
        </div>
      ) : null}

      {!showInterim && pill.kind === "result" ? (
        <ul className="space-y-1">
          {pill.batch.lines.map((line, index) => (
            <li key={index} className="flex items-start gap-2">
              {line.ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-ok" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-warn" />}
              <span className="min-w-0 flex-1 text-sm font-bold break-words">{line.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {!showInterim && pill.kind === "missed" ? (
        <div className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-warn" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-bold">{L("Didn't catch a command", "לא זוהתה פקודה")}</span>
            <span className="block truncate text-xs text-muted">{quote(lang, pill.transcript)}</span>
          </p>
        </div>
      ) : null}

      {!showInterim && (pill.kind === "undone" || pill.kind === "error") ? (
        <div className="flex items-start gap-2">
          {pill.kind === "undone" ? <Undo2 className="mt-0.5 size-5 shrink-0 text-muted" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" />}
          <p className="min-w-0 flex-1 text-sm font-semibold break-words">{pill.text}</p>
        </div>
      ) : null}

      <div className="mt-2 flex items-center gap-1.5">
        {pill.kind === "result" && pill.batch.undo && !showInterim ? (
          <button type="button" onClick={onUndo} className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-bold">
            <Undo2 className="size-4" />
            {L("Undo", "בטל")}
          </button>
        ) : null}
        {listening ? (
          <button
            type="button"
            role="switch"
            aria-checked={continuous}
            onClick={() => onContinuous(!continuous)}
            className={cn(
              "press inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold",
              continuous ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted",
            )}
          >
            <Repeat className="size-4" />
            {L("Keep listening", "הקשבה רציפה")}
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" onClick={onHelp} className="grid size-9 place-items-center rounded-lg text-muted" aria-label={L("Voice help", "עזרה לקול")} title={L("What can I say?", "מה אפשר להגיד?")}>
          <CircleHelp className="size-5" />
        </button>
        {!listening ? (
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-lg text-muted" aria-label={L("Close", "סגור")}>
            <X className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Help sheet                                                          */
/* ------------------------------------------------------------------ */

/** Example phrases grouped under their heading, a few per group, in one language. */
export function voiceHelpGroups(lang: VoiceLang) {
  const groups: { title: string; phrases: string[] }[] = [];
  for (const example of VOICE_EXAMPLES) {
    if (example.lang !== lang || example.quirk || !example.expect.length) continue;
    if (example.help) {
      const existing = groups.find((group) => group.title === example.help);
      if (existing) existing.phrases.push(example.say);
      else groups.push({ title: example.help, phrases: [example.say] });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.phrases.length < 3) last.phrases.push(example.say);
  }
  return groups;
}

function VoiceHelpSheet({ open, onClose, supported }: { open: boolean; onClose: () => void; supported: boolean }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang) as VoiceLang;
  const prefs = useVoicePrefs();
  const groups = useMemo(() => voiceHelpGroups(lang), [lang]);
  return (
    <Sheet open={open} onClose={onClose} title={L("Voice commands", "פקודות קוליות")}>
      {!supported ? (
        <div className="mb-4 rounded-xl border border-warn/40 bg-surface-2 p-3">
          <UnsupportedNote />
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">
          {L(
            "Tap the mic and say one thing. Numbers can be digits or words. Say “undo” to take the last one back.",
            "הקישו על המיקרופון ואמרו פקודה אחת. מספרים אפשר להגיד במילים. אמרו ״בטל״ כדי לבטל את האחרונה.",
          )}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.map((group) => (
          <section key={group.title} className="rounded-xl border border-line bg-surface-2 p-3">
            <h3 className="mb-1.5 text-xs font-bold tracking-widest text-muted uppercase">{group.title}</h3>
            <ul className="space-y-1">
              {group.phrases.map((phrase) => (
                <li key={phrase} className="text-sm font-semibold">
                  {quote(lang, phrase)}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-4 divide-y divide-line rounded-xl border border-line px-3">
        <Toggle
          on={prefs.speak}
          onChange={(speak) => prefs.setPrefs({ speak })}
          label={L("Say it back", "הקראת אישור")}
          hint={L("A short spoken confirmation after each command", "אישור קולי קצר אחרי כל פקודה")}
        />
        <Toggle
          on={prefs.continuous}
          onChange={(continuous) => prefs.setPrefs({ continuous })}
          label={L("Keep listening", "הקשבה רציפה")}
          hint={L("Stays on and runs every phrase until you tap stop", "נשאר פתוח ומבצע כל משפט עד שעוצרים")}
        />
        <Toggle
          on={prefs.enabled}
          onChange={(enabled) => prefs.setPrefs({ enabled })}
          label={L("Mic button on the visit", "כפתור מיקרופון בביקור")}
          hint={L("Turn back on from the command palette: “Voice”", "אפשר להחזיר מלוח הפקודות: ״קול״")}
        />
      </div>
    </Sheet>
  );
}

function UnsupportedNote() {
  const L = useTx();
  return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold">
        {L(
          "This browser doesn't offer speech recognition, so voice commands can't listen here.",
          "הדפדפן הזה לא תומך בזיהוי דיבור, ולכן פקודות קוליות לא יכולות להקשיב כאן.",
        )}
      </p>
      <p className="text-muted">
        {L(
          "On iPhone, an app added to the home screen usually can't use the mic for this. Open the app in Safari or Chrome instead, or use the keyboard's own dictation key in any field.",
          "באייפון, אפליקציה שנוספה למסך הבית בדרך כלל לא יכולה להשתמש במיקרופון לזה. פתחו את האפליקציה ב-Safari או ב-Chrome, או השתמשו בכפתור ההכתבה של המקלדת בכל שדה.",
        )}
      </p>
    </div>
  );
}
