import { PayOptionsBlock } from "@/components/dvs/payments/PayOptionsBlock";
import { addMonthsISO, formatISODate, isoFromDate, money, pricedLines, todayISO, totals } from "@/lib/dvs/calc";
import { BRAND } from "@/lib/dvs/brand";
import { ACTIONS, byId, COMPANY, DRYERS, HAZARDS, TERMINATIONS } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
import { paymentMethodsFor } from "@/lib/dvs/payments";
import {
  CODE_DISCLAIMER,
  effectiveAnswers,
  INSPECTION_GROUPS,
  itemsIn,
  LENGTH_ITEM,
  readInspection,
  scoreInspection,
  SEVERITY_LABEL,
  VERDICT_LABEL,
  type InspectionScore,
} from "@/lib/dvs/inspection";
import type { Inspection, InspectionAnswer, Job, PlanTier, ReportLang, ServicePlan, Settings } from "@/lib/dvs/types";
import { QrCode } from "../extras";
import { Block, DocFooter, Items, Letterhead, Page, Party, SignatureLine, Totals, type TotalRow } from "./paper";
import { daysPastDue, docPrefs, invoiceNumber } from "./prefs";
import { d, DOC_LOCALES, type DocKey } from "./strings";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function addDaysISO(iso: string, days: number) {
  const [y, m, day] = iso.split("-").map(Number);
  return isoFromDate(new Date(y || 2026, (m || 1) - 1, (day || 1) + days));
}

function fmt(iso: string, lang: ReportLang) {
  return formatISODate(iso, DOC_LOCALES[lang]);
}

function businessName(settings: Settings) {
  return settings.businessName.trim() || COMPANY.name;
}

function systemLine(job: Job, lang: ReportLang) {
  return [byId(TERMINATIONS, job.termination)?.name[lang], byId(DRYERS, job.dryer)?.name[lang]].filter(Boolean).join(" · ");
}

/** What has been paid on a job and what is still owed. Estimates owe nothing. */
export function jobBalance(job: Job) {
  const sum = totals(job);
  if (job.payStatus === "estimate") return { sum, received: 0, owed: 0 };
  const received = job.payStatus === "paid" ? sum.total : sum.deposit;
  return { sum, received, owed: Math.max(0, Math.round((sum.total - received) * 100) / 100) };
}

/** Date the money came in: the recorded paid-at time, else the service date. */
export function paidDateOf(job: Job) {
  return job.paidAt ? isoFromDate(new Date(job.paidAt)) : job.serviceDate;
}

function chargeRows(job: Job, lang: ReportLang, withTip = true): TotalRow[] {
  const sum = totals(job);
  const rows: TotalRow[] = [{ label: d(lang, "subtotal"), value: money(sum.subtotal) }];
  if (sum.discount > 0) rows.push({ label: d(lang, "discount"), value: `-${money(sum.discount)}`, tone: "ok" });
  if (sum.tax > 0) rows.push({ label: `${d(lang, "tax")} (${sum.taxRate}%)`, value: money(sum.tax) });
  if (withTip && sum.tip > 0) rows.push({ label: d(lang, "tip"), value: money(sum.tip) });
  rows.push({ label: d(lang, "total"), value: money(sum.total), strong: true });
  return rows;
}

/** Online pay options with a scan-to-pay QR; plain Zelle / check instructions when none are set up. */
function PayBlock({ settings, lang, amount, reference }: { settings: Settings; lang: ReportLang; amount: number; reference: string }) {
  if (paymentMethodsFor(settings, amount).length === 0) return <HowToPay settings={settings} lang={lang} reference={reference} />;
  return <PayOptionsBlock amount={amount} jobId={reference} lang={lang} settings={settings} variant="paper" className="doc-row mt-6" />;
}

function HowToPay({ settings, lang, reference }: { settings: Settings; lang: ReportLang; reference: string }) {
  const zelle = [settings.phone, settings.email]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" / ");
  return (
    <Block title={d(lang, "howToPay")}>
      <ul className="list-disc space-y-0.5 ps-5">
        {zelle ? <li>{d(lang, "payZelle", { to: zelle })}</li> : null}
        <li>{d(lang, "payCheck", { name: businessName(settings) })}</li>
        <li>{d(lang, "payOnSite")}</li>
      </ul>
      <p className="mt-1.5 text-paper-muted">{d(lang, "payRef", { id: reference })}</p>
    </Block>
  );
}

