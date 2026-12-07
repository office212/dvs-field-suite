import { Camera, Check, Clock3, Minus, Package, Plus, Timer, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { clockMinutes, formatDuration, money } from "@/lib/dvs/calc";
import { ACTIONS, catalogItem, HAZARDS } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
import { compressImage, photoKey } from "@/lib/dvs/photos";
import { pendingSuggestions, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { MAX_PHOTOS_PER_SIDE, type Job } from "@/lib/dvs/types";
import { Chip, controlClass, Section } from "../ui";
import { HAZARD_PHOTO, hazardCaption, hazardHasPhoto } from "./logic";
import { DraftInput, Note, useLang } from "./shared";

/** One-tap bundles of the usual work, so a standard visit is three taps, not eight. */
const WORK_PRESETS = [
  { id: "std", en: "Standard clean", he: "ניקוי רגיל", actions: ["a1", "a2", "a5"] },
  { id: "full", en: "Full restore", he: "שיקום מלא", actions: ["a1", "a2", "a3", "a4", "a5", "a6"] },
  { id: "exterior", en: "Exterior only", he: "חוץ בלבד", actions: ["a6", "a8"] },
  { id: "gas", en: "Gas safety", he: "בטיחות גז", actions: ["a7"] },
];

export function WorkPanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const toggleHazard = useDvs((state) => state.toggleHazard);
  const toggleAction = useDvs((state) => state.toggleAction);
  const addSuggestion = useDvs((state) => state.addSuggestion);
  const patch = useDvs((state) => state.patch);
  const suggestions = pendingSuggestions(job);
  const minutes = job.taskMinutes ?? {};
  const taskTotal = job.actions.reduce((sum, id) => sum + (Number(minutes[id]) || 0), 0);
  const clocked = clockMinutes(job.clock);

  return (
    <Section title={t(lang, "work")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-danger">{t(lang, "hazards")}</h3>
        {job.hazards.length ? <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">{job.hazards.length}</span> : null}
      </div>
      <p className="mb-2 text-xs text-faint">{t(lang, "tapToggle")}</p>
      <div className="flex flex-wrap gap-2">
        {HAZARDS.map((hazard) => (
          <Chip key={hazard.id} tone="danger" on={job.hazards.includes(hazard.id)} onClick={() => toggleHazard(hazard.id)}>
            {hazard.name[lang]}
          </Chip>
        ))}
      </div>
      {job.hazards.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{L("No hazards ticked: the report will say routine maintenance.", "לא סומנו מפגעים: הדו״ח יציין תחזוקה שגרתית.")}</p>
      ) : (
        <HazardPhotos job={job} />
      )}
      {suggestions.length > 0 ? (
        <div className="mt-4 space-y-2">
          {suggestions.map((id) => {
            const item = catalogItem(id);
            if (!item) return null;
            return (
              <button
                key={id}
                type="button"
                className="press flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-accent bg-accent-soft px-3 text-start text-sm"
                onClick={() => {
                  addSuggestion(id);
                  toast.success(L("Added to the price: {name}", "נוסף למחיר: {name}", { name: item.name[lang] }));
                }}
              >
                <span>
                  <span className="block text-xs font-bold tracking-wide text-accent uppercase">{t(lang, "suggested")}</span>
                  {item.name[lang]}
                </span>
                <span className="shrink-0 font-mono font-bold text-accent">
                  {t(lang, "addIt")} {money(item.price)}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="mt-5 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ok">{t(lang, "actions")}</h3>
        <div className="flex flex-wrap gap-1.5">
          {WORK_PRESETS.map((preset) => {
            const all = preset.actions.every((id) => job.actions.includes(id));
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={all}
                className={cn("press h-10 rounded-lg border px-2.5 text-xs font-bold", all ? "border-ok bg-ok-soft text-ok" : "border-line bg-surface-2")}
                onClick={() => {
                  const current = useDvs.getState().job.actions;
                  const add = preset.actions.filter((id) => !current.includes(id));
                  patch({ actions: [...current, ...add] });
                }}
              >
                {all ? <Check className="me-1 inline size-3" /> : "+ "}
                {lang === "he" ? preset.he : preset.en}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {ACTIONS.map((action) => (
          <Chip key={action.id} tone="ok" on={job.actions.includes(action.id)} onClick={() => toggleAction(action.id)}>
            {action.name[lang]}
          </Chip>
        ))}
      </div>
      {job.actions.length > 0 ? (
        <div className="mt-4 rounded-lg border border-line bg-bg p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Timer className="size-4 text-accent" />
              {L("Time per task", "זמן לכל משימה")}
            </p>
            <p className="font-mono text-xs text-muted">
              {formatDuration(taskTotal, lang)}
              {clocked > 0 ? ` / ${L("clock", "שעון")} ${formatDuration(clocked, lang)}` : ""}
            </p>
          </div>
          <ul className="space-y-1.5">
            {job.actions.map((id) => {
              const action = ACTIONS.find((item) => item.id === id);
              if (!action) return null;
              return (
                <li key={id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{action.name[lang]}</span>
                  <div className="flex shrink-0 gap-1">
                    {[10, 20, 30].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={minutes[id] === n}
                        className={cn("hidden h-11 w-11 rounded-md border font-mono text-xs font-bold sm:block", minutes[id] === n ? "border-accent text-accent" : "border-line text-muted")}
                        onClick={() => patch({ taskMinutes: { ...minutes, [id]: n } })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <DraftInput
                    numeric
                    blankZero
                    ariaLabel={`${action.name[lang]} · ${L("minutes", "דקות")}`}
                    placeholder={L("min", "דק׳")}
                    className="h-11 w-16 shrink-0 rounded-md border border-line bg-surface px-1 text-center font-mono text-base"
                    value={minutes[id] ?? 0}
                    onChange={(n) => patch({ taskMinutes: { ...minutes, [id]: Math.max(0, Math.min(600, Math.round(n))) } })}
                  />
                </li>
              );
            })}
          </ul>
          {clocked > 0 && taskTotal > 0 && Math.abs(clocked - taskTotal) > 20 ? (
            <Note tone="info">{L("Tasks and the job clock differ by {n}. Travel or setup time?", "המשימות ושעון העבודה שונים ב-{n}. נסיעה או הכנה?", { n: formatDuration(Math.abs(clocked - taskTotal), lang) })}</Note>
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted">{L("Tick the work done, or tap a bundle above.", "סמן את העבודה שבוצעה, או בחר חבילה למעלה.")}</p>
      )}
      <PartsUsed job={job} />
    </Section>
  );
}

/** One required photo per ticked hazard; taking it captions it so the report can show proof. */
function HazardPhotos({ job }: { job: Job }) {
  const L = useTx();
  const lang = useLang();
  const addPhotos = useDvs((state) => state.addPhotos);
  const patch = useDvs((state) => state.patch);
  const [busy, setBusy] = useState<string | null>(null);
  const done = job.hazards.filter((id) => hazardHasPhoto(job, id)).length;

  async function take(id: string, file: File | undefined) {
    if (!file) return;
    if (job.photoBefore.length >= MAX_PHOTOS_PER_SIDE) return void toast.info(t(lang, "photosFull"));
    setBusy(id);
    try {
      const url = await compressImage(file);
      addPhotos("photoBefore", [url]);
      const notes = useDvs.getState().job.photoNotes ?? {};
      patch({ photoNotes: { ...notes, [photoKey(url)]: hazardCaption(id, lang) } });
      toast.success(L("Photo added and captioned", "התמונה נוספה עם כיתוב"));
    } catch {
      toast.error(t(lang, "photoError"), { duration: 8000 });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-line bg-bg p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{L("Photo proof for each hazard", "תמונה כהוכחה לכל מפגע")}</p>
        <span className={cn("font-mono text-xs font-bold", done === job.hazards.length ? "text-ok" : "text-warn")}>
          {done}/{job.hazards.length}
        </span>
      </div>
      <ul className="space-y-1.5">
        {job.hazards.map((id) => {
          const ok = hazardHasPhoto(job, id);
          const prompt = HAZARD_PHOTO[id];
          return (
            <li key={id} className="flex min-h-11 items-center gap-2">
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", ok ? "bg-ok text-surface" : "border border-dashed border-warn")}>
                {ok ? <Check className="size-3.5" /> : null}
              </span>
              <span className={cn("min-w-0 flex-1 text-sm", ok && "text-muted")}>{prompt ? L(prompt.en, prompt.he) : hazardCaption(id, lang)}</span>
              {ok ? null : (
                <label className={cn("press inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-accent px-3 text-xs font-bold text-accent", busy === id && "opacity-50")}>
                  <Camera className="size-4" />
                  {busy === id ? "…" : L("Take", "צלם")}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    aria-label={prompt ? L(prompt.en, prompt.he) : id}
                    onChange={(event) => {
                      void take(id, event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Parts from the van that went into this job. Adding one takes it off stock right away; removing puts it back. */
function PartsUsed({ job }: { job: Job }) {
  const L = useTx();
  const stock = useDvs((state) => state.stock);
  const adjustStock = useDvs((state) => state.adjustStock);
  const patch = useDvs((state) => state.patch);
  const setScreen = useDvs((state) => state.setScreen);
  const [picked, setPicked] = useState("");
  const [qty, setQty] = useState(1);
  const parts = job.partsUsed ?? [];
  const sorted = useMemo(() => [...stock].sort((a, b) => a.name.localeCompare(b.name)), [stock]);
  const item = stock.find((entry) => entry.id === picked);
  const cost = parts.reduce((sum, part) => sum + part.qty * part.unitCost, 0);

  function add() {
    if (!item) return;
    const n = Math.max(1, Math.round(qty));
    if (item.qty < n) toast.warning(L("Only {n} left in stock. Adding anyway.", "נשארו רק {n} במלאי. מוסיף בכל זאת.", { n: item.qty }));
    adjustStock(item.id, -n);
    const existing = parts.find((part) => part.stockId === item.id);
    patch({
      partsUsed: existing
        ? parts.map((part) => (part.stockId === item.id ? { ...part, qty: part.qty + n } : part))
        : [...parts, { stockId: item.id, name: item.name, qty: n, unitCost: item.unitCost }],
    });
    const left = Math.max(0, item.qty - n);
    if (left <= item.min) toast.info(L("{name} is low: {n} left", "{name} במלאי נמוך: נשארו {n}", { name: item.name, n: left }));
    setPicked("");
    setQty(1);
  }

  function remove(stockId: string) {
    const part = parts.find((entry) => entry.stockId === stockId);
    if (!part) return;
    if (stock.some((entry) => entry.id === stockId)) adjustStock(stockId, part.qty);
    patch({ partsUsed: parts.filter((entry) => entry.stockId !== stockId) });
    toast(L("Returned to stock: {name}", "הוחזר למלאי: {name}", { name: part.name }));
  }

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Package className="size-4 text-accent" />
          {L("Parts used", "חלקים שנוצלו")}
        </h3>
        {parts.length ? <span className="font-mono text-xs text-muted">{L("cost", "עלות")} {money(cost)}</span> : null}
      </div>
      {stock.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-bg p-3 text-sm text-muted">
          {L("No van stock set up yet.", "עדיין אין מלאי ברכב.")}{" "}
          <button type="button" className="min-h-11 font-semibold text-accent" onClick={() => setScreen("stock")}>
            {L("Add stock items", "הוסף פריטי מלאי")}
          </button>
        </div>
      ) : (
        <>
          {parts.length ? (
            <ul className="mb-2 space-y-1.5">
              {parts.map((part) => (
                <li key={part.stockId} className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-bg ps-3 pe-1">
                  <span className="font-mono text-sm font-bold text-accent">{part.qty}×</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{part.name}</span>
                  <span className="font-mono text-xs text-faint">{money(part.qty * part.unitCost)}</span>
                  <button type="button" className="grid size-11 place-items-center text-faint hover:text-danger" aria-label={`${L("Return to stock", "החזר למלאי")}: ${part.name}`} onClick={() => remove(part.stockId)}>
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-2 text-xs text-faint">{L("Pick a part to take it off van stock and log it on this job.", "בחר חלק כדי להוריד אותו ממלאי הרכב ולרשום אותו בעבודה.")}</p>
          )}
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <select className={cn(controlClass, "min-w-0 basis-full sm:basis-auto sm:flex-1")} value={picked} onChange={(event) => setPicked(event.target.value)} aria-label={L("Part", "חלק")}>
              <option value="">{L("Choose a part…", "בחר חלק…")}</option>
              {sorted.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} · {entry.qty} {L("left", "נשארו")}
                </option>
              ))}
            </select>
            <div dir="ltr" className="flex shrink-0 items-center rounded-lg border border-line bg-bg">
              <button type="button" className="grid size-11 place-items-center text-muted" aria-label="−1" onClick={() => setQty((n) => Math.max(1, n - 1))}>
                <Minus className="size-4" />
              </button>
              <span className="w-6 text-center font-mono font-bold" aria-live="polite">
                {qty}
              </span>
              <button type="button" className="grid size-11 place-items-center text-muted" aria-label="+1" onClick={() => setQty((n) => Math.min(99, n + 1))}>
                <Plus className="size-4" />
              </button>
            </div>
            <button type="button" disabled={!item} className="press h-12 flex-1 rounded-lg bg-accent px-4 text-sm font-bold text-ink disabled:opacity-40 sm:flex-none" onClick={add}>
              {L("Add", "הוסף")}
            </button>
          </div>
          {item && item.qty <= item.min ? (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-warn">
              <Clock3 className="size-3.5" /> {L("Low stock: {n} left (reorder at {min})", "מלאי נמוך: {n} נשארו (הזמנה ב-{min})", { n: item.qty, min: item.min })}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
