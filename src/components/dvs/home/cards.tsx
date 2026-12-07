import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Lightbulb,
  Megaphone,
  MoonStar,
  Pencil,
  Phone,
  PhoneCall,
  Pin,
  Receipt,
  RotateCcw,
  Send,
  Share2,
  Star,
  Target,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs, todaysBook } from "@/lib/dvs/book";
import { digitsPhone, money, moneyShort, todayISO, uid } from "@/lib/dvs/calc";
import { EXPENSE_CATEGORIES } from "@/lib/dvs/ledger";
import { copyText, shareText, whatsappUrl } from "@/lib/dvs/share";
import { buzz, useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { ExpenseCategory } from "@/lib/dvs/types";
import { useMarketingUi } from "../marketing/state";
import { Badge, Btn, Field, Section, Sheet, WhatsAppIcon, controlClass, useNumberDraft } from "../ui";
import {
  HOME_CARDS,
  DEFAULT_ORDER,
  callList,
  daySubtitle,
  endOfDay,
  endOfDayText,
  freeDayCounts,
  readCalled,
  resolveOrder,
  suggestedDailyGoal,
  useHomeUi,
  workStreak,
  writeCalled,
  type CallReason,
  type HomeCardId,
} from "./logic";

export { daySubtitle };

/* ------------------------------------------------------------------ */
/* Pinned note                                                         */
/* ------------------------------------------------------------------ */

export function PinnedNote() {
  const L = useTx();
  const note = useDvs((s) => s.settings.pinnedNote ?? "");
  const patchSettings = useDvs((s) => s.patchSettings);
  const editing = useHomeUi((s) => s.noteEdit);
  const setEditing = useHomeUi((s) => s.setNoteEdit);
  const [draft, setDraft] = useState(note);

  if (!note.trim() && !editing) return null;

  if (editing) {
    return (
      <div className="rounded-2xl border border-accent/50 bg-accent-soft p-3">
        <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-accent uppercase" htmlFor="home-pinned-note">
          <Pin className="size-3.5" />
          {L("Pinned note", "פתק נעוץ")}
        </label>
        <textarea
          id="home-pinned-note"
          autoFocus
          maxLength={400}
          className={cn(controlClass, "h-24 resize-y py-2 leading-relaxed")}
          value={draft}
          placeholder={L("Gate code 4417 at Oak St · order 6 hoods · call Sam back", "קוד שער 4417 ברחוב אוק · להזמין 6 מכסים · לחזור לסאם")}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              patchSettings({ pinnedNote: draft.trim() });
              setEditing(false);
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-faint" dir="ltr">
            {draft.length}/400
          </span>
          <div className="flex gap-2">
            <Btn
              size="sm"
              tone="ghost"
              onClick={() => {
                setDraft(note);
                setEditing(false);
              }}
            >
              {L("Cancel", "ביטול")}
            </Btn>
            <Btn
              size="sm"
              tone="accent"
              onClick={() => {
                patchSettings({ pinnedNote: draft.trim() });
                setEditing(false);
              }}
            >
              <Check className="size-3.5" />
              {L("Pin", "נעץ")}
            </Btn>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3">
      <Pin className="mt-0.5 size-4 shrink-0 rotate-45 text-accent" />
      <p className="min-w-0 flex-1 text-sm leading-relaxed font-semibold break-words whitespace-pre-wrap">{note}</p>
      <div className="-me-2 -mt-1.5 flex shrink-0">
        <button
          type="button"
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface/60 hover:text-fg"
          onClick={() => {
            setDraft(note);
            setEditing(true);
          }}
          aria-label={L("Edit note", "ערוך פתק")}
        >
          <Pencil className="size-4" />
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface/60 hover:text-fg"
          onClick={() => {
            patchSettings({ pinnedNote: "" });
            toast(L("Note unpinned", "הפתק הוסר"), { action: { label: L("Undo", "בטל"), onClick: () => patchSettings({ pinnedNote: note }) } });
          }}
          aria-label={L("Unpin note", "הסר פתק")}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Daily goal + streak                                                 */
/* ------------------------------------------------------------------ */

export function DailyGoalCard() {
  const L = useTx();
  const archive = useDvs((s) => s.archive);
  const goal = useDvs((s) => s.settings.dailyGoal ?? 0);
  const monthly = useDvs((s) => s.settings.monthlyGoal);
  const patchSettings = useDvs((s) => s.patchSettings);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(goal || suggestedDailyGoal(monthly));
  const draft = useNumberDraft(value, setValue);
  const today = todayISO();
  const book = useMemo(() => todaysBook(archive), [archive]);
  const billed = book.collected + book.outstanding;
  const streak = useMemo(() => workStreak(latestJobs(archive), today), [archive, today]);
  const pct = goal > 0 ? Math.min(100, Math.round((billed / goal) * 100)) : 0;
  const hit = goal > 0 && billed >= goal;

  // Celebrate once a day when the goal is crossed.
  useEffect(() => {
    if (!hit) return;
    try {
      if (localStorage.getItem("dvs-goal-hit") === today) return;
      localStorage.setItem("dvs-goal-hit", today);
    } catch {
      return;
    }
    buzz();
    toast.success(L("Daily goal hit: {v}", "היעד היומי הושג: {v}", { v: money(billed) }));
    // L changes identity each render; the guard above makes this run once a day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit, today]);

  const save = () => {
    patchSettings({ dailyGoal: Math.max(0, Math.round(value)) });
    setEditing(false);
    buzz();
  };

  return (
    <Section
      title={L("Daily goal", "יעד יומי")}
      icon={<Target />}
      action={
        goal > 0 && !editing ? (
          <Btn size="sm" tone="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" />
            {L("Edit", "ערוך")}
          </Btn>
        ) : undefined
      }
    >
      {editing || goal <= 0 ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <p className="text-sm text-muted">
            {goal <= 0
              ? L("Set a number to aim for each day. We suggest {v} from your monthly goal.", "הגדירו יעד לכל יום. לפי היעד החודשי אנחנו מציעים {v}.", { v: money(suggestedDailyGoal(monthly)) })
              : L("What should a good day bring in?", "כמה יום טוב צריך להכניס?")}
          </p>
          <div className="flex gap-2">
            <span className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 font-mono text-faint" dir="ltr">
                $
              </span>
              <input dir="ltr" inputMode="decimal" aria-label={L("Daily goal", "יעד יומי")} className={cn(controlClass, "ps-7 font-mono")} {...draft} />
            </span>
            <Btn tone="accent" type="submit">
              {L("Set", "קבע")}
            </Btn>
          </div>
        </form>
      ) : (
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="tabular font-mono text-2xl font-bold" dir="ltr">
              {money(billed)}
            </p>
            <p className="text-sm text-muted">
              {L("of {goal}", "מתוך {goal}", { goal: moneyShort(goal) })} · <span className={cn("font-bold", hit ? "text-ok" : "text-fg")}>{pct}%</span>
            </p>
          </div>
          <div
            className="mt-2 h-3 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={L("Daily goal progress", "התקדמות ביעד היומי")}
          >
            <div className={cn("h-full rounded-full transition-[width] duration-700", hit ? "bg-ok" : "bg-accent")} style={{ width: `${Math.max(pct, billed > 0 ? 3 : 0)}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {hit
              ? L("Goal hit. Everything from here is extra.", "היעד הושג. מכאן הכול בונוס.")
              : L("{left} to go", "עוד {left}", { left: money(goal - billed) })}
          </p>
        </div>
      )}
      <div className={cn("mt-3 flex items-center gap-3 rounded-xl px-3 py-2.5", streak.current >= 3 ? "bg-accent-soft" : "bg-surface-2")}>
        <Flame className={cn("size-6 shrink-0", streak.current > 0 ? "text-accent" : "text-faint")} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            {streak.current > 0
              ? L("{n}-day work streak", "רצף של {n} ימי עבודה", { n: streak.current })
              : L("No streak yet", "עוד אין רצף")}
          </p>
          <p className="text-xs text-muted">
            {streak.atRisk
              ? L("Save a visit today to keep it going.", "שמרו ביקור היום כדי להמשיך את הרצף.")
              : streak.current > 0
                ? L("Best: {n} days. Sundays off don't break it.", "שיא: {n} ימים. ימי ראשון חופשיים לא שוברים אותו.", { n: streak.best })
                : L("Every day with a saved visit counts.", "כל יום עם ביקור שמור נספר.")}
          </p>
        </div>
        {streak.current > 0 && streak.current >= streak.best ? <Badge tone="accent">{L("Record", "שיא")}</Badge> : null}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Who to call today                                                   */
/* ------------------------------------------------------------------ */

const REASON_TONE: Record<CallReason, "danger" | "warn" | "accent" | "navy"> = { owes: "danger", proposal: "warn", lead: "accent", due: "navy" };

export function CallListCard() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const archive = useDvs((s) => s.archive);
  const leads = useDvs((s) => s.leads);
  const proposals = useDvs((s) => s.proposals);
  const settings = useDvs((s) => s.settings);
  const today = todayISO();
  const [called, setCalled] = useState(() => readCalled(today));
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(() => callList({ archive, leads, proposals, settings }, lang, today), [archive, leads, proposals, settings, lang, today]);
  const left = rows.filter((r) => !called.has(r.key || r.name));
  const shown = showAll ? left : left.slice(0, 6);
  const reasonLabel = (r: CallReason) =>
    ({ owes: L("Payment", "תשלום"), proposal: L("Proposal", "הצעה"), lead: L("Lead", "ליד"), due: L("Due", "מגיע") })[r];

  const toggle = (key: string) => {
    const next = new Set(called);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCalled(next);
    writeCalled(next, today);
  };

  if (rows.length === 0) return null;

  return (
    <div id="home-calls" className="scroll-mt-20">
      <Section
        title={L("Who to call today", "למי להתקשר היום")}
        icon={<PhoneCall />}
        action={
          <Badge tone={left.length ? "accent" : "ok"}>
            {left.length ? left.length : <Check className="size-3.5" />}
          </Badge>
        }
      >
        {left.length === 0 ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ok">{L("All {n} done for today.", "כל ה-{n} טופלו היום.", { n: rows.length })}</p>
            <Btn
              size="sm"
              tone="ghost"
              onClick={() => {
                setCalled(new Set());
                writeCalled(new Set(), today);
              }}
            >
              <RotateCcw className="size-3.5" />
              {L("Show again", "הצג שוב")}
            </Btn>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((row) => {
              const key = row.key || row.name;
              return (
                <li key={`${row.reason}-${key}`} className="flex items-center gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggle(key)}
                    className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-line text-transparent hover:border-ok hover:text-ok"
                    aria-label={L("Mark {name} done", "סמן את {name} כטופל", { name: row.name })}
                    title={L("Done", "טופל")}
                  >
                    <Check className="size-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-bold">{row.name}</span>
                      <Badge tone={REASON_TONE[row.reason]}>{reasonLabel(row.reason)}</Badge>
                    </p>
                    <p className="truncate text-xs text-muted">{row.detail}</p>
                  </div>
                  <a
                    href={`tel:${digitsPhone(row.phone)}`}
                    className="press grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface-2"
                    aria-label={L("Call {name}", "התקשר ל{name}", { name: row.name })}
                  >
                    <Phone className="size-4" />
                  </a>
                  <a
                    href={whatsappUrl(row.phone, row.message)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="press grid size-10 shrink-0 place-items-center rounded-lg border border-ok/40 bg-ok-soft text-ok"
                    aria-label={L("WhatsApp {name}", "וואטסאפ ל{name}", { name: row.name })}
                  >
                    <WhatsAppIcon className="size-4.5" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {left.length > 6 ? (
          <Btn size="sm" tone="ghost" className="mt-1" onClick={() => setShowAll(!showAll)}>
            {showAll ? L("Show less", "הצג פחות") : L("Show all {n}", "הצג את כל ה־{n}", { n: left.length })}
          </Btn>
        ) : null}
        {left.length > 0 ? (
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-xs text-faint">{called.size > 0 ? L("{n} done today", "{n} טופלו היום", { n: rows.length - left.length }) : ""}</span>
            <Btn
              size="sm"
              tone="ghost"
              onClick={() =>
                void copyText(left.map((r) => `${r.name} · ${r.phone} · ${r.detail}`).join("\n")).then((ok) =>
                  ok ? toast.success(L("Call list copied", "רשימת השיחות הועתקה")) : toast.error(L("Could not copy", "ההעתקה נכשלה")),
                )
              }
            >
              <Copy className="size-3.5" />
              {L("Copy list", "העתק רשימה")}
            </Btn>
          </div>
        ) : null}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quick-add expense                                                   */
/* ------------------------------------------------------------------ */

const QUICK_CATS: ExpenseCategory[] = ["fuel", "parts", "tolls", "meals", "tools", "other"];

export function QuickExpenseSheet() {
  const open = useHomeUi((s) => s.expense);
  const setOpen = useHomeUi((s) => s.setExpense);
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={useTx()("Add expense", "הוספת הוצאה")}>
      {open ? <QuickExpenseBody onDone={() => setOpen(false)} /> : null}
    </Sheet>
  );
}

function QuickExpenseBody({ onDone }: { onDone: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);
  const expenses = useDvs((s) => s.expenses);
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState<ExpenseCategory>("fuel");
  const [vendor, setVendor] = useState("");
  const draft = useNumberDraft(amount, setAmount);
  const vendors = useMemo(() => [...new Set(expenses.filter((e) => e.category === category && e.vendor.trim()).map((e) => e.vendor.trim()))].slice(0, 6), [expenses, category]);
  const todaySpent = expenses.filter((e) => e.date === todayISO()).reduce((s, e) => s + e.amount, 0);

  const save = () => {
    if (amount <= 0) return;
    const expense = { id: uid("exp"), date: todayISO(), category, amount: Math.round(amount * 100) / 100, vendor: vendor.trim(), note: "", receipt: null };
    upsert("expenses", expense);
    buzz();
    toast.success(L("{amount} {cat} saved", "{amount} {cat} נשמר", { amount: money(expense.amount), cat: EXPENSE_CATEGORIES.find((c) => c.id === category)?.[lang] ?? category }), {
      action: { label: L("Undo", "בטל"), onClick: () => removeFrom("expenses", expense.id) },
    });
    onDone();
  };

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-muted">{L("Amount", "סכום")}</span>
        <span className="relative block">
          <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 font-mono text-2xl text-faint" dir="ltr">
            $
          </span>
          <input dir="ltr" autoFocus inputMode="decimal" enterKeyHint="done" className={cn(controlClass, "h-16 ps-10 font-mono text-3xl font-bold")} {...draft} />
        </span>
      </label>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Category", "קטגוריה")}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_CATS.map((id) => {
            const cat = EXPENSE_CATEGORIES.find((c) => c.id === id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={category === id}
                onClick={() => setCategory(id)}
                className={cn("press min-h-11 rounded-lg border px-2 text-sm font-semibold", category === id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted")}
              >
                {cat ? cat[lang] : id}
              </button>
            );
          })}
        </div>
      </div>
      <Field label={L("Where (optional)", "איפה (לא חובה)")}>
        <input className={controlClass} value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={L("Shell, Home Depot...", "תחנת דלק, חנות...")} />
      </Field>
      {vendors.length ? (
        <div className="-mt-2 flex flex-wrap gap-1.5">
          {vendors.map((v) => (
            <button key={v} type="button" onClick={() => setVendor(v)} className="min-h-8 rounded-full border border-line bg-surface-2 px-3 text-xs font-semibold text-muted hover:text-fg">
              {v}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-faint">{todaySpent > 0 ? L("Spent today so far: {v}", "הוצאות היום עד כה: {v}", { v: money(todaySpent) }) : ""}</span>
        <Btn tone="accent" type="submit" disabled={amount <= 0}>
          <Receipt className="size-4" />
          {L("Save expense", "שמור הוצאה")}
        </Btn>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Free-day ideas                                                      */
/* ------------------------------------------------------------------ */

export function FreeDayIdeas() {
  const L = useTx();
  const archive = useDvs((s) => s.archive);
  const leads = useDvs((s) => s.leads);
  const settings = useDvs((s) => s.settings);
  const setScreen = useDvs((s) => s.setScreen);
  const counts = useMemo(() => freeDayCounts({ archive, leads, settings }), [archive, leads, settings]);
  const openMarketing = (fn: () => void) => {
    setScreen("marketing");
    fn();
  };
  const ideas: { key: string; icon: ReactNode; title: string; sub: string; run: () => void; show: boolean }[] = [
    {
      key: "due",
      icon: <Users />,
      title: L("Text {n} clients due for a cleaning", "שלחו הודעה ל-{n} לקוחות שמגיע להם ניקוי", { n: counts.due }),
      sub: L("A due-for-cleaning campaign, ready to send", "קמפיין 'הגיע הזמן', מוכן לשליחה"),
      run: () => openMarketing(() => useMarketingUi.getState().openWizard("due")),
      show: counts.due > 0,
    },
    {
      key: "calls",
      icon: <PhoneCall />,
      title: L("Work the call list", "לעבור על רשימת השיחות"),
      sub: L("{o} unpaid · {l} open leads", "{o} לא שולמו · {l} לידים פתוחים", { o: counts.owed, l: counts.leads }),
      run: () => document.getElementById("home-calls")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      show: counts.owed + counts.leads > 0,
    },
    {
      key: "reviews",
      icon: <Star />,
      title: L("Ask {n} recent clients for a review", "בקשו ביקורת מ-{n} לקוחות אחרונים", { n: counts.noReview }),
      sub: L("Reviews bring the next calls in", "ביקורות מביאות את השיחות הבאות"),
      run: () => openMarketing(() => useMarketingUi.getState().setTool("reviews")),
      show: counts.noReview > 0,
    },
    {
      key: "post",
      icon: <Megaphone />,
      title: L("Post on Google Business", "פרסמו פוסט ב-Google Business"),
      sub: L("Two minutes, ready-made text", "שתי דקות, טקסט מוכן"),
      run: () => openMarketing(() => useMarketingUi.getState().setTool("gbp")),
      show: true,
    },
    {
      key: "flyers",
      icon: <Send />,
      title: L("Print door hangers for a street", "הדפיסו תליוני דלת לרחוב"),
      sub: L("With a QR to your booking link", "עם QR לקישור ההזמנה"),
      run: () => openMarketing(() => useMarketingUi.getState().setTool("flyer")),
      show: true,
    },
  ];
  return (
    <Section title={L("Ideas for a free day", "רעיונות ליום פנוי")} icon={<Lightbulb />}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {ideas
          .filter((i) => i.show)
          .slice(0, 4)
          .map((idea) => (
            <li key={idea.key} className="min-w-0">
              <button
                type="button"
                onClick={idea.run}
                className="press flex h-full w-full min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-2 p-3 text-start hover:border-accent/60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent [&>svg]:size-4.5">{idea.icon}</span>
                <span className="min-w-0">
                  <span className="block text-sm leading-snug font-bold">{idea.title}</span>
                  <span className="block truncate text-xs text-muted">{idea.sub}</span>
                </span>
              </button>
            </li>
          ))}
      </ul>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Tomorrow                                                            */
/* ------------------------------------------------------------------ */

export function TomorrowCard() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const setScreen = useDvs((s) => s.setScreen);
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const list = appointments.filter((a) => a.date === tomorrow && a.status !== "cancelled").sort((a, b) => a.time.localeCompare(b.time));
  const unconfirmed = list.filter((a) => a.status === "booked").length;
  const fmt = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date();
    d.setHours(h || 0, m || 0, 0, 0);
    return d.toLocaleTimeString(localeOf(lang), { hour: "numeric", minute: "2-digit" });
  };
  return (
    <Section
      title={L("Tomorrow", "מחר")}
      icon={<CalendarDays />}
      action={
        <Btn size="sm" tone="ghost" onClick={() => setScreen("schedule")}>
          {L("Schedule", "יומן")}
        </Btn>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">{L("Nothing booked yet. Tomorrow is wide open.", "עוד אין תורים. מחר פתוח לגמרי.")}</p>
      ) : (
        <>
          <ul className="space-y-1.5">
            {list.slice(0, 4).map((a) => (
              <li key={a.id} className="flex items-center gap-3 text-sm">
                <span className="tabular min-w-[4.75rem] shrink-0 font-mono font-bold whitespace-nowrap">{fmt(a.time)}</span>
                <span className="min-w-0 flex-1 truncate">{a.clientName || a.clientAddress || L("Unnamed client", "לקוח ללא שם")}</span>
                {a.status === "confirmed" ? <Check className="size-4 shrink-0 text-ok" aria-label={L("Confirmed", "אושר")} /> : null}
              </li>
            ))}
          </ul>
          {list.length > 4 ? <p className="mt-1 text-xs text-muted">{L("+{n} more", "ועוד {n}", { n: list.length - 4 })}</p> : null}
          {unconfirmed ? (
            <p className="mt-2 rounded-lg bg-warn-soft px-3 py-1.5 text-xs font-semibold text-warn">
              {L("{n} not confirmed yet: send a reminder tonight.", "{n} עוד לא אישרו: כדאי לשלוח תזכורת הערב.", { n: unconfirmed })}
            </p>
          ) : null}
        </>
      )}
    </Section>
  );
}

function clock(hhmm: string, lang: "en" | "he") {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toLocaleTimeString(localeOf(lang), { hour: "numeric", minute: "2-digit" });
}

/* ------------------------------------------------------------------ */
/* End of day                                                          */
/* ------------------------------------------------------------------ */

export function EndOfDayCard({ now }: { now: Date }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const archive = useDvs((s) => s.archive);
  const appointments = useDvs((s) => s.appointments);
  const expenses = useDvs((s) => s.expenses);
  const settings = useDvs((s) => s.settings);
  const forced = useHomeUi((s) => s.eod);
  const setForced = useHomeUi((s) => s.setEod);
  const today = todayISO();
  const e = useMemo(() => endOfDay({ archive, appointments, expenses }, today), [archive, appointments, expenses, today]);
  const late = now.getHours() >= 16;
  const allDone = e.appts > 0 && e.open === 0;
  const happened = e.book.count > 0 || e.appts > 0 || e.spent > 0;
  if (!forced && !(happened && (late || allDone))) return null;
  const text = endOfDayText(e, settings, lang, today);
  const own = settings.phone.trim();

  return (
    <section id="home-eod" className="scroll-mt-20 overflow-hidden rounded-2xl border border-navy/25 bg-surface shadow-card" aria-label={L("End-of-day summary", "סיכום סוף יום")}>
      <div className="flex items-center gap-3 bg-navy px-4 py-3 text-white">
        <MoonStar className="size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-extrabold tracking-wide">{L("End of day", "סוף היום")}</h2>
          <p className="truncate text-xs text-white/70">{allDone ? L("Every visit is closed out.", "כל הביקורים נסגרו.") : L("Here's where the day landed.", "ככה נגמר היום.")}</p>
        </div>
        {forced ? (
          <button type="button" onClick={() => setForced(false)} className="grid size-9 place-items-center rounded-lg text-white/70 hover:text-white" aria-label={L("Hide", "הסתר")}>
            <X className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
        {[
          [L("Visits", "ביקורים"), String(e.book.count), ""],
          [L("Collected", "נגבה"), money(e.book.collected), "text-ok"],
          [L("Still open", "עוד פתוח"), money(e.book.outstanding), e.book.outstanding > 0 ? "text-warn" : ""],
          [L("Net after expenses", "נטו אחרי הוצאות"), money(e.net), e.net < 0 ? "text-danger" : ""],
        ].map(([label, value, tone]) => (
          <div key={label} className="bg-surface px-4 py-3">
            <p className="truncate text-[11px] font-bold tracking-wider text-faint uppercase">{label}</p>
            <p className={cn("tabular mt-0.5 truncate font-mono text-lg font-bold", tone)} dir="ltr">
              {value}
            </p>
          </div>
        ))}
      </div>
      <div className="space-y-3 p-4">
        <p className="text-sm text-muted">
          {e.tomorrowAppts.length
            ? L("Tomorrow: {n} booked, first at {t}.", "מחר: {n} תורים, הראשון ב-{t}.", { n: e.tomorrowAppts.length, t: clock(e.tomorrowAppts[0].time, lang) })
            : L("Tomorrow: nothing booked yet.", "מחר: עוד אין תורים.")}
          {e.spent > 0 ? ` ${L("Spent {v} today.", "הוצאתם היום {v}.", { v: money(e.spent) })}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {own ? (
            <a
              href={whatsappUrl(own, text)}
              target="_blank"
              rel="noopener noreferrer"
              className="press inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink"
            >
              <WhatsAppIcon className="size-4.5" />
              {L("Send to myself", "שלח לעצמי")}
            </a>
          ) : null}
          <Btn
            onClick={() =>
              void copyText(text).then((ok) => (ok ? toast.success(L("Copied", "הועתק")) : toast.error(L("Could not copy", "ההעתקה נכשלה"))))
            }
          >
            <Copy className="size-4" />
            {L("Copy", "העתק")}
          </Btn>
          <Btn
            tone="ghost"
            onClick={() =>
              void shareText(L("End of day", "סוף היום"), text).then((r) => {
                if (r === "copied") toast.success(L("Copied to share", "הועתק לשיתוף"));
              })
            }
          >
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
        </div>
        {!own ? <p className="text-xs text-faint">{L("Add your phone in Settings to send the summary to yourself.", "הוסיפו את הטלפון שלכם בהגדרות כדי לשלוח לעצמכם את הסיכום.")}</p> : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Customize Home                                                      */
/* ------------------------------------------------------------------ */

export function useHomeLayout() {
  const order = useDvs((s) => s.settings.homeOrder);
  const hidden = useDvs((s) => s.settings.homeHidden);
  return useMemo(() => ({ order: resolveOrder(order), hidden: new Set(hidden ?? []) }), [order, hidden]);
}

export function CustomizeSheet() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const open = useHomeUi((s) => s.customize);
  const setOpen = useHomeUi((s) => s.setCustomize);
  const patchSettings = useDvs((s) => s.patchSettings);
  const weatherOn = useDvs((s) => s.settings.weatherOn !== false);
  const { order, hidden } = useHomeLayout();

  const move = (id: HomeCardId, dir: -1 | 1) => {
    const next = [...order];
    const i = next.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    patchSettings({ homeOrder: next });
  };
  const toggle = (id: HomeCardId) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    patchSettings({ homeHidden: [...next] });
  };

  return (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      title={L("Customize Today", "התאמת מסך היום")}
      footer={
        <div className="flex justify-between gap-2 pb-3">
          <Btn
            tone="ghost"
            onClick={() => {
              patchSettings({ homeOrder: [...DEFAULT_ORDER], homeHidden: [], weatherOn: true });
              toast.success(L("Back to the default layout", "חזרה לפריסת ברירת המחדל"));
            }}
          >
            <RotateCcw className="size-4" />
            {L("Reset", "איפוס")}
          </Btn>
          <Btn tone="accent" onClick={() => setOpen(false)}>
            {L("Done", "סיום")}
          </Btn>
        </div>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {L("Move cards up or down and hide what you don't use. Cards with nothing to show stay out of the way on their own.", "הזיזו כרטיסים למעלה או למטה והסתירו את מה שלא צריך. כרטיסים בלי תוכן נעלמים לבד.")}
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {order.map((id, index) => {
          const card = HOME_CARDS.find((c) => c.id === id)!;
          const off = hidden.has(id);
          return (
            <li key={id} className={cn("flex items-center gap-2 px-2 py-1.5", off && "opacity-55")}>
              <button
                type="button"
                onClick={() => toggle(id)}
                className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
                aria-pressed={!off}
                aria-label={off ? L("Show {name}", "הצג {name}", { name: card[lang] }) : L("Hide {name}", "הסתר {name}", { name: card[lang] })}
              >
                {off ? <EyeOff className="size-4" /> : <Eye className="size-4 text-accent" />}
              </button>
              <span className={cn("min-w-0 flex-1 truncate text-sm font-semibold", off && "line-through")}>{card[lang]}</span>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => move(id, -1)}
                className="grid size-10 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-30"
                aria-label={L("Move {name} up", "הזז את {name} למעלה", { name: card[lang] })}
              >
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                disabled={index === order.length - 1}
                onClick={() => move(id, 1)}
                className="grid size-10 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-30"
                aria-label={L("Move {name} down", "הזז את {name} למטה", { name: card[lang] })}
              >
                <ArrowDown className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
        <span>
          <span className="block text-sm font-semibold">{L("Weather on the day card", "מזג אוויר בכרטיס היום")}</span>
          <span className="block text-xs text-faint">{L("Free forecast from Open-Meteo. Hidden when offline.", "תחזית חינמית מ-Open-Meteo. מוסתר כשאין רשת.")}</span>
        </span>
        <input type="checkbox" className="size-5 accent-accent" checked={weatherOn} onChange={(e) => patchSettings({ weatherOn: e.target.checked })} />
      </label>
    </Sheet>
  );
}
