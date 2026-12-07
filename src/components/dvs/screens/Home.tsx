import { DayMapCard } from "@/components/dvs/route";
import { OnMyWay } from "../home/OnMyWay";
import {
  CallListCard,
  CustomizeSheet,
  DailyGoalCard,
  EndOfDayCard,
  FreeDayIdeas,
  PinnedNote,
  QuickExpenseSheet,
  TomorrowCard,
  daySubtitle,
  useHomeLayout,
} from "../home/cards";
import { HOME_CARDS, useHomeUi, type HomeCardId } from "../home/logic";
import { WeatherChip } from "../home/weather";
import { useMarketingUi } from "../marketing/state";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  Check,
  ClipboardList,
  Command as CommandIcon,
  FileText,
  LayoutGrid,
  MapPin,
  Megaphone,
  MoonStar,
  Package,
  Phone,
  Pin,
  Play,
  Plus,
  Receipt,
  Repeat,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  clockMinutesOn,
  daysAgo,
  monthPace,
  openEstimates,
  personalRecords,
  receivables,
} from "@/lib/dvs/analytics";
import { comingDue, latestJobs, todaysBook } from "@/lib/dvs/book";
import {
  daysBetweenISO,
  digitsPhone,
  formatDuration,
  formatISODate,
  isClockRunning,
  money,
  moneyShort,
  todayISO,
  totals,
} from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { buildFollowUp } from "@/lib/dvs/report";
import { whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { baseVars, fillTemplate, jobVars } from "@/lib/dvs/templates";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Appointment, ApptStatus, Job, Settings, UiLang } from "@/lib/dvs/types";
import { ProgressRing } from "../charts";
import { Badge, Btn, CountUp, EmptyState, Section, StatCard, WhatsAppIcon } from "../ui";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function mapsUrl(address: string) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

function telUrl(phone: string) {
  return `tel:${digitsPhone(phone)}`;
}

function minutesOfDay(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function nowMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

function greeting(hour: number, lang: UiLang) {
  if (hour < 5) return tx(lang, "Working late", "עובדים עד מאוחר");
  if (hour < 12) return tx(lang, "Good morning", "בוקר טוב");
  if (hour < 17) return tx(lang, "Good afternoon", "צהריים טובים");
  if (hour < 21) return tx(lang, "Good evening", "ערב טוב");
  return tx(lang, "Good night", "לילה טוב");
}

function formatTime(hhmm: string, lang: UiLang) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toLocaleTimeString(localeOf(lang), { hour: "numeric", minute: "2-digit" });
}

const APPT_TONE: Record<ApptStatus, "plain" | "accent" | "ok" | "danger" | "warn"> = {
  booked: "plain",
  confirmed: "ok",
  enroute: "accent",
  done: "ok",
  cancelled: "plain",
  noshow: "danger",
};

function apptStatusLabel(status: ApptStatus, lang: UiLang) {
  const labels: Record<ApptStatus, [string, string]> = {
    booked: ["Booked", "נקבע"],
    confirmed: ["Confirmed", "אושר"],
    enroute: ["On the way", "בדרך"],
    done: ["Done", "בוצע"],
    cancelled: ["Cancelled", "בוטל"],
    noshow: ["No-show", "לא הגיע"],
  };
  const [en, he] = labels[status];
  return tx(lang, en, he);
}

function paymentReminderText(job: Job, settings: Settings, templates: { id: string; body: string }[]) {
  const template = templates.find((item) => item.id === "tpl-pay");
  if (template) return fillTemplate(template.body, jobVars(job, settings));
  const name = job.clientName.trim().split(/\s+/)[0] || "there";
  return `Hi ${name}, a balance of ${money(totals(job).balance)} is still open for job ${job.id}. Zelle: ${settings.phone}. Thank you! — ${settings.techName}`;
}

function estimateFollowUpText(job: Job, settings: Settings, templates: { id: string; body: string }[]) {
  const template = templates.find((item) => item.id === "tpl-estimate");
  if (template) return fillTemplate(template.body, jobVars(job, settings));
  const name = job.clientName.trim().split(/\s+/)[0] || "there";
  return `Hi ${name}, just following up on the estimate for ${job.clientAddress} (${money(totals(job).total)}). Happy to answer any questions. — ${settings.techName}`;
}

