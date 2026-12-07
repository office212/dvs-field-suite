import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  Check,
  ClipboardList,
  Command as CommandIcon,
  MapPin,
  Package,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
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
import { Badge, Btn, EmptyState, Section, StatCard, WhatsAppIcon } from "../ui";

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
        "grid size-11 shrink-0 place-items-center rounded-lg border",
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
        "flex min-h-16 items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors",
        primary ? "border-accent bg-accent text-ink" : "border-line bg-surface hover:border-accent",
      )}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", primary ? "bg-ink/10" : "bg-accent-soft text-accent")}>{icon}</span>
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

function Header({ now }: { now: Date }) {
  const lang = useDvs((state) => state.settings.uiLang);
  const techName = useDvs((state) => state.settings.techName);
  const date = now.toLocaleDateString(localeOf(lang), { weekday: "long", month: "long", day: "numeric" });
  return (
    <div>
      <p className="text-sm font-semibold text-muted">{date}</p>
      <h1 className="text-2xl font-extrabold tracking-tight">
        {greeting(now.getHours(), lang)}
        {techName.trim() ? `, ${techName.trim()}` : ""}
      </h1>
    </div>
  );
}

function QuickActions() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const setConfirm = useDvs((state) => state.setConfirm);
  const setScreen = useDvs((state) => state.setScreen);
  const setOverlay = useDvs((state) => state.setOverlay);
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
    </div>
  );
}

function NextUp({ appt, now }: { appt: Appointment; now: Date }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const setConfirm = useDvs((state) => state.setConfirm);
  const startsIn = minutesOfDay(appt.time) - nowMinutes(now);
  const countdown =
    startsIn > 0
      ? L("in {time}", "בעוד {time}", { time: formatDuration(startsIn) })
      : startsIn > -10
        ? L("now", "עכשיו")
        : L("started {time} ago", "התחיל לפני {time}", { time: formatDuration(-startsIn) });
  const onWay = templates.find((item) => item.id === "tpl-onway");
  const firstName = appt.clientName.trim().split(/\s+/)[0] || "there";
  const onWayText = onWay
    ? fillTemplate(onWay.body, { ...baseVars(settings), name: firstName, address: appt.clientAddress, time: appt.time })
    : `Hi ${firstName}, this is ${settings.techName}. I'm on my way.`;
  return (
    <section className="rounded-xl border-2 border-accent bg-surface p-4" aria-label={L("Next up", "הבא בתור")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-widest text-accent uppercase">{L("Next up", "הבא בתור")}</p>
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
        <ContactRow phone={appt.clientPhone} address={appt.clientAddress} message={onWayText} />
      </div>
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
                <span className={cn("tabular w-16 shrink-0 font-mono text-sm font-bold", finished && "text-faint line-through")}>{formatTime(appt.time, lang)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{appt.clientName || L("Unnamed client", "לקוח ללא שם")}</p>
                  <p className="truncate text-xs text-muted">{appt.clientAddress}</p>
                </div>
                <Badge tone={APPT_TONE[appt.status]}>{apptStatusLabel(appt.status, lang)}</Badge>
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
            <p className="tabular font-mono text-lg leading-none font-bold">{goal > 0 ? `${Math.round(pace.progress * 100)}%` : "—"}</p>
            <p className="mt-1 text-[10px] font-semibold tracking-wider text-faint uppercase">{L("of goal", "מהיעד")}</p>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="tabular font-mono text-2xl font-bold">{money(pace.revenue)}</p>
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
      <Section title={L("Waiting on payment", "ממתין לתשלום")} action={<Badge tone="warn">{money(total)}</Badge>}>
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
  if (rows.length === 0) return null;
  const annual = templates.find((item) => item.id === "tpl-annual");
  return (
    <Section title={L("Cleanings coming due", "ניקויים שמגיע זמנם")} action={<Badge tone="accent">{rows.length}</Badge>}>
      <ul className="divide-y divide-line">
        {rows.slice(0, 6).map(({ job, days, due }) => {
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
  const today = todayISO();
  if (list.length === 0) return null;
  return (
    <Section title={L("Estimates awaiting a decision", "הצעות מחיר שמחכות להחלטה")} action={<Badge>{list.length}</Badge>}>
      <ul className="divide-y divide-line">
        {list.slice(0, 5).map((job) => (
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
      className="flex w-full items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 text-start"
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
    <Section title={L("Personal records", "שיאים אישיים")} action={<Trophy className="size-4 text-accent" />}>
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-surface-2 px-2 py-3">
          <dt className="text-[11px] font-bold tracking-wider text-faint uppercase">{L("Best day", "היום הכי טוב")}</dt>
          <dd className="tabular mt-1 font-mono text-lg font-bold">{records.bestDay ? moneyShort(records.bestDay.revenue) : "—"}</dd>
          <dd className="text-[11px] text-muted">{records.bestDay ? formatISODate(records.bestDay.date, localeOf(lang)) : ""}</dd>
        </div>
        <div className="rounded-lg bg-surface-2 px-2 py-3">
          <dt className="text-[11px] font-bold tracking-wider text-faint uppercase">{L("Top recovery", "שיפור שיא")}</dt>
          <dd className="tabular mt-1 font-mono text-lg font-bold text-ok">{records.bestRecovery ? `+${records.bestRecovery.pct}%` : "—"}</dd>
          <dd className="truncate text-[11px] text-muted">{records.bestRecovery?.job.clientName ?? ""}</dd>
        </div>
        <div className="rounded-lg bg-surface-2 px-2 py-3">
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
  const overdueAppts = appointments.filter(
    (appt) => appt.date < today && (appt.status === "booked" || appt.status === "confirmed") && daysBetweenISO(appt.date, today) <= 14,
  ).length;

  return (
    <div className="space-y-4">
      <Header now={now} />
      <QuickActions />
      {firstLaunch ? (
        <FirstRun />
      ) : (
        <>
          {next ? <NextUp appt={next} now={now} /> : null}
          <TodayAppointments list={todays} nextId={next?.id ?? null} />
          {overdueAppts > 0 ? <OverdueAppointments count={overdueAppts} /> : null}
          <TodaysBook now={now} />
          <LowStock />
          <div className="grid gap-4 lg:grid-cols-2">
            <MonthGoal />
            <Records />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Receivables />
            <Estimates />
            <ComingDue />
          </div>
          {archive.length > 0 && !hasOpenMoney ? <AllClear /> : null}
        </>
      )}
    </div>
  );
}

/** Past appointments still marked booked: nudges the tech to close them out. */
function OverdueAppointments({ count }: { count: number }) {
  const L = useTx();
  const setScreen = useDvs((state) => state.setScreen);
  return (
    <button
      type="button"
      onClick={() => setScreen("schedule")}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-start"
    >
      <AlertTriangle className="size-5 shrink-0 text-warn" />
      <span className="flex-1 text-sm font-semibold">
        {L("{n} past appointments are still open — mark them done or no-show.", "{n} תורים שעברו עדיין פתוחים — סמן בוצע או לא הגיע.", { n: count })}
      </span>
    </button>
  );
}
