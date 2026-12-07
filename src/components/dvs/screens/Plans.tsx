import { CalendarDays, CalendarPlus, Copy, Download, Plus, RefreshCw, Repeat, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import { download } from "@/lib/dvs/exporters";
import { latestJobs } from "@/lib/dvs/book";
import { buildClients, displayName } from "@/lib/dvs/crm";
import {
  churnStats,
  daysToRenew,
  lifetimeValue,
  mrrSeries,
  needsReminder,
  perVisit,
  renewalStage,
  tierMix,
  newPlan,
  nextVisit,
  planKpis,
  planSummary,
  plansCsv,
  renewalMessage,
  renewalsDue,
  renewed,
  visitsInWindow,
} from "@/lib/dvs/plans";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { PlanStatus, ServicePlan } from "@/lib/dvs/types";
import { BarList, Sparkline } from "../charts";
import { PlanSheet } from "../plans/PlanSheet";
import { SCHEDULE_DAYS, ScheduleSheet } from "../plans/ScheduleSheet";
import { statusLabel, statusTone, tierLabel } from "../plans/labels";
import { usePlansUi } from "../plans/state";
import { Badge, Btn, EmptyState, PageTitle, Section, Segment, StatCard, WhatsAppIcon, controlClass } from "../ui";

function openNewPlan() {
  useDvs.getState().setScreen("plans");
  usePlansUi.getState().edit(newPlan(), true);
}

function exportPlans() {
  download(`dvs-plans-${todayISO()}.csv`, plansCsv(useDvs.getState().plans), "text/csv");
}

function sortByName(plans: ServicePlan[]) {
  return [...plans].sort((a, b) => a.clientName.localeCompare(b.clientName));
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Plans", "תוכניות");
  const app = useDvs.getState();
  const renewals = renewalsDue(app.plans).length;
  const commands: Command[] = [
    {
      id: "plans-new",
      group,
      title: L("New maintenance plan", "תוכנית תחזוקה חדשה"),
      keywords: "membership plan subscription recurring annual landlord תוכנית מנוי",
      run: openNewPlan,
    },
    {
      id: "plans-renewals",
      group,
      title: L("Plans: renewals due", "תוכניות: חידושים קרובים"),
      keywords: "renew renewal expiring membership חידוש",
      hint: renewals ? String(renewals) : undefined,
      run: () => {
        app.setScreen("plans");
        usePlansUi.getState().focusOn("renewals");
      },
    },
    {
      id: "plans-schedule",
      group,
      title: L("Schedule plan visits", "קביעת ביקורי תוכנית"),
      keywords: "book plan visits batch appointments 60 days קביעה ביקורים",
      run: () => {
        app.setScreen("plans");
        usePlansUi.getState().setScheduling(true);
      },
    },
    {
      id: "plans-csv",
      group,
      title: L("Export plans (CSV)", "ייצוא תוכניות (CSV)"),
      keywords: "csv excel export download",
      run: exportPlans,
    },
  ];
  return commands;
});

type Filter = "all" | PlanStatus;
type Sort = "name" | "renewal" | "price";