/** Appointments still worth showing today, in time order. */
function todaysAppointments(appointments: Appointment[], today: string) {
  return appointments
    .filter((appt) => appt.date === today && appt.status !== "cancelled")
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** The visit to head to next: the first open appointment that hasn't ended yet. */
function pickNextUp(list: Appointment[], now: number) {
  const open = list.filter((appt) => appt.status === "booked" || appt.status === "confirmed" || appt.status === "enroute");
  return open.find((appt) => minutesOfDay(appt.time) + Math.max(15, appt.durationMin) > now) ?? null;
}

/** Re-render on a timer so countdowns and the clock stay current. */
function useMinuteTick(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/* ------------------------------------------------------------------ */
/* Palette commands                                                    */
/* ------------------------------------------------------------------ */

registerCommands((lang) => {
  const state = useDvs.getState();
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Today", "היום");
  const today = todayISO();
  const next = pickNextUp(todaysAppointments(state.appointments, today), nowMinutes());
  const commands = [
    {
      id: "home-open",
      group,
      title: L("Today: open the day board", "היום: פתח את לוח היום"),
      keywords: "home dashboard today morning",
      run: () => state.setScreen("home"),
    },
  ];
  if (next) {
    commands.push({
      id: "home-start-next",
      group,
      title: L(`Start next visit: ${next.clientName || next.time}`, `התחל ביקור הבא: ${next.clientName || next.time}`),
      keywords: "appointment next start visit",
      run: () => state.setConfirm({ kind: "fromAppt", id: next.id }),
    });
    if (next.clientAddress.trim()) {
      commands.push({
        id: "home-nav-next",
        group,
        title: L(`Navigate to next: ${next.clientAddress}`, `ניווט לביקור הבא: ${next.clientAddress}`),
        keywords: "maps directions drive next appointment",
        run: () => window.open(mapsUrl(next.clientAddress), "_blank", "noopener"),
      });
    }
  }
  const ui = useHomeUi.getState();
  const onHome = (fn: () => void) => () => {
    state.setScreen("home");
    fn();
  };
  commands.push(
    {
      id: "home-expense",
      group,
      title: L("Quick-add an expense", "הוספת הוצאה מהירה"),
      keywords: "expense fuel gas receipt spend cost הוצאה דלק",
      run: () => ui.setExpense(true),
    },
    {
      id: "home-note",
      group,
      title: L("Pin a note to Today", "נעץ פתק במסך היום"),
      keywords: "note pin reminder memo פתק תזכורת",
      run: onHome(() => ui.setNoteEdit(true)),
    },
    {
      id: "home-customize",
      group,
      title: L("Customize the Today screen", "התאמת מסך היום"),
      keywords: "layout cards reorder hide dashboard סידור כרטיסים",
      run: onHome(() => ui.setCustomize(true)),
    },
    {
      id: "home-eod",
      group,
      title: L("End-of-day summary", "סיכום סוף יום"),
      keywords: "summary recap end day report send myself סיכום",
      run: onHome(() => {
        ui.setEod(true);
        setTimeout(() => document.getElementById("home-eod")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      }),
    },
    {
      id: "home-calls",
      group,
      title: L("Who to call today", "למי להתקשר היום"),
      keywords: "call list follow up phone leads unpaid due שיחות",
      run: onHome(() => setTimeout(() => document.getElementById("home-calls")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120)),
    },
  );
  const owed = receivables(state.archive);
  if (owed.length) {
    commands.push({
      id: "home-receivables",
      group,
      title: L(`Unpaid jobs (${owed.length})`, `עבודות שלא שולמו (${owed.length})`),
      keywords: "due balance owed receivables collect",
      run: () => {
        state.setScreen("home");
        requestAnimationFrame(() => document.getElementById("home-receivables")?.scrollIntoView({ behavior: "smooth" }));
      },
    });
  }
  return commands;
});

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function IconLink({ href, label, children, tone = "plain" }: { href: string; label: string; children: ReactNode; tone?: "plain" | "ok" }) {
  const external = href.startsWith("http");
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      aria-label={label}
      title={label}
      className={cn(
        "press grid size-11 shrink-0 place-items-center rounded-lg border",
        tone === "ok" ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-surface-2 text-fg",
      )}
    >
      {children}
    </a>
  );
}

function ContactRow({ phone, address, message }: { phone: string; address: string; message?: string }) {
  const L = useTx();
  return (
    <div className="flex gap-1.5">
      {phone.trim() ? (
        <IconLink href={telUrl(phone)} label={L("Call", "התקשר")}>
          <Phone className="size-4" />
        </IconLink>
      ) : null}
      {phone.trim() && message !== undefined ? (
        <IconLink href={whatsappUrl(phone, message)} label="WhatsApp" tone="ok">
          <WhatsAppIcon className="size-4.5" />
        </IconLink>
      ) : null}
      {address.trim() ? (
        <IconLink href={mapsUrl(address)} label={L("Directions", "ניווט")}>
          <MapPin className="size-4" />
        </IconLink>
      ) : null}
    </div>
  );
}

function QuickAction({ icon, label, sub, onClick, primary }: { icon: ReactNode; label: string; sub?: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "press flex min-h-16 min-w-0 items-center gap-3 rounded-2xl border px-3 py-2.5 text-start",
        primary
          ? "border-accent bg-accent text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_8px_20px_-10px_var(--color-accent)]"
          : "border-line bg-surface shadow-card hover:border-accent/50 hover:shadow-lift",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", primary ? "bg-ink/10" : "bg-accent-soft text-accent")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm leading-tight font-bold">{label}</span>
        {sub ? <span className={cn("block truncate text-xs", primary ? "text-ink/75" : "text-muted")}>{sub}</span> : null}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

/** Air streaks drifting across the hero card (pure SVG; still under reduced motion). */
function Streaks() {
  const paths = [
    "M-40 38 C 60 8, 150 70, 250 36 S 400 14, 460 44",
    "M-40 92 C 70 62, 170 122, 280 88 S 410 64, 460 96",
    "M-40 146 C 50 118, 160 176, 260 142 S 390 120, 460 150",
    "M-40 196 C 80 170, 190 222, 300 192 S 420 172, 460 200",
  ];
  return (
    <svg aria-hidden="true" viewBox="0 0 420 220" preserveAspectRatio="xMidYMid slice" className="hero-streaks pointer-events-none absolute inset-0 size-full">
      <defs>
        <linearGradient id="hero-flow" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffb27a" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#fff" strokeOpacity="0.06" strokeWidth="1.5">
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g fill="none" stroke="url(#hero-flow)" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round">
        {paths.map((d) => (
          <path key={d} d={d} className="flow" />
        ))}
      </g>
    </svg>
  );
}

/** Today's appointments done out of booked, as a ring. */
function HeroRing({ done, total }: { done: number; total: number }) {
  const L = useTx();
  const radius = 40;
  const length = 2 * Math.PI * radius;
  const value = total > 0 ? Math.min(1, done / total) : 0;
  const complete = total > 0 && done >= total;
  return (
    <div className="relative size-20 shrink-0 min-[390px]:size-[5.5rem]" role="img" aria-label={L("{done} of {total} visits done", "{done} מתוך {total} ביקורים בוצעו", { done, total })}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="hero-ring" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor={complete ? "#6ee7b7" : "#ffb27a"} />
            <stop offset="1" stopColor={complete ? "#10b981" : "#e8731f"} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="9" />
        {value > 0 ? (
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="url(#hero-ring)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - value)}
            className="ring-draw"
            style={{ ["--ring-len" as string]: `${length}` }}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="font-mono text-xl leading-none font-bold" dir="ltr">
            {total > 0 ? (
              <>
                {done}
                <span className="text-white/55">/{total}</span>
              </>
            ) : (
              "0"
            )}
          </p>
          <p className="mt-1 text-[9px] font-bold tracking-[0.14em] text-white/65 uppercase">{total > 0 ? L("done", "בוצעו") : L("booked", "תורים")}</p>
        </div>
      </div>
    </div>
  );
}

/** The day at a glance: greeting, progress, money in, and the clock to the next visit. */
function Hero({ now, todays, next }: { now: Date; todays: Appointment[]; next: Appointment | null }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const techName = useDvs((state) => state.settings.techName);
  const archive = useDvs((state) => state.archive);
  const book = useMemo(() => todaysBook(archive), [archive]);
  const date = now.toLocaleDateString(localeOf(lang), { weekday: "long", month: "long", day: "numeric" });
  const done = todays.filter((appt) => appt.status === "done").length;
  const total = todays.filter((appt) => appt.status !== "noshow").length;
  const name = techName.trim().split(/\s+/)[0];
  const startsIn = next ? minutesOfDay(next.time) - nowMinutes(now) : 0;
  const countdown = !next
    ? total > 0
      ? L("All done", "הכול בוצע")
      : L("Free day", "יום פנוי")
    : startsIn > 0
      ? L("in {time}", "בעוד {time}", { time: formatDuration(startsIn, lang) })
      : startsIn > -10
        ? L("Now", "עכשיו")
        : L("{time} ago", "לפני {time}", { time: formatDuration(-startsIn, lang) });
  const tile = "min-w-0 rounded-2xl bg-white/[0.07] p-3 text-start ring-1 ring-white/12 ring-inset backdrop-blur-sm";
  const tileLabel = "truncate text-[10px] font-bold tracking-[0.16em] text-white/65 uppercase";
  return (
    <section className="hero-card relative overflow-hidden rounded-3xl p-5 text-white" aria-label={L("Today", "היום")}>
      <Streaks />
      <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="truncate text-[11px] font-bold tracking-[0.16em] text-white/70 uppercase">{date}</p>
            <WeatherChip />
          </div>
          <h1 className="mt-1.5 text-[1.5rem] leading-[1.1] font-extrabold tracking-tight text-balance min-[390px]:text-[1.7rem]">
            {greeting(now.getHours(), lang)}
            {name ? (
              <>
                , <span className="text-[#ffb98a]">{name}</span>
              </>
            ) : null}
          </h1>
          <p className="mt-1.5 text-sm text-white/75">{daySubtitle(todays, now, lang)}</p>
        </div>
        <HeroRing done={done} total={total} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className={tile}>
          <p className={tileLabel}>{L("Collected", "נגבה היום")}</p>
          <p className="tabular mt-1 truncate font-mono text-[1.4rem] leading-tight font-bold" dir="ltr">
            <CountUp value={money(book.collected)} />
          </p>
          <p className="truncate text-xs text-white/65">
            {book.outstanding > 0 ? L("{amount} still open", "{amount} עוד פתוח", { amount: moneyShort(book.outstanding) }) : L("{n} visits saved", "{n} ביקורים נשמרו", { n: book.count })}
          </p>
        </div>
        <button
          type="button"
          disabled={!next}
          onClick={() => document.getElementById("home-next")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className={cn(tile, "press disabled:cursor-default")}
        >
          <p className={tileLabel}>{L("Next visit", "הביקור הבא")}</p>
          <p className={cn("mt-1 truncate text-[1.4rem] leading-tight font-bold", next && startsIn < -10 ? "text-[#fcd34d]" : "text-white")}>{countdown}</p>
          <p className="truncate text-xs text-white/65">
            {next ? `${formatTime(next.time, lang)} · ${next.clientName || L("Unnamed client", "לקוח ללא שם")}` : L("Nothing else booked", "אין עוד תורים")}
          </p>
        </button>
      </div>
      </div>
    </section>
  );
}

function QuickActions() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const setConfirm = useDvs((state) => state.setConfirm);
  const setScreen = useDvs((state) => state.setScreen);
  const setOverlay = useDvs((state) => state.setOverlay);
  const ui = useHomeUi();
  const running = isClockRunning(job.clock);
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <QuickAction primary icon={<Plus className="size-5" />} label={L("New visit", "ביקור חדש")} sub={L("Start a fresh job", "פתח עבודה חדשה")} onClick={() => setConfirm({ kind: "new" })} />
      <QuickAction
        icon={running ? <span className="clock-dot text-ok" /> : <RotateCcw className="size-5" />}
        label={L("Resume visit", "המשך ביקור")}
        sub={`${job.clientName.trim() || L("No client yet", "עוד אין לקוח")} · ${job.id}`}
        onClick={() => setScreen("intake")}
      />
      <QuickAction icon={<CalendarPlus className="size-5" />} label={L("Book appointment", "קבע תור")} sub={L("Open the schedule", "פתח את היומן")} onClick={() => setScreen("schedule")} />
      <QuickAction
        icon={<CommandIcon className="size-5" />}
        label={L("Command palette", "לוח פקודות")}
        sub={L("Search anything · ⌘K", "חיפוש הכול · ⌘K")}
        onClick={() => setOverlay("palette")}
      />
      <div className="scroll-x col-span-2 -mx-1 flex gap-1.5 px-1 pb-0.5 lg:col-span-4 [&>button]:shrink-0">
        <QuickChip icon={<Receipt />} label={L("Expense", "הוצאה")} onClick={() => ui.setExpense(true)} />
        <QuickChip icon={<Pin />} label={L("Pin a note", "נעץ פתק")} onClick={() => ui.setNoteEdit(true)} />
        <QuickChip
          icon={<MoonStar />}
          label={L("End of day", "סוף היום")}
          onClick={() => {
            ui.setEod(true);
            setTimeout(() => document.getElementById("home-eod")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
          }}
        />
        <QuickChip icon={<LayoutGrid />} label={L("Customize", "התאמה")} onClick={() => ui.setCustomize(true)} />
      </div>
    </div>
  );
}

function QuickChip({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-muted shadow-card hover:border-accent/50 hover:text-fg [&>svg]:size-3.5 [&>svg]:text-accent"
    >
      {icon}
      {label}
    </button>
  );
}

function NextUp({ appt, now }: { appt: Appointment; now: Date }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const setConfirm = useDvs((state) => state.setConfirm);
  const startsIn = minutesOfDay(appt.time) - nowMinutes(now);
  const countdown =
    startsIn > 0
      ? L("in {time}", "בעוד {time}", { time: formatDuration(startsIn, lang) })
      : startsIn > -10
        ? L("now", "עכשיו")
        : L("started {time} ago", "התחיל לפני {time}", { time: formatDuration(-startsIn, lang) });
  return (
    <section id="home-next" className="relative scroll-mt-20 overflow-hidden rounded-2xl border border-accent/60 bg-surface p-4 shadow-lift" aria-label={L("Next up", "הבא בתור")}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent via-accent/70 to-transparent rtl:bg-gradient-to-l" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.14em] text-accent uppercase">
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative size-2 rounded-full bg-accent" />
            </span>
            {L("Next up", "הבא בתור")}
          </p>
          <p className="mt-0.5 truncate text-lg font-extrabold">{appt.clientName || L("Unnamed client", "לקוח ללא שם")}</p>
          <p className="truncate text-sm text-muted">{appt.clientAddress || L("No address", "אין כתובת")}</p>
          {appt.note.trim() ? <p className="mt-1 line-clamp-2 text-xs text-faint">{appt.note}</p> : null}
        </div>
        <div className="shrink-0 text-end">
          <p className="tabular font-mono text-xl font-bold">{formatTime(appt.time, lang)}</p>
          <p className={cn("text-xs font-bold", startsIn < -10 ? "text-warn" : "text-accent")}>{countdown}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn tone="accent" onClick={() => setConfirm({ kind: "fromAppt", id: appt.id })}>
          <Play className="size-4" />
          {L("Start visit", "התחל ביקור")}
        </Btn>
        <ContactRow phone={appt.clientPhone} address={appt.clientAddress} />
      </div>
      <OnMyWay appt={appt} />
    </section>
  );
}

function TodayAppointments({ list, nextId }: { list: Appointment[]; nextId: string | null }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const setConfirm = useDvs((state) => state.setConfirm);
  const setScreen = useDvs((state) => state.setScreen);
  return (
    <Section
      title={L("Today's appointments", "התורים של היום")}
      icon={<CalendarCheck />}
      action={
        <Btn size="sm" tone="ghost" onClick={() => setScreen("schedule")}>
          {L("Schedule", "יומן")}
        </Btn>
      }
    >
      {list.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{L("Nothing booked for today. A good day to call the cleanings coming due.", "אין תורים היום. יום טוב להתקשר ללקוחות שמגיע להם ניקוי.")}</p>
          <Btn size="sm" onClick={() => setScreen("schedule")}>
            <CalendarPlus className="size-4" />
            {L("Book", "קבע תור")}
          </Btn>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((appt) => {
            const finished = appt.status === "done" || appt.status === "noshow";
            const firstName = appt.clientName.trim().split(/\s+/)[0] || "there";
            return (
              <li key={appt.id} className={cn("flex flex-wrap items-center gap-3 py-2.5", appt.id === nextId && "rounded-lg bg-accent-soft/50 px-2")}>
                <span className={cn("tabular min-w-16 shrink-0 font-mono text-sm font-bold whitespace-nowrap", finished && "text-faint line-through")}>{formatTime(appt.time, lang)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{appt.clientName || L("Unnamed client", "לקוח ללא שם")}</p>
                  <p className="truncate text-xs text-muted">{appt.clientAddress}</p>
                </div>
                <Badge tone={APPT_TONE[appt.status]} dot>
                  {apptStatusLabel(appt.status, lang)}
                </Badge>
                <div className="flex items-center gap-1.5">
                  <ContactRow phone={appt.clientPhone} address={appt.clientAddress} message={`Hi ${firstName}, this is ${settings.techName} from ${baseVars(settings).biz}.`} />
                  {!finished ? (
                    <Btn size="md" tone="outline" onClick={() => setConfirm({ kind: "fromAppt", id: appt.id })} title={L("Start visit", "התחל ביקור")}>
                      <Play className="size-4" />
                      <span className="hidden sm:inline">{L("Start", "התחל")}</span>
                    </Btn>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function TodaysBook({ now }: { now: Date }) {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const job = useDvs((state) => state.job);
  const book = useMemo(() => todaysBook(archive), [archive]);
  const today = todayISO();
  const minutes = clockMinutesOn(today, [job, ...latestJobs(archive)], now.getTime());
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <StatCard label={L("Visits today", "ביקורים היום")} value={book.count} />
      <StatCard label={L("Collected", "נגבה")} value={money(book.collected)} tone="ok" />
      <StatCard label={L("Outstanding", "פתוח לגבייה")} value={money(book.outstanding)} tone={book.outstanding > 0 ? "warn" : "plain"} />
      <StatCard
        label={L("On the clock", "על השעון")}
        value={formatDuration(minutes)}
        hint={isClockRunning(job.clock) ? L("Clock running", "השעון רץ") : undefined}
      />
    </div>
  );
}

function MonthGoal() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const goal = useDvs((state) => state.settings.monthlyGoal);
  const setScreen = useDvs((state) => state.setScreen);
  const today = todayISO();
  const pace = useMemo(() => monthPace(archive, today, goal), [archive, today, goal]);
  const monthName = new Date().toLocaleDateString(localeOf(lang), { month: "long" });
  const ahead = pace.gap >= 0;
  return (
    <Section
      title={L("{month} so far", "{month} עד עכשיו", { month: monthName })}
      icon={<TrendingUp />}
      action={
        <Btn size="sm" tone="ghost" onClick={() => setScreen("insights")}>
          {L("Insights", "תובנות")}
        </Btn>
      }
    >
      <div className="flex items-center gap-4">
        <ProgressRing
          value={pace.progress}
          marker={goal > 0 ? pace.day / pace.days : undefined}
          title={L("{pct}% of the monthly goal", "{pct}% מיעד החודש", { pct: Math.round(pace.progress * 100) })}
        >
          <div>
            <p className="tabular font-mono text-lg leading-none font-bold">{goal > 0 ? <CountUp value={`${Math.round(pace.progress * 100)}%`} /> : "—"}</p>
            <p className="mt-1 text-[10px] font-semibold tracking-wider text-faint uppercase">{L("of goal", "מהיעד")}</p>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="tabular font-mono text-2xl font-bold">
            <CountUp value={money(pace.revenue)} />
          </p>
          {goal > 0 ? (
            <p className="text-sm text-muted">
              {L("Goal {goal} · {jobs} jobs", "יעד {goal} · {jobs} עבודות", { goal: moneyShort(goal), jobs: pace.jobs })}
            </p>
          ) : (
            <p className="text-sm text-muted">{L("Set a monthly goal in Settings to track pace.", "הגדר יעד חודשי בהגדרות כדי לעקוב אחרי הקצב.")}</p>
          )}
          {pace.revenue > 0 ? (
            <p className="text-sm">
              {L("On pace for", "בקצב של")} <span className="tabular font-mono font-bold">{moneyShort(pace.projected)}</span>
              {goal > 0 ? (
                <span className={cn("ms-2 text-xs font-bold", ahead ? "text-ok" : "text-warn")}>
                  {ahead
                    ? L("{amount} ahead", "{amount} לפני הקצב", { amount: moneyShort(pace.gap) })
                    : L("{amount} behind", "{amount} מאחורי הקצב", { amount: moneyShort(-pace.gap) })}
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
    </Section>
  );
}

function Receivables() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const markArchivedPaid = useDvs((state) => state.markArchivedPaid);
  const setConfirm = useDvs((state) => state.setConfirm);
  const [showAll, setShowAll] = useState(false);
  const owed = useMemo(() => receivables(archive), [archive]);
  const today = todayISO();
  if (owed.length === 0) return null;
  const total = owed.reduce((sum, job) => sum + totals(job).balance, 0);
  const shown = showAll ? owed : owed.slice(0, 5);
  return (
    <div id="home-receivables">
      <Section title={L("Waiting on payment", "ממתין לתשלום")} icon={<Wallet />} action={<Badge tone="warn">{money(total)}</Badge>}>
        <ul className="divide-y divide-line">
          {shown.map((job) => {
            const age = daysAgo(job.serviceDate, today);
            return (
              <li key={job.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <button type="button" className="min-h-11 min-w-0 flex-1 text-start" onClick={() => setConfirm({ kind: "load", id: job.id })}>
                  <p className="truncate text-sm font-bold">{job.clientName || job.id}</p>
                  <p className="text-xs text-muted">
                    <span className="font-mono">{job.id}</span> · {formatISODate(job.serviceDate, localeOf(lang))}
                    {age > 0 ? <span className={cn("ms-1.5 font-semibold", age > 30 ? "text-danger" : age > 7 ? "text-warn" : "")}>· {L("{n}d", "{n} ימים", { n: age })}</span> : null}
                  </p>
                </button>
                <span className="tabular font-mono text-sm font-bold">{money(totals(job).balance)}</span>
                <div className="flex gap-1.5">
                  {job.clientPhone.trim() ? (
                    <IconLink href={whatsappUrl(job.clientPhone, paymentReminderText(job, settings, templates))} label={L("Send payment reminder", "שלח תזכורת תשלום")} tone="ok">
                      <WhatsAppIcon className="size-4.5" />
                    </IconLink>
                  ) : null}
                  <Btn
                    tone="plain"
                    onClick={() => {
                      markArchivedPaid(job.id);
                      toast.success(L("{id} marked paid", "{id} סומן כשולם", { id: job.id }));
                    }}
                  >
                    <Check className="size-4" />
                    {L("Paid", "שולם")}
                  </Btn>
                </div>
              </li>
            );
          })}
        </ul>
        {owed.length > 5 ? (
          <Btn size="sm" tone="ghost" className="mt-1" onClick={() => setShowAll(!showAll)}>
            {showAll ? L("Show less", "הצג פחות") : L("Show all {n}", "הצג את כל ה־{n}", { n: owed.length })}
          </Btn>
        ) : null}
      </Section>
    </div>
  );
}

function ComingDue() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const reportLang = useDvs((state) => state.reportLang);
  const rows = useMemo(() => comingDue(archive, settings.reminderMonths || 12), [archive, settings.reminderMonths]);
  const [showAll, setShowAll] = useState(false);
  const setScreen = useDvs((state) => state.setScreen);
  if (rows.length === 0) return null;
  const annual = templates.find((item) => item.id === "tpl-annual");
  return (
    <Section title={L("Cleanings coming due", "ניקויים שמגיע זמנם")} icon={<Repeat />} action={<Badge tone="accent">{rows.length}</Badge>}>
      <ul className="divide-y divide-line">
        {(showAll ? rows : rows.slice(0, 6)).map(({ job, days, due }) => {
          const message = annual ? fillTemplate(annual.body, jobVars(job, settings)) : buildFollowUp(job, reportLang, settings);
          return (
            <li key={job.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{job.clientName || job.clientAddress || job.id}</p>
                <p className="text-xs text-muted">
                  {days < 0
                    ? L("Overdue {n} days", "באיחור {n} ימים", { n: -days })
                    : days === 0
                      ? L("Due today", "מגיע היום")
                      : L("Due in {n} days", "בעוד {n} ימים", { n: days })}
                  {" · "}
                  {formatISODate(due, localeOf(lang))}
                </p>
              </div>
              <ContactRow phone={job.clientPhone} address={job.clientAddress} message={message} />
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        {rows.length > 6 ? (
          <Btn size="sm" tone="ghost" onClick={() => setShowAll(!showAll)}>
            {showAll ? L("Show less", "הצג פחות") : L("Show all {n}", "הצג את כל ה־{n}", { n: rows.length })}
          </Btn>
        ) : (
          <span />
        )}
        {rows.length > 1 ? (
          <Btn
            size="sm"
            tone="outline"
            onClick={() => {
              setScreen("marketing");
              useMarketingUi.getState().openWizard("due");
            }}
          >
            <Megaphone className="size-3.5" />
            {L("Text them all", "שלח לכולם")}
          </Btn>
        ) : null}
      </div>
    </Section>
  );
}

function Estimates() {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const setConfirm = useDvs((state) => state.setConfirm);
  const list = useMemo(() => openEstimates(archive), [archive]);
  const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  if (list.length === 0) return null;
  return (
    <Section title={L("Estimates awaiting a decision", "הצעות מחיר שמחכות להחלטה")} icon={<FileText />} action={<Badge>{list.length}</Badge>}>
      <ul className="divide-y divide-line">
        {(showAll ? list : list.slice(0, 5)).map((job) => (
          <li key={job.id} className="flex items-center gap-3 py-2.5">
            <button type="button" className="min-h-11 min-w-0 flex-1 text-start" onClick={() => setConfirm({ kind: "load", id: job.id })}>
              <p className="truncate text-sm font-bold">{job.clientName || job.id}</p>
              <p className="text-xs text-muted">
                {money(totals(job).total)} · {L("sent {n}d ago", "נשלחה לפני {n} ימים", { n: Math.max(0, daysAgo(job.serviceDate, today)) })}
              </p>
            </button>
            {job.clientPhone.trim() ? (
              <IconLink href={whatsappUrl(job.clientPhone, estimateFollowUpText(job, settings, templates))} label={L("Follow up", "מעקב")} tone="ok">
                <WhatsAppIcon className="size-4.5" />
              </IconLink>
            ) : null}
          </li>
        ))}
      </ul>
      {list.length > 5 ? (
        <Btn size="sm" tone="ghost" className="mt-1" onClick={() => setShowAll(!showAll)}>
          {showAll ? L("Show less", "הצג פחות") : L("Show all {n}", "הצג את כל ה־{n}", { n: list.length })}
        </Btn>
      ) : null}
    </Section>
  );
}

function LowStock() {
  const L = useTx();
  const stock = useDvs((state) => state.stock);
  const setScreen = useDvs((state) => state.setScreen);
  const low = stock.filter((item) => item.qty <= item.min);
  if (low.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => setScreen("stock")}
      className="press flex w-full items-start gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-4 text-start"
    >
      <Package className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{L("Low on {n} items — restock before the next job", "חסרים {n} פריטים — כדאי להשלים לפני העבודה הבאה", { n: low.length })}</p>
        <p className="mt-0.5 truncate text-xs text-muted">{low.map((item) => `${item.name} (${item.qty})`).join(" · ")}</p>
      </div>
    </button>
  );
}

function Records() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const today = todayISO();
  const records = useMemo(() => personalRecords(archive, today), [archive, today]);
  const diff = records.jobsThisWeek - records.jobsLastWeek;
  return (
    <Section title={L("Personal records", "שיאים אישיים")} icon={<Trophy />}>
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="min-w-0 rounded-xl bg-surface-2 px-2 py-3">
          <dt className="text-[11px] font-bold tracking-wider text-faint uppercase">{L("Best day", "היום הכי טוב")}</dt>
          <dd className="tabular mt-1 font-mono text-lg font-bold">{records.bestDay ? moneyShort(records.bestDay.revenue) : "—"}</dd>
          <dd className="text-[11px] text-muted">{records.bestDay ? formatISODate(records.bestDay.date, localeOf(lang)) : ""}</dd>
        </div>
        <div className="min-w-0 rounded-xl bg-surface-2 px-2 py-3">
          <dt className="text-[11px] font-bold tracking-wider text-faint uppercase">{L("Top recovery", "שיפור שיא")}</dt>
          <dd className="tabular mt-1 font-mono text-lg font-bold text-ok">{records.bestRecovery ? `+${records.bestRecovery.pct}%` : "—"}</dd>
          <dd className="truncate text-[11px] text-muted">{records.bestRecovery?.job.clientName ?? ""}</dd>
        </div>
        <div className="min-w-0 rounded-xl bg-surface-2 px-2 py-3">
          <dt className="text-[11px] font-bold tracking-wider text-faint uppercase">{L("This week", "השבוע")}</dt>
          <dd className="tabular mt-1 font-mono text-lg font-bold">{records.jobsThisWeek}</dd>
          <dd className={cn("text-[11px] font-semibold", diff > 0 ? "text-ok" : diff < 0 ? "text-warn" : "text-muted")}>
            {L("{n} last week", "{n} בשבוע שעבר", { n: records.jobsLastWeek })}
          </dd>
        </div>
      </dl>
    </Section>
  );
}

function FirstRun() {
  const L = useTx();
  const loadSample = useDvs((state) => state.loadSample);
  const setScreen = useDvs((state) => state.setScreen);
  return (
    <EmptyState
      icon={<Sparkles className="size-8" />}
      title={L("Your day board fills up as you work", "לוח היום מתמלא תוך כדי עבודה")}
      body={L(
        "Save a job and it shows up here: money collected, balances to chase, and cleanings coming due next year. Book an appointment and it lands at the top with call, WhatsApp and directions.",
        "שמור עבודה והיא תופיע כאן: כסף שנגבה, יתרות לגבייה וניקויים שמגיעים בשנה הבאה. קבע תור והוא יופיע למעלה עם חיוג, וואטסאפ וניווט.",
      )}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Btn
            tone="accent"
            onClick={() => {
              loadSample("");
              setScreen("intake");
            }}
          >
            <ClipboardList className="size-4" />
            {L("Try a sample visit", "נסה ביקור לדוגמה")}
          </Btn>
          <Btn onClick={() => setScreen("schedule")}>
            <CalendarClock className="size-4" />
            {L("Book an appointment", "קבע תור")}
          </Btn>
        </div>
      }
    />
  );
}

function AllClear() {
  const L = useTx();
  return (
    <div className="flex items-center gap-3 rounded-xl border border-ok/40 bg-ok-soft p-4">
      <Wallet className="size-5 shrink-0 text-ok" />
      <p className="text-sm font-semibold">{L("Nothing owed, no estimates hanging. Clean books.", "אין חובות פתוחים ואין הצעות תלויות. הספרים נקיים.")}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export function HomeScreen() {
  const now = useMinuteTick();
  const archive = useDvs((state) => state.archive);
  const appointments = useDvs((state) => state.appointments);
  const today = todayISO();
  const todays = useMemo(() => todaysAppointments(appointments, today), [appointments, today]);
  const next = pickNextUp(todays, nowMinutes(now));
  const firstLaunch = archive.length === 0 && appointments.length === 0;
  const hasOpenMoney = useMemo(
    () => latestJobs(archive).some((job) => job.payStatus === "estimate" || (job.payStatus === "due" && totals(job).balance > 0)),
    [archive],
  );
  const { order, hidden } = useHomeLayout();
  const noteEditing = useHomeUi((state) => state.noteEdit);
  const pinnedNote = useDvs((state) => state.settings.pinnedNote ?? "");
  const overdueAppts = appointments.filter(
    (appt) => appt.date < today && (appt.status === "booked" || appt.status === "confirmed") && daysBetweenISO(appt.date, today) <= 14,
  ).length;

  // Every card, or null when it has nothing to say today. Order and visibility come from Settings.
  const cards: Record<HomeCardId, ReactNode> = {
    pinned: pinnedNote.trim() || noteEditing ? <PinnedNote /> : null,
    next: next ? <NextUp appt={next} now={now} /> : null,
    appointments: <TodayAppointments list={todays} nextId={next?.id ?? null} />,
    map: todays.length > 0 ? <DayMapCard /> : null,
    overdue: overdueAppts > 0 ? <OverdueAppointments count={overdueAppts} /> : null,
    ideas: todays.length === 0 ? <FreeDayIdeas /> : null,
    book: <TodaysBook now={now} />,
    daily: <DailyGoalCard />,
    calls: <CallListCard />,
    stock: <LowStock />,
    month: <MonthGoal />,
    records: <Records />,
    receivables: <Receivables />,
    estimates: <Estimates />,
    due: <ComingDue />,
    tomorrow: now.getHours() >= 12 || todays.length === 0 ? <TomorrowCard /> : null,
    eod: <EndOfDayCard now={now} />,
  };

  return (
    <div className="space-y-4">
      <Hero now={now} todays={todays} next={next} />
      <QuickActions />
      {firstLaunch ? (
        <>
          <PinnedNote />
          <FirstRun />
        </>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {order
            .filter((id) => !hidden.has(id))
            .map((id) => {
              const node = cards[id];
              if (!node) return null;
              return (
                <div key={id} className={cn("min-w-0 empty:hidden", WIDE.has(id) && "lg:col-span-2")}>
                  {node}
                </div>
              );
            })}
          {archive.length > 0 && !hasOpenMoney ? (
            <div className="lg:col-span-2">
              <AllClear />
            </div>
          ) : null}
        </div>
      )}
      <QuickExpenseSheet />
      <CustomizeSheet />
    </div>
  );
}

const WIDE = new Set<HomeCardId>(HOME_CARDS.filter((c) => c.wide).map((c) => c.id));

/** Past appointments still marked booked: nudges the tech to close them out. */
function OverdueAppointments({ count }: { count: number }) {
  const L = useTx();
  const setScreen = useDvs((state) => state.setScreen);
  return (
    <button
      type="button"
      onClick={() => setScreen("schedule")}
      className="press flex min-h-11 w-full items-center gap-3 rounded-2xl border border-warn/40 bg-warn-soft px-4 py-3 text-start"
    >
      <AlertTriangle className="size-5 shrink-0 text-warn" />
      <span className="flex-1 text-sm font-semibold">
        {L("{n} past appointments are still open — mark them done or no-show.", "{n} תורים שעברו עדיין פתוחים — סמן בוצע או לא הגיע.", { n: count })}
      </span>
    </button>
  );
}