/** QR to the digital copy of this document (certificate / estimate link). */
function OnlineQr({ url, label }: { url?: string; label: string }) {
  if (!url) return null;
  return (
    <div className="doc-row mt-6 flex items-center gap-4 rounded-lg border border-dashed border-paper-line p-3">
      <QrCode text={url} size={88} className="shrink-0 rounded-md bg-paper" />
      <p className="text-sm font-semibold">{label}</p>
    </div>
  );
}

function ThankYou({ lang }: { lang: ReportLang }) {
  return <p className="doc-row mt-8 border-t border-paper-line pt-3 text-center font-semibold">{d(lang, "thanksBusiness")}</p>;
}

/* ------------------------------------------------------------------ */
/* Invoice                                                             */
/* ------------------------------------------------------------------ */

export function InvoiceDoc({
  job,
  settings,
  lang,
  issueDate,
  netDays,
  onlineUrl,
}: {
  job: Job;
  settings: Settings;
  lang: ReportLang;
  issueDate: string;
  netDays: number;
  /** Digital link to print as a QR, when it is ready. */
  onlineUrl?: string;
}) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const paid = job.payStatus === "paid";
  // An invoice made from a job still marked "estimate" bills the full amount.
  const balance = jobBalance(job.payStatus === "estimate" ? { ...job, payStatus: "due" } : job);
  const { sum, received, owed } = balance;
  const prefs = docPrefs(settings);
  const number = invoiceNumber(job, settings);
  const due = addDaysISO(issueDate, netDays);
  const late = !paid && owed > 0 ? daysPastDue(due) : 0;
  const meta: [string, string][] = [
    [L("number"), number],
    [L("issued"), fmt(issueDate, lang)],
    paid ? [L("paidDate"), fmt(paidDateOf(job), lang)] : [L("dueDate"), netDays === 0 ? L("dueOnReceipt") : fmt(due, lang)],
    [L("terms"), netDays === 0 ? L("dueOnReceipt") : L("netDays", { n: netDays })],
  ];
  if (late > 0) meta.push([L("overdueStamp"), L("daysOverdue", { n: late })]);
  const rows = chargeRows(job, lang);
  if (received > 0) rows.push({ label: L("paymentsReceived"), value: `-${money(received)}` });
  rows.push({ label: L("balanceDue"), value: money(owed), strong: true, tone: owed > 0 ? "danger" : "ok" });

  return (
    <Page
      lang={lang}
      watermark={paid ? L("paidStamp") : late > 0 ? L("overdueStamp") : undefined}
      watermarkTone={paid ? "ok" : "danger"}
    >
      <Letterhead settings={settings} lang={lang} title={L("invoice")} meta={meta} />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <Party label={L("billTo")} lines={[job.clientName || t(lang, "valued"), job.clientAddress, job.clientPhone]} />
        <Party
          label={L("serviceAt")}
          lines={[
            job.clientAddress || COMPANY.region,
            `${L("serviceDate")}: ${fmt(job.serviceDate, lang)}`,
            systemLine(job, lang),
          ]}
        />
      </div>
      <Items lang={lang} lines={pricedLines(job, lang)} />
      <Totals rows={rows} />
      {paid ? (
        <p className="doc-row mt-4 text-end font-semibold text-paper-ok-ink">
          {L("paidOn", { date: fmt(paidDateOf(job), lang) })} · {t(lang, job.payMethod)}
        </p>
      ) : sum.total > 0 ? (
        <PayBlock settings={settings} lang={lang} amount={owed} reference={number} />
      ) : null}
      {prefs.invoiceNote.trim() ? (
        <Block title={L("docNotes")}>
          <p className="whitespace-pre-line">{prefs.invoiceNote.trim()}</p>
        </Block>
      ) : null}
      {prefs.invoiceTerms.trim() ? (
        <Block title={L("terms")}>
          <p className="text-xs whitespace-pre-line text-paper-muted">{prefs.invoiceTerms.trim()}</p>
        </Block>
      ) : null}
      <OnlineQr url={onlineUrl} label={L("scanInvoice")} />
      <ThankYou lang={lang} />
      <DocFooter settings={settings} reference={number} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Estimate                                                            */
/* ------------------------------------------------------------------ */

export const ESTIMATE_VALID_DAYS = 30;

/** Days an estimate holds, from Documents settings. */
export function estimateDays(settings: Settings) {
  return docPrefs(settings).estimateDays;
}

export function EstimateDoc({
  job,
  settings,
  lang,
  issueDate,
  onlineUrl,
}: {
  job: Job;
  settings: Settings;
  lang: ReportLang;
  issueDate: string;
  onlineUrl?: string;
}) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const sum = totals(job);
  const hazards = job.hazards.flatMap((id) => byId(HAZARDS, id)?.name[lang] ?? []);
  const rows = chargeRows(job, lang, false);
  if (sum.deposit > 0) rows.push({ label: L("depositToBook"), value: money(sum.deposit) });
  const validDays = estimateDays(settings);
  const validUntil = addDaysISO(issueDate, validDays);
  const expired = validUntil < todayISO();

  return (
    <Page lang={lang} watermark={expired ? L("expiredStamp") : undefined} watermarkTone="muted">
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("estimate")}
        meta={[
          [L("number"), job.id],
          [L("date"), fmt(issueDate, lang)],
          [L("validUntil"), fmt(validUntil, lang)],
        ]}
      />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <Party label={L("preparedFor")} lines={[job.clientName || t(lang, "valued"), job.clientPhone]} />
        <Party label={L("serviceAt")} lines={[job.clientAddress || COMPANY.region, systemLine(job, lang)]} />
      </div>
      <Block title={L("conditionsFound")}>
        <ul className="list-disc space-y-0.5 ps-5">
          {(hazards.length ? hazards : [L("routine")]).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Block>
      <h2 className="mt-6 text-xs font-bold tracking-widest text-paper-muted uppercase">{L("proposedWork")}</h2>
      <Items lang={lang} lines={pricedLines(job, lang)} compact />
      <Totals rows={rows} />
      <Block title={L("terms")}>
        <p>{L("estimateValid", { n: validDays })}</p>
      </Block>
      {!expired ? <OnlineQr url={onlineUrl} label={L("scanEstimate")} /> : null}
      <Block title={L("acceptance")}>
        <p>{L("acceptText")}</p>
        <div className="mt-4 flex flex-wrap gap-6">
          <SignatureLine label={L("signature")} image={job.signature} />
          <SignatureLine label={L("printedName")} />
          <div className="w-32">
            <SignatureLine label={L("date")} />
          </div>
        </div>
      </Block>
      <DocFooter settings={settings} reference={job.id} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Receipt                                                             */
/* ------------------------------------------------------------------ */

export function ReceiptDoc({ job, settings, lang }: { job: Job; settings: Settings; lang: ReportLang }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const sum = totals(job);
  const rows = chargeRows(job, lang);
  rows.push({ label: L("amountPaid"), value: money(sum.total), strong: true, tone: "ok" });

  return (
    <Page lang={lang} watermark={L("paidStamp")}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("receipt")}
        meta={[
          [L("number"), job.id],
          [L("paidDate"), fmt(paidDateOf(job), lang)],
          [L("method"), t(lang, job.payMethod)],
        ]}
      />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <Party label={L("receivedFrom")} lines={[job.clientName || t(lang, "valued"), job.clientAddress]} />
        <Party
          label={L("forService")}
          lines={[L("serviceVisit"), `${L("serviceDate")}: ${fmt(job.serviceDate, lang)}`, systemLine(job, lang)]}
        />
      </div>
      <Items lang={lang} lines={pricedLines(job, lang)} compact />
      <Totals rows={rows} />
      <p className="doc-row mt-8 text-center text-paper-muted">{L("receiptNote")}</p>
      <ThankYou lang={lang} />
      <DocFooter settings={settings} reference={job.id} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Client statement                                                    */
/* ------------------------------------------------------------------ */

export type StatementRow = { job: Job; charge: number; payment: number; balance: number };

/** Visits in [from, to] with a running balance, plus what was owed before `from`. */
export function statementOf(jobs: Job[], from: string, to: string) {
  const services = jobs
    .filter((job) => job.payStatus !== "estimate")
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate) || a.id.localeCompare(b.id));
  let forward = 0;
  for (const job of services) if (job.serviceDate < from) forward += jobBalance(job).owed;
  forward = Math.round(forward * 100) / 100;
  let running = forward;
  const rows: StatementRow[] = [];
  for (const job of services) {
    if (job.serviceDate < from || job.serviceDate > to) continue;
    const { sum, received } = jobBalance(job);
    running = Math.round((running + sum.total - received) * 100) / 100;
    rows.push({ job, charge: sum.total, payment: received, balance: running });
  }
  return { forward, rows, due: running };
}

/** Open balances by age of the visit, for landlords and slow payers. */
export function agingOf(jobs: Job[], today = todayISO()) {
  const buckets = [0, 0, 0, 0];
  for (const job of jobs) {
    if (job.payStatus === "estimate") continue;
    const owed = jobBalance(job).owed;
    if (owed <= 0 || job.serviceDate > today) continue;
    const age = daysPastDue(job.serviceDate, today);
    buckets[age > 90 ? 3 : age > 60 ? 2 : age > 30 ? 1 : 0] += owed;
  }
  return buckets.map((n) => Math.round(n * 100) / 100);
}

/** Visits, charges and balance per service address in the period. */
export function byAddressOf(rows: StatementRow[]) {
  const map = new Map<string, { address: string; visits: number; charges: number; owed: number }>();
  for (const row of rows) {
    const address = row.job.clientAddress.trim() || "—";
    const entry = map.get(address.toLowerCase()) ?? { address, visits: 0, charges: 0, owed: 0 };
    entry.visits += 1;
    entry.charges = Math.round((entry.charges + row.charge) * 100) / 100;
    entry.owed = Math.round((entry.owed + row.charge - row.payment) * 100) / 100;
    map.set(address.toLowerCase(), entry);
  }
  return [...map.values()].sort((a, b) => b.owed - a.owed || a.address.localeCompare(b.address));
}

export function StatementDoc({
  name,
  phones,
  addresses,
  jobs,
  from,
  to,
  settings,
  lang,
}: {
  name: string;
  phones: string[];
  addresses: string[];
  jobs: Job[];
  from: string;
  to: string;
  settings: Settings;
  lang: ReportLang;
}) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const { forward, rows, due } = statementOf(jobs, from, to);
  const aging = agingOf(jobs);
  const places = byAddressOf(rows);
  // Landlords: when visits span several addresses, each row names its unit.
  const manyPlaces = addresses.length > 1;
  const cell = "py-1.5 px-1 align-top";

  return (
    <Page lang={lang}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("statement")}
        meta={[
          [L("statementDate"), fmt(todayISO(), lang)],
          [L("period"), `${fmt(from, lang)} – ${fmt(to, lang)}`],
        ]}
      />
      <div className="mt-6 flex flex-wrap items-start justify-between gap-6">
        <Party label={L("account")} lines={[name || t(lang, "valued"), ...addresses.slice(0, 4), phones[0]]} />
        <div className="rounded-lg border-2 border-paper-ink px-4 py-3 text-end">
          <p className="text-xs font-bold tracking-widest text-paper-muted uppercase">{L("totalDue")}</p>
          <p className="font-mono text-2xl font-black" dir="ltr">
            {money(due)}
          </p>
        </div>
      </div>

      <table className="mt-6 w-full border-collapse text-xs sm:text-sm">
        <thead>
          <tr className="border-b-2 border-paper-ink text-xs tracking-wide uppercase">
            <th className={`${cell} text-start`}>{L("date")}</th>
            <th className={`${cell} text-start`}>{L("reference")}</th>
            <th className={`${cell} text-start`}>{L("description")}</th>
            <th className={`${cell} text-end`}>{L("charges")}</th>
            <th className={`${cell} text-end`}>{L("payments")}</th>
            <th className={`${cell} text-end`}>{L("balance")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="doc-row border-b border-paper-line text-paper-muted">
            <td className={cell} colSpan={5}>
              {L("balanceForward")}
            </td>
            <td className={`${cell} text-end font-mono`} dir="ltr">
              {money(forward)}
            </td>
          </tr>
          {rows.length === 0 ? (
            <tr>
              <td className={`${cell} text-paper-muted`} colSpan={6}>
                {L("noActivity")}
              </td>
            </tr>
          ) : null}
          {rows.map((row) => (
            <tr key={row.job.id} className="doc-row border-b border-paper-line">
              <td className={`${cell} whitespace-nowrap`}>{fmt(row.job.serviceDate, lang)}</td>
              <td className={`${cell} font-mono whitespace-nowrap`}>{row.job.id}</td>
              <td className={cell}>
                {L("serviceVisit")}
                {manyPlaces && row.job.clientAddress.trim() ? (
                  <bdi className="block text-paper-muted">{row.job.clientAddress.trim()}</bdi>
                ) : null}
              </td>
              <td className={`${cell} text-end font-mono`} dir="ltr">
                {money(row.charge)}
              </td>
              <td className={`${cell} text-end font-mono`} dir="ltr">
                {row.payment > 0 ? `-${money(row.payment)}` : "—"}
              </td>
              <td className={`${cell} text-end font-mono font-semibold`} dir="ltr">
                {money(row.balance)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Totals rows={[{ label: L("totalDue"), value: money(due), strong: true, tone: due > 0 ? "danger" : "ok" }]} />
      {manyPlaces && places.length > 1 ? (
        <Block title={L("byAddress")}>
          <table className="w-full border-collapse text-xs tabular-nums sm:text-sm">
            <thead>
              <tr className="border-b-2 border-paper-ink text-xs tracking-wide uppercase">
                <th className={`${cell} text-start`}>{L("serviceAt")}</th>
                <th className={`${cell} text-end`}>{L("visitsCol")}</th>
                <th className={`${cell} text-end`}>{L("charges")}</th>
                <th className={`${cell} text-end`}>{L("balance")}</th>
              </tr>
            </thead>
            <tbody>
              {places.map((place) => (
                <tr key={place.address} className="doc-row border-b border-paper-line">
                  <td className={cell}>
                    <bdi>{place.address}</bdi>
                  </td>
                  <td className={`${cell} text-end font-mono`}>{place.visits}</td>
                  <td className={`${cell} text-end font-mono`} dir="ltr">
                    {money(place.charges)}
                  </td>
                  <td className={`${cell} text-end font-mono font-semibold ${place.owed > 0 ? "text-paper-danger-ink" : ""}`} dir="ltr">
                    {money(place.owed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      ) : null}
      {aging.some((n, i) => n > 0 && i > 0) ? (
        <Block title={L("agingTitle")}>
          <dl className="grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
            {(["aging0", "aging30", "aging60", "aging90"] as const).map((key, index) => (
              <div
                key={key}
                className={`rounded-lg border px-3 py-2 ${index >= 2 && aging[index] > 0 ? "border-paper-danger-ink/40 text-paper-danger-ink" : "border-paper-line"}`}
              >
                <dt className="text-xs text-paper-muted">{L(key)}</dt>
                <dd className="font-mono font-bold" dir="ltr">
                  {money(aging[index])}
                </dd>
              </div>
            ))}
          </dl>
        </Block>
      ) : null}
      {due > 0 ? <p className="doc-row mt-4 text-paper-muted">{L("statementNote")}</p> : null}
      {due > 0 ? <PayBlock settings={settings} lang={lang} amount={due} reference={name || phones[0] || ""} /> : null}
      <ThankYou lang={lang} />
      <DocFooter settings={settings} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Plan agreement                                                      */
/* ------------------------------------------------------------------ */

const TIER_KEY: Record<PlanTier, DocKey> = { basic: "tierBasic", plus: "tierPlus", landlord: "tierLandlord" };

export function PlanDoc({ plan, settings, lang }: { plan: ServicePlan; settings: Settings; lang: ReportLang }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const biz = businessName(settings);
  const renew = plan.renewDate || addMonthsISO(plan.startDate, 12);
  const details: [string, string][] = [
    [L("plan"), L(TIER_KEY[plan.tier] ?? "tierBasic")],
    [L("visitsPerYear"), String(plan.visitsPerYear)],
    [L("unitsCovered"), String(plan.units)],
    [L("annualPrice"), `${money(plan.price)} ${L("perYear")}`],
    [L("startDate"), fmt(plan.startDate, lang)],
    [L("renewDate"), fmt(renew, lang)],
    [L("renewal"), L(plan.autoRenew ? "autoRenew" : "manualRenew")],
  ];
  const terms = [
    L("planTerm1", { visits: plan.visitsPerYear }),
    L("planTerm2"),
    L("planTerm3"),
    L("planTerm4"),
    L(plan.autoRenew ? "planTermAuto" : "planTermManual"),
  ];

  return (
    <Page lang={lang}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("planAgreement")}
        meta={[
          [L("number"), plan.id],
          [L("date"), fmt(plan.startDate, lang)],
        ]}
      />
      <p className="mt-6">{L("agreementIntro", { biz })}</p>
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <Party label={L("provider")} lines={[biz, settings.techName, settings.phone, settings.email]} />
        <Party label={L("client")} lines={[plan.clientName || t(lang, "valued"), plan.clientAddress, plan.clientPhone]} />
      </div>
      <dl className="doc-row mt-6 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-paper-line p-4 sm:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-paper-muted">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {plan.note.trim() ? <p className="doc-row mt-4 rounded-lg bg-paper-soft px-4 py-3">{plan.note.trim()}</p> : null}
      {plan.price > 0 && paymentMethodsFor(settings, plan.price).length > 0 ? (
        <PayOptionsBlock
          amount={plan.price}
          jobId={plan.id}
          lang={lang}
          settings={settings}
          variant="paper"
          title={L("planPay")}
          className="doc-row mt-6"
        />
      ) : null}
      <Block title={L("terms")}>
        <ol className="list-decimal space-y-1 ps-5">
          {terms.map((term) => (
            <li key={term} className="doc-row">
              {term}
            </li>
          ))}
        </ol>
      </Block>
      <div className="doc-row mt-10 grid gap-8 sm:grid-cols-2">
        <div className="flex gap-4">
          <SignatureLine label={L("clientSignature")} />
          <div className="w-28">
            <SignatureLine label={L("date")} />
          </div>
        </div>
        <div className="flex gap-4">
          <SignatureLine label={L("forBusiness", { biz })} />
          <div className="w-28">
            <SignatureLine label={L("date")} />
          </div>
        </div>
      </div>
      <DocFooter settings={settings} reference={plan.id} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Code inspection report                                              */
/* ------------------------------------------------------------------ */

const MATERIAL_KEY: Record<Inspection["run"]["material"], DocKey> = {
  rigid: "matRigid",
  "semi-rigid": "matSemiRigid",
  foil: "matFoil",
  vinyl: "matVinyl",
  unknown: "matUnknown",
};

const ANSWER_KEY: Record<InspectionAnswer, DocKey> = { pass: "ansPass", fail: "ansFail", na: "ansNa" };

/** "39.5 / 35 ft (code default) · Over the limit" — shared by the report and the certificate. */
export function lengthLine(score: InspectionScore, lang: ReportLang) {
  const len = score.length;
  if (len.pass === null) return d(lang, "notMeasured");
  const source = d(lang, len.source === "manufacturer" ? "manufacturerLimit" : "codeDefault");
  return `${len.developed} / ${len.allowed} ft (${source}) · ${d(lang, len.pass ? "lengthOk" : "lengthOver")}`;
}

function verdictInk(score: InspectionScore) {
  return score.verdict === "unsafe" ? "text-paper-danger-ink" : score.verdict === "pass" ? "text-paper-ok-ink" : "";
}

export function InspectionDoc({ job, settings, lang }: { job: Job; settings: Settings; lang: ReportLang }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const insp = readInspection(job.inspection);
  if (!insp) return null;
  const score = scoreInspection(insp);
  const answers = effectiveAnswers(insp);
  const inspectedOn = isoFromDate(new Date(insp.at));
  const runRows: [string, string][] = [
    [L("straightRun"), `${insp.run.straightFt} ft`],
    [L("bends90"), String(insp.run.elbows90)],
    [L("bends45"), String(insp.run.elbows45)],
    [L("diameter"), `${insp.run.diameterIn} in`],
    [L("material"), L(MATERIAL_KEY[insp.run.material] ?? "matUnknown")],
    [L("developedLength"), `${score.length.developed} ft`],
  ];

  return (
    <Page lang={lang}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("inspectionReport")}
        meta={[
          [L("number"), job.id],
          [L("inspectedOn"), fmt(Number.isNaN(Date.parse(insp.at)) ? job.serviceDate : inspectedOn, lang)],
          [L("grade"), score.grade],
        ]}
      />
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <Party label={L("preparedFor")} lines={[job.clientName || t(lang, "valued"), job.clientPhone]} />
        <Party label={L("serviceAt")} lines={[job.clientAddress || COMPANY.region, systemLine(job, lang)]} />
      </div>
      <p className="doc-row mt-6">{L("inspectionIntro")}</p>

      <div className="doc-row mt-6 flex flex-wrap items-center gap-5 rounded-lg border-2 border-paper-ink px-4 py-3">
        <div className={`font-mono text-5xl leading-none font-black ${verdictInk(score)}`}>{score.answered ? score.grade : "–"}</div>
        <div className="min-w-0 flex-1">
          <p className={`text-base font-extrabold ${verdictInk(score)}`}>{VERDICT_LABEL[score.verdict][lang]}</p>
          <p className="text-paper-muted">
            {L("score")} {score.score}/100 · {L("checked")} {score.passed + score.failed} · {L("passedCount")} {score.passed} ·{" "}
            {L("failedCount")} {score.failed} · {L("hazardsCount")} {score.hazards}
          </p>
          <p className="mt-1">
            <span className="font-semibold">{L("lengthCheck")}: </span>
            <bdi className={score.length.pass === false ? "font-semibold text-paper-danger-ink" : ""}>{lengthLine(score, lang)}</bdi>
          </p>
        </div>
      </div>

      <Block title={L("theRun")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-paper-line p-3 sm:grid-cols-3">
          {runRows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-paper-muted">{label}</dt>
              <dd className="font-semibold">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block title={L("itemsToFix")}>
        {score.failures.length === 0 ? (
          <p>{L("noFailures")}</p>
        ) : (
          <ol className="space-y-3">
            {score.failures.map(({ item, note }, index) => (
              <li key={item.id} className="doc-row rounded-lg border border-paper-line p-3">
                <p className="font-bold">
                  {index + 1}.{" "}
                  <span className={item.severity === "hazard" ? "text-paper-danger-ink" : ""}>[{SEVERITY_LABEL[item.severity][lang]}]</span>{" "}
                  {item.text[lang]}
                </p>
                {note ? (
                  <p className="mt-1">
                    <span className="font-semibold">{L("noteLabel")}: </span>
                    <bdi>{note}</bdi>
                  </p>
                ) : null}
                <p className="mt-1 text-paper-muted">
                  <span className="font-semibold">{L("whyMatters")}: </span>
                  {item.why[lang]}
                </p>
                <p className="mt-1">
                  <span className="font-semibold">{L("recommendedFix")}: </span>
                  {item.fix[lang]}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Block>

      <Block title={L("fullChecklist")}>
        <table className="w-full border-collapse text-xs sm:text-sm">
          <tbody>
            {INSPECTION_GROUPS.map((group) => {
              const items = group.id === "length" ? [LENGTH_ITEM, ...itemsIn(group.id)] : itemsIn(group.id);
              return [
                <tr key={group.id} className="doc-row border-b-2 border-paper-ink">
                  <th colSpan={2} className="pt-3 pb-1 text-start text-xs font-bold tracking-wide uppercase">
                    {group.name[lang]}
                  </th>
                </tr>,
                ...items.map((item) => {
                  const answer = answers[item.id];
                  return (
                    <tr key={item.id} className="doc-row border-b border-paper-line align-top">
                      <td className="py-1.5 pe-3">{item.text[lang]}</td>
                      <td
                        className={`w-24 py-1.5 text-end font-semibold whitespace-nowrap ${
                          answer === "fail" ? "text-paper-danger-ink" : answer === "pass" ? "text-paper-ok-ink" : "text-paper-muted"
                        }`}
                      >
                        {answer ? L(ANSWER_KEY[answer]) : L("ansOpen")}
                      </td>
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
        </table>
      </Block>

      <p className="doc-row mt-6 rounded-lg bg-paper-soft px-4 py-3 text-xs">{CODE_DISCLAIMER[lang]}</p>
      <div className="doc-row mt-8 flex flex-wrap gap-6">
        <SignatureLine label={`${L("inspectedBy")}${settings.techName.trim() ? `: ${settings.techName.trim()}` : ""}`} />
        <div className="w-32">
          <SignatureLine label={L("date")} />
        </div>
      </div>
      <DocFooter settings={settings} reference={job.id} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Warranty card                                                       */
/* ------------------------------------------------------------------ */

export function WarrantyDoc({ job, settings, lang, months }: { job: Job; settings: Settings; lang: ReportLang; months: number }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const biz = businessName(settings);
  const through = addMonthsISO(job.serviceDate, months);
  const work = [
    ...job.actions.flatMap((id) => byId(ACTIONS, id)?.name[lang] ?? []),
    ...pricedLines(job, lang).map((line) => line.name),
  ];
  const unique = [...new Set(work)];
  const number = `W-${job.id}`;

  return (
    <Page lang={lang}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("warrantyTitle")}
        meta={[
          [L("warrantyNo"), number],
          [L("serviceDate"), fmt(job.serviceDate, lang)],
          [L("warrantyThrough"), fmt(through, lang)],
        ]}
      />
      <div className="doc-row mt-6 flex flex-wrap items-center gap-4 rounded-xl border-2 border-navy p-4">
        <div className="grid size-16 shrink-0 place-items-center rounded-full bg-navy text-center text-paper">
          <span className="text-2xl leading-none font-black">{months}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold">{L("warrantyLength", { n: months })}</p>
          <p className="text-paper-muted">
            {L("warrantyThrough")}: <span className="font-semibold text-paper-ink">{fmt(through, lang)}</span>
          </p>
        </div>
      </div>
      <p className="doc-row mt-4">{L("warrantyIntro", { biz })}</p>
      <div className="mt-6 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <Party label={L("client")} lines={[job.clientName || t(lang, "valued"), job.clientAddress, job.clientPhone]} />
        <Party label={L("system")} lines={[systemLine(job, lang)]} />
      </div>
      <Block title={L("warrantyWork")}>
        <ul className="list-disc space-y-0.5 ps-5">
          {(unique.length ? unique : [L("warrantyCleaning")]).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Block>
      <Block title={L("warrantyCovers")}>
        <p>{L("warrantyCoversBody")}</p>
      </Block>
      <Block title={L("warrantyExcludes")}>
        <p>{L("warrantyExcludesBody")}</p>
      </Block>
      <Block title={L("warrantyClaim")}>
        <p>{L("warrantyClaimBody", { phone: settings.phone.trim() || "—" })}</p>
      </Block>
      <div className="doc-row mt-8 flex flex-wrap gap-6">
        <SignatureLine label={L("forBusiness", { biz })} />
        <div className="w-32">
          <SignatureLine label={L("date")} />
        </div>
      </div>
      <DocFooter settings={settings} reference={number} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Thank-you card                                                      */
/* ------------------------------------------------------------------ */

/** A half-letter card to leave on the dryer: thanks, the next due date, a review QR. */
export function ThanksDoc({ job, settings, lang }: { job: Job; settings: Settings; lang: ReportLang }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const biz = businessName(settings);
  const first = job.clientName.trim().split(/\s+/)[0] ?? "";
  const next = addMonthsISO(job.serviceDate, settings.reminderMonths > 0 ? settings.reminderMonths : 12);
  const nextLabel = new Date(`${next}T12:00:00`).toLocaleDateString(DOC_LOCALES[lang], { month: "long", year: "numeric" });
  const review = settings.reviewLink.trim();
  const tech = settings.techName.trim();

  return (
    <Page lang={lang}>
      <div className="doc-row overflow-hidden rounded-2xl border-2 border-navy">
        <div className="border-b-4 border-accent bg-navy px-6 py-6 text-center text-paper">
          <p className="text-4xl font-black tracking-tight sm:text-5xl">{L("thanksTitle")}</p>
        </div>
        <div className="space-y-4 px-6 py-6 text-center text-base">
          <img src={settings.logo || BRAND.logo} alt={biz} className="mx-auto h-16 w-auto object-contain" />
          <p className="text-lg leading-snug text-balance">{first ? L("thanksBody", { name: first }) : L("thanksBodyAnon")}</p>
          <p className="rounded-xl bg-paper-soft px-4 py-3 font-semibold">{L("thanksNext", { date: nextLabel })}</p>
          <p className="text-paper-muted">{L("thanksTips")}</p>
          <div className="flex flex-wrap items-center justify-center gap-6 pt-2">
            {review ? (
              <div className="flex flex-col items-center gap-1">
                <QrCode text={review} size={104} className="rounded-md border border-paper-line bg-paper" />
                <p className="text-xs font-semibold text-paper-muted">{L("thanksReview")}</p>
              </div>
            ) : null}
            <p className="max-w-xs text-sm">{L("thanksRefer")}</p>
          </div>
          <div className="pt-2">
            <p className="font-semibold italic">
              — <bdi>{[tech, biz].filter(Boolean).join(", ")}</bdi>
            </p>
            {settings.phone.trim() ? (
              <p className="font-mono text-sm" dir="ltr">
                {settings.phone.trim()}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </Page>
  );
}
