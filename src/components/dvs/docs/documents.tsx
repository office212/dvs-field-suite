import { PayOptionsBlock } from "@/components/dvs/payments/PayOptionsBlock";
import { addMonthsISO, formatISODate, isoFromDate, money, pricedLines, todayISO, totals } from "@/lib/dvs/calc";
import { byId, COMPANY, DRYERS, HAZARDS, TERMINATIONS } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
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
import { Block, Items, Letterhead, Page, Party, SignatureLine, Totals, type TotalRow } from "./paper";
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
}: {
  job: Job;
  settings: Settings;
  lang: ReportLang;
  issueDate: string;
  netDays: number;
}) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const paid = job.payStatus === "paid";
  const { sum, received, owed } = jobBalance(job);
  const meta: [string, string][] = [
    [L("number"), job.id],
    [L("issued"), fmt(issueDate, lang)],
    paid ? [L("paidDate"), fmt(paidDateOf(job), lang)] : [L("dueDate"), fmt(addDaysISO(issueDate, netDays), lang)],
    [L("terms"), L("netDays", { n: netDays })],
  ];
  const rows = chargeRows(job, lang);
  if (received > 0) rows.push({ label: L("paymentsReceived"), value: `-${money(received)}` });
  rows.push({ label: L("balanceDue"), value: money(owed), strong: true, tone: owed > 0 ? "danger" : "ok" });

  return (
    <Page lang={lang} watermark={paid ? L("paidStamp") : undefined}>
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
        <>
          <PayOptionsBlock amount={owed} jobId={job.id} lang={lang} settings={settings} variant="paper" className="mt-6" />
          <HowToPay settings={settings} lang={lang} reference={job.id} />
        </>
      ) : null}
      <ThankYou lang={lang} />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Estimate                                                            */
/* ------------------------------------------------------------------ */

export const ESTIMATE_VALID_DAYS = 30;

export function EstimateDoc({
  job,
  settings,
  lang,
  issueDate,
}: {
  job: Job;
  settings: Settings;
  lang: ReportLang;
  issueDate: string;
}) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const sum = totals(job);
  const hazards = job.hazards.flatMap((id) => byId(HAZARDS, id)?.name[lang] ?? []);
  const rows = chargeRows(job, lang, false);
  if (sum.deposit > 0) rows.push({ label: L("depositToBook"), value: money(sum.deposit) });

  return (
    <Page lang={lang}>
      <Letterhead
        settings={settings}
        lang={lang}
        title={L("estimate")}
        meta={[
          [L("number"), job.id],
          [L("date"), fmt(issueDate, lang)],
          [L("validUntil"), fmt(addDaysISO(issueDate, ESTIMATE_VALID_DAYS), lang)],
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
        <p>{L("estimateValid", { n: ESTIMATE_VALID_DAYS })}</p>
      </Block>
      <Block title={L("acceptance")}>
        <p>{L("acceptText")}</p>
        <div className="mt-4 flex flex-wrap gap-6">
          <SignatureLine label={L("signature")} />
          <SignatureLine label={L("printedName")} />
          <div className="w-32">
            <SignatureLine label={L("date")} />
          </div>
        </div>
      </Block>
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
      <p className="doc-row mt-4 text-paper-muted">{L("statementNote")}</p>
      {due > 0 ? <HowToPay settings={settings} lang={lang} reference={name || phones[0] || ""} /> : null}
      <ThankYou lang={lang} />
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
    </Page>
  );
}