export function PlansScreen() {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const locale = localeOf(lang);
  const plans = useDvs((s) => s.plans);
  const appointments = useDvs((s) => s.appointments);
  const upsert = useDvs((s) => s.upsert);
  const edit = usePlansUi((s) => s.edit);
  const setScheduling = usePlansUi((s) => s.setScheduling);
  const focus = usePlansUi((s) => s.focus);
  const [filter, setFilter] = useState<Filter>("active");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const archive = useDvs((s) => s.archive);
  const clientNotes = useDvs((s) => s.clientNotes);

  const today = todayISO();
  const series = useMemo(() => mrrSeries(plans, 12, today), [plans, today]);
  const churn = useMemo(() => churnStats(plans, today), [plans, today]);
  const mix = useMemo(() => tierMix(plans), [plans]);
  const upcoming = useMemo(() => visitsInWindow(plans, appointments, 14, today), [plans, appointments, today]);
  const toRemind = useMemo(() => plans.filter((plan) => needsReminder(plan, today)), [plans, today]);
  const overdueAuto = useMemo(() => plans.filter((plan) => plan.status === "active" && plan.autoRenew && daysToRenew(plan, today) < 0), [plans, today]);
  // Repeat clients (2+ visits) who aren't on a plan yet: the easiest plan sale there is.
  const candidates = useMemo(() => {
    const onPlan = new Set(plans.filter((p) => p.status !== "cancelled").map((p) => p.clientPhone.replace(/\D/g, "").slice(-10)).filter(Boolean));
    const onPlanAddr = new Set(plans.filter((p) => p.status !== "cancelled").map((p) => p.clientAddress.trim().toLowerCase()).filter(Boolean));
    return buildClients(latestJobs(archive), clientNotes, settings.reminderMonths || 12, today)
      .filter((c) => c.visitCount >= 2 && !c.doNotContact)
      .filter((c) => !c.phones.some((ph) => onPlan.has(ph.replace(/\D/g, "").slice(-10))) && !c.addresses.some((a) => onPlanAddr.has(a.trim().toLowerCase())))
      .sort((a, b) => b.visitCount - a.visitCount || b.lifetimeValue - a.lifetimeValue)
      .slice(0, 5);
  }, [archive, clientNotes, plans, settings.reminderMonths, today]);

  const kpis = useMemo(() => planKpis(plans, today), [plans, today]);
  const renewals = useMemo(() => renewalsDue(plans, 30, today), [plans, today]);
  const toBook = useMemo(
    () => visitsInWindow(plans, appointments, SCHEDULE_DAYS, today).filter((visit) => !visit.existing).length,
    [plans, appointments, today],
  );
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ordered =
      sort === "renewal" ? [...plans].sort((a, b) => a.renewDate.localeCompare(b.renewDate)) : sort === "price" ? [...plans].sort((a, b) => b.price - a.price) : sortByName(plans);
    return ordered.filter(
      (plan) =>
        (filter === "all" || plan.status === filter) &&
        (!q || [plan.clientName, plan.clientPhone, plan.clientAddress, plan.note].some((field) => field.toLowerCase().includes(q))),
    );
  }, [plans, filter, query, sort]);

  const markReminded = (plan: ServicePlan) => upsert("plans", { ...plan, remindedAt: new Date().toISOString() });
  const renewAll = () => {
    const before = overdueAuto;
    for (const plan of before) upsert("plans", renewed(plan));
    toast.success(L("Renewed {n} auto-renew plans", "חודשו {n} תוכניות", { n: before.length }), {
      action: { label: L("Undo", "בטל"), onClick: () => before.forEach((plan) => upsert("plans", plan)) },
    });
  };

  useEffect(() => {
    if (!focus) return;
    const id = focus.to === "renewals" ? "plans-renewals" : "plans-list";
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const renew = (plan: ServicePlan) => {
    const next = renewed(plan);
    upsert("plans", next);
    toast.success(L("{name} renewed until {date}", "{name} חודש עד {date}", { name: plan.clientName, date: formatISODate(next.renewDate, locale) }), {
      action: { label: L("Undo", "בטל"), onClick: () => upsert("plans", plan) },
    });
  };

  const copyAll = async () => {
    const active = sortByName(plans.filter((plan) => plan.status !== "cancelled"));
    const text = active.map((plan) => planSummary(plan, settings, today)).join("\n\n");
    const ok = await copyText(text);
    if (ok) toast.success(L("Copied {n} plan summaries", "הועתקו {n} סיכומי תוכניות", { n: active.length }));
    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
  };

  const sheets = (
    <>
      <PlanSheet />
      <ScheduleSheet />
    </>
  );

  const title = (
    <PageTitle
      title={L("Maintenance plans", "תוכניות תחזוקה")}
      sub={plans.length ? L("Recurring revenue you can count on", "הכנסה חוזרת שאפשר לסמוך עליה") : undefined}
      action={
        <Btn tone="accent" onClick={openNewPlan}>
          <Plus className="size-4" />
          {L("New plan", "תוכנית חדשה")}
        </Btn>
      }
    />
  );

  if (plans.length === 0) {
    return (
      <>
        {title}
        <EmptyState
          icon={<Repeat className="size-8" />}
          title={L("No plans yet", "אין תוכניות עדיין")}
          body={L(
            "Sell a yearly plan at the end of a good visit: Basic for one cleaning a year, Plus for two with the hood and CO check, Landlord for a whole building.",
            "הצע תוכנית שנתית בסוף ביקור טוב: בסיסי לניקוי אחד בשנה, פלוס לשניים עם כיסוי ובדיקת CO, בעל נכס לבניין שלם.",
          )}
          action={
            <Btn tone="accent" onClick={openNewPlan}>
              <Plus className="size-4" />
              {L("New plan", "תוכנית חדשה")}
            </Btn>
          }
        />
        {sheets}
      </>
    );
  }

  const filters: { id: Filter; label: string }[] = [
    { id: "active", label: `${statusLabel(lang, "active")} ${kpis.active}` },
    { id: "paused", label: `${statusLabel(lang, "paused")} ${kpis.paused}` },
    { id: "cancelled", label: `${statusLabel(lang, "cancelled")} ${kpis.churned}` },
    { id: "all", label: `${L("All", "הכל")} ${plans.length}` },
  ];

  return (
    <>
      {title}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label={L("Active plans", "תוכניות פעילות")} value={kpis.active} onClick={() => setFilter("active")} />
        <StatCard label={L("ARR", "הכנסה שנתית")} value={<span dir="ltr">{moneyShort(kpis.arr)}</span>} tone="accent" hint={L("per year", "לשנה")} />
        <StatCard
          label={L("MRR", "הכנסה חודשית")}
          value={<span dir="ltr">{moneyShort(kpis.mrr)}</span>}
          hint={
            series.some((p) => p.mrr > 0) ? (
              <Sparkline values={series.map((p) => p.mrr)} title={L("MRR over the last 12 months: {a}", "הכנסה חודשית ב-12 החודשים האחרונים: {a}", { a: series.map((p) => moneyShort(p.mrr)).join(", ") })} />
            ) : (
              L("monthly equivalent", "ממוצע לחודש")
            )
          }
        />
        <StatCard
          label={L("Renewals due", "חידושים")}
          value={kpis.renewals}
          hint={L("next 30 days", "30 יום")}
          tone={kpis.renewals > 0 ? "warn" : "plain"}
          onClick={() => usePlansUi.getState().focusOn("renewals")}
        />
        <StatCard
          label={L("Churn (12 mo)", "נטישה (12 ח׳)")}
          value={churn.rate === null ? "—" : `${Math.round(churn.rate * 100)}%`}
          hint={churn.lost ? L("{n} lost · {a}/yr", "{n} עזבו · {a} לשנה", { n: churn.lost, a: moneyShort(churn.lostArr) }) : L("none lost", "אף אחד לא עזב")}
          tone={churn.rate !== null && churn.rate > 0.15 ? "danger" : churn.lost > 0 ? "warn" : "ok"}
          onClick={() => setFilter("cancelled")}
        />
        <StatCard label={L("Average plan", "תוכנית ממוצעת")} value={<span dir="ltr">{money(kpis.avg)}</span>} hint={L("per year", "לשנה")} />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold">{L("Plan visits, next {days} days", "ביקורי תוכנית, {days} ימים קרובים", { days: SCHEDULE_DAYS })}</p>
          <p className="text-sm text-muted">
            {toBook > 0
              ? L("{n} not on the calendar yet", "{n} עוד לא ביומן", { n: toBook })
              : L("Everything due is already booked.", "כל מה שמגיע כבר ביומן.")}
          </p>
        </div>
        <Btn tone={toBook > 0 ? "accent" : "plain"} onClick={() => setScheduling(true)}>
          <CalendarPlus className="size-4" />
          {L("Schedule plan visits", "קבע ביקורי תוכנית")}
        </Btn>
      </div>

      <div id="plans-renewals" className="scroll-mt-24">
        <Section
          title={L("Renewals in the next 30 days", "חידושים ב-30 הימים הקרובים")}
          action={
            <span className="flex items-center gap-1.5">
              {overdueAuto.length > 1 ? (
                <Btn size="sm" tone="outline" onClick={renewAll}>
                  <RefreshCw className="size-3.5" />
                  {L("Renew {n} auto", "חדש {n} אוטומטיות", { n: overdueAuto.length })}
                </Btn>
              ) : null}
              {renewals.length ? <Badge tone="warn">{renewals.length}</Badge> : null}
            </span>
          }
        >
          {toRemind.length ? (
            <p className="mb-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              {L("{n} clients are due a renewal reminder (30 days, 2 weeks and on the day).", "{n} לקוחות צריכים תזכורת חידוש (30 יום, שבועיים וביום עצמו).", { n: toRemind.length })}
            </p>
          ) : null}
          {renewals.length === 0 ? (
            <p className="text-sm text-muted">{L("Nothing up for renewal this month.", "אין חידושים החודש.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {renewals.map((plan) => {
                const days = daysToRenew(plan, today);
                const stage = renewalStage(plan, today);
                const due = needsReminder(plan, today);
                return (
                  <li key={plan.id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <button type="button" className="min-w-0 flex-1 text-start" onClick={() => edit(plan, false)}>
                      <span className="block truncate font-semibold">{plan.clientName || plan.clientPhone}</span>
                      <span className="block text-xs text-muted">
                        {tierLabel(lang, plan.tier)} · <span dir="ltr">{money(plan.price)}</span> ·{" "}
                        <span className={days < 0 ? "font-bold text-danger" : days <= 7 ? "font-bold text-warn" : ""}>
                          {days < 0
                            ? L("{n} days overdue", "באיחור {n} ימים", { n: -days })
                            : days === 0
                              ? L("renews today", "מתחדש היום")
                              : L("in {n} days", "בעוד {n} ימים", { n: days })}
                        </span>
                        {plan.autoRenew ? ` · ${L("auto", "אוטומטי")}` : ""}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-faint">
                        {stage ? (
                          <Badge tone={due ? "warn" : "plain"}>
                            {stage === "due" ? L("Due-day reminder", "תזכורת ביום") : stage === "fortnight" ? L("2-week reminder", "תזכורת שבועיים") : L("30-day reminder", "תזכורת 30 יום")}
                          </Badge>
                        ) : null}
                        {plan.remindedAt
                          ? L("reminded {d}", "נשלחה תזכורת {d}", { d: formatISODate(plan.remindedAt.slice(0, 10), locale) })
                          : L("not reminded yet", "עוד לא נשלחה תזכורת")}
                      </span>
                    </button>
                    {plan.clientPhone ? (
                      <a
                        className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold"
                        href={whatsappUrl(plan.clientPhone, renewalMessage(plan, settings))}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => markReminded(plan)}
                      >
                        <WhatsAppIcon className="size-4" />
                        <span className="hidden sm:inline">{L("Message", "הודעה")}</span>
                      </a>
                    ) : null}
                    <Btn onClick={() => renew(plan)}>
                      <RefreshCw className="size-4" />
                      {L("Renew", "חדש")}
                    </Btn>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title={L("Plan visits, next 14 days", "ביקורי תוכנית, 14 ימים")} icon={<CalendarDays />}>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">{L("No plan visits in the next two weeks.", "אין ביקורי תוכנית בשבועיים הקרובים.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.slice(0, 8).map((visit) => (
                <li key={`${visit.plan.id}-${visit.date}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <button type="button" className="min-w-0 flex-1 truncate text-start font-semibold" onClick={() => edit(visit.plan, false)}>
                    {visit.plan.clientName || visit.plan.clientPhone}
                  </button>
                  <span className="shrink-0 text-xs text-muted">{formatISODate(visit.date, locale)}</span>
                  {visit.existing ? <Badge tone="ok">{L("Booked", "נקבע")}</Badge> : <Badge tone="warn">{L("Not booked", "לא נקבע")}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={L("Plan revenue by tier", "הכנסה לפי מסלול")}>
          {mix.length ? (
            <BarList
              title={L("Yearly plan revenue by tier", "הכנסה שנתית לפי מסלול")}
              rows={mix.map((row) => ({
                id: row.tier,
                label: `${tierLabel(lang, row.tier)} · ${row.count}`,
                value: row.arr,
                display: moneyShort(row.arr),
                hint: kpis.arr > 0 ? `${Math.round((row.arr / kpis.arr) * 100)}%` : undefined,
              }))}
            />
          ) : (
            <p className="text-sm text-muted">{L("No active plans.", "אין תוכניות פעילות.")}</p>
          )}
        </Section>
      </div>

      {candidates.length ? (
        <Section title={L("Repeat clients without a plan", "לקוחות חוזרים בלי תוכנית")} icon={<Sparkles />}>
          <ul className="divide-y divide-line">
            {candidates.map((client) => (
              <li key={client.key} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{displayName(client, L("Client", "לקוח"))}</span>
                  <span className="block truncate text-xs text-muted">
                    {L("{n} visits · {a} lifetime", "{n} ביקורים · {a} סה״כ", { n: client.visitCount, a: moneyShort(client.lifetimeValue) })}
                  </span>
                </span>
                <Btn
                  size="sm"
                  tone="outline"
                  onClick={() =>
                    usePlansUi.getState().edit(
                      newPlan("basic", { clientName: displayName(client, ""), clientPhone: client.phones[0] ?? "", clientAddress: client.addresses[0] ?? "" }),
                      true,
                    )
                  }
                >
                  <Plus className="size-3.5" />
                  {L("Offer a plan", "הצע תוכנית")}
                </Btn>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div id="plans-list" className="scroll-mt-24 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Segment label={L("Status", "סטטוס")} value={filter} options={filters} onChange={setFilter} />
          <div className="flex flex-wrap gap-2">
            <Segment<Sort>
              label={L("Sort", "מיון")}
              value={sort}
              onChange={setSort}
              options={[
                { id: "name", label: L("Name", "שם") },
                { id: "renewal", label: L("Renewal", "חידוש") },
                { id: "price", label: L("Price", "מחיר") },
              ]}
            />
            <Btn onClick={() => void copyAll()} title={L("Copy plan summaries", "העתק סיכומי תוכניות")}>
              <Copy className="size-4" />
              <span className="hidden sm:inline">{L("Copy summary", "העתק סיכום")}</span>
            </Btn>
            <Btn onClick={exportPlans} title={L("Export CSV", "ייצוא CSV")}>
              <Download className="size-4" />
              <span className="hidden sm:inline">CSV</span>
            </Btn>
          </div>
        </div>
        <label className="relative block">
          <span className="sr-only">{L("Search plans", "חיפוש תוכניות")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={cn(controlClass, "ps-9")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={L("Client, phone or address", "לקוח, טלפון או כתובת")}
          />
        </label>

        {visible.length === 0 ? (
          <EmptyState title={L("No plans here", "אין תוכניות כאן")} />
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2">
            {visible.map((plan) => (
              <li key={plan.id}>
                <PlanRow plan={plan} today={today} onOpen={() => edit(plan, false)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {sheets}
    </>
  );
}

function PlanRow({ plan, today, onOpen }: { plan: ServicePlan; today: string; onOpen: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const next = nextVisit(plan, today);
  const days = daysToRenew(plan, today);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-start gap-3 rounded-xl border border-line bg-surface px-3 py-3 text-start transition-colors hover:border-accent"
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate font-bold">{plan.clientName || plan.clientPhone || L("No name", "ללא שם")}</span>
          <Badge tone="accent">
            {tierLabel(lang, plan.tier)}
            {plan.tier === "landlord" ? ` · ${L("{n} units", "{n} דירות", { n: plan.units })}` : ""}
          </Badge>
          {plan.status !== "active" ? <Badge tone={statusTone(plan.status)}>{statusLabel(lang, plan.status)}</Badge> : null}
        </span>
        {plan.clientAddress ? <span className="mt-0.5 block truncate text-sm text-muted">{plan.clientAddress}</span> : null}
        <span className="mt-1 block text-xs text-faint">
          {L("{n}× a year", "{n} פעמים בשנה", { n: plan.visitsPerYear })} (<span dir="ltr">{moneyShort(perVisit(plan))}</span> {L("/visit", "לביקור")})
          {next ? ` · ${L("next visit {date}", "ביקור הבא {date}", { date: formatISODate(next, locale) })}` : ""}
          {plan.status !== "cancelled" ? (
            <>
              {" · "}
              <span className={days < 0 ? "font-bold text-danger" : days <= 30 ? "font-bold text-warn" : ""}>
                {days < 0 ? L("renewal overdue", "חידוש באיחור") : L("renews in {n} days", "חידוש בעוד {n} ימים", { n: days })}
              </span>
            </>
          ) : null}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <span dir="ltr" className="block font-mono text-sm font-bold">
          {moneyShort(plan.price)}
        </span>
        <span className="block text-xs text-faint">{L("/ year", "לשנה")}</span>
        <span className="block text-[10px] text-faint" title={L("Brought in so far", "הכנסה עד היום")}>
          {L("LTV", "ערך")} <span dir="ltr">{moneyShort(lifetimeValue(plan, today))}</span>
        </span>
      </span>
    </button>
  );
}
