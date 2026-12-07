import { useBackLayer } from "@/lib/dvs/backstack";
import { Check, FileSignature, Printer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatISODate, money } from "@/lib/dvs/calc";
import { chosenOption, createdOn, daysLeft, expiresOn, isExpired, lineTotal, optionTotals, recommendedOption } from "@/lib/dvs/proposals";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Proposal, ProposalOption, ReportLang, Settings } from "@/lib/dvs/types";
import { PayOptionsBlock } from "../payments/PayOptionsBlock";
import { Block, DocFooter, Letterhead, Page, Party, SignatureLine, Totals } from "../docs/paper";
import { pdfTitle, printAs } from "../docs/prefs";
import { LANG_OPTIONS } from "../docs/strings";
import { Btn, Segment, Toggle } from "../ui";
import { useProposalsUi } from "./state";

/* Proposal copy in the three document languages. */
const P = {
  en: {
    title: "Proposal",
    number: "No.",
    date: "Date",
    valid: "Valid until",
    for: "Prepared for",
    from: "From",
    option: "Option",
    recommended: "Recommended",
    chosen: "Accepted",
    description: "Description",
    qty: "Qty",
    price: "Price",
    amount: "Amount",
    subtotal: "Subtotal",
    tax: "Tax",
    total: "Total",
    deposit: "Deposit to book",
    balance: "Balance on completion",
    notes: "Notes",
    terms: "Terms",
    termsBody:
      "Prices hold until the date above. Work is scheduled once the deposit is in. Anything hidden in walls or ceilings that changes the job is quoted before we do it. Materials stay the property of {biz} until paid in full.",
    choose: "Option chosen",
    clientSign: "Client signature and date",
    techSign: "For {biz}",
    compare: "Compare the options",
    lines: "Items",
    expires: "Prices hold for {n} more days",
    expiresToday: "Prices hold through today",
    expired: "EXPIRED",
    acceptedOn: "Accepted on {date}",
    signedBy: "Signed by {name}",
    financing: "Pay over time",
    financingBody:
      "About {monthly} a month over 12 months ({total} total, before any financing charges). Ask us about payment plans; approval and terms come from the lender.",
    payDeposit: "Pay the deposit to book",
  },
  es: {
    title: "Propuesta",
    number: "N.º",
    date: "Fecha",
    valid: "Válida hasta",
    for: "Preparada para",
    from: "De",
    option: "Opción",
    recommended: "Recomendada",
    chosen: "Aceptada",
    description: "Descripción",
    qty: "Cant.",
    price: "Precio",
    amount: "Importe",
    subtotal: "Subtotal",
    tax: "Impuesto",
    total: "Total",
    deposit: "Depósito para reservar",
    balance: "Saldo al terminar el trabajo",
    notes: "Notas",
    terms: "Condiciones",
    termsBody:
      "Los precios son válidos hasta la fecha indicada. El trabajo se agenda al recibir el depósito. Si algo oculto en paredes o techos cambia el trabajo, se lo cotizamos antes de hacerlo. Los materiales siguen siendo propiedad de {biz} hasta el pago total.",
    choose: "Opción elegida",
    clientSign: "Firma del cliente y fecha",
    techSign: "Por {biz}",
    compare: "Compare las opciones",
    lines: "Partidas",
    expires: "Los precios se mantienen {n} días más",
    expiresToday: "Los precios se mantienen hasta hoy",
    expired: "VENCIDA",
    acceptedOn: "Aceptada el {date}",
    signedBy: "Firmada por {name}",
    financing: "Pague a plazos",
    financingBody:
      "Aproximadamente {monthly} al mes durante 12 meses ({total} en total, sin contar cargos de financiamiento). Pregúntenos por los planes de pago; la aprobación y las condiciones las da la financiera.",
    payDeposit: "Pague el depósito para reservar",
  },
  he: {
    title: "הצעת עבודה",
    number: "מס׳",
    date: "תאריך",
    valid: "בתוקף עד",
    for: "עבור",
    from: "מאת",
    option: "אפשרות",
    recommended: "מומלץ",
    chosen: "נבחרה",
    description: "תיאור",
    qty: "כמות",
    price: "מחיר",
    amount: "סכום",
    subtotal: "סכום ביניים",
    tax: "מס",
    total: "סה״כ",
    deposit: "מקדמה לשריון מועד",
    balance: "יתרה בסיום העבודה",
    notes: "הערות",
    terms: "תנאים",
    termsBody:
      "המחירים בתוקף עד התאריך הנקוב. העבודה נקבעת לאחר קבלת המקדמה. אם מתגלה בקירות או בתקרה משהו שמשנה את העבודה, נציע מחיר לפני שנבצע. החומרים נשארים בבעלות {biz} עד לתשלום מלא.",
    choose: "האפשרות שנבחרה",
    clientSign: "חתימת הלקוח ותאריך",
    techSign: "בשם {biz}",
    compare: "השוואת האפשרויות",
    lines: "פריטים",
    expires: "המחירים בתוקף עוד {n} ימים",
    expiresToday: "המחירים בתוקף עד היום",
    expired: "פג תוקף",
    acceptedOn: "התקבלה ב-{date}",
    signedBy: "נחתם על ידי {name}",
    financing: "תשלום בתשלומים",
    financingBody:
      "כ-{monthly} לחודש במשך 12 חודשים ({total} בסך הכול, לפני עלויות מימון). שאלו אותנו על תוכניות תשלום; האישור והתנאים נקבעים על ידי הגוף המממן.",
    payDeposit: "תשלום מקדמה לשריון",
  },
} satisfies Record<ReportLang, Record<string, string>>;

type Copy = (typeof P)["en"];

const LOCALES: Record<ReportLang, string> = { en: "en-US", es: "es-US", he: "he-IL" };

/** Mounted by the Proposals screen; renders nothing until a proposal is sent to print. */
export function ProposalPrint() {
  const id = useProposalsUi((s) => s.printing);
  const proposal = useDvs((s) => (id ? s.proposals.find((item) => item.id === id) : undefined));
  if (!proposal) return null;
  return createPortal(<PrintOverlay key={proposal.id} proposal={proposal} />, document.body);
}

function PrintOverlay({ proposal }: { proposal: Proposal }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const reportLang = useDvs((s) => s.reportLang);
  const close = () => useProposalsUi.getState().print(null);
  const [lang, setLang] = useState<ReportLang>(reportLang);
  const chosen = chosenOption(proposal);
  const [scope, setScope] = useState<"all" | "chosen">(chosen ? "chosen" : "all");
  const upsert = useDvs((s) => s.upsert);

  useBackLayer(true, () => useProposalsUi.getState().print(null));
  useEffect(() => {
    document.body.dataset.printing = "doc";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") useProposalsUi.getState().print(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete document.body.dataset.printing;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label={L("Print proposal", "הדפסת הצעה")} className="doc-print-reset fixed inset-0 z-50 flex flex-col bg-bg text-fg">
      <header className="no-print flex items-center gap-3 border-b border-line bg-surface px-4 py-2">
        <FileSignature className="size-5 shrink-0 text-accent" />
        <h2 className="min-w-0 flex-1 truncate text-base font-extrabold">
          {L("Proposal", "הצעת עבודה")} <span dir="ltr" className="font-mono text-sm text-muted">{proposal.number}</span>
        </h2>
        <button type="button" onClick={close} aria-label={L("Close", "סגור")} className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg">
          <X className="size-5" />
        </button>
      </header>
      <div className="doc-print-reset flex-1 overflow-y-auto">
        <div className="doc-print-reset mx-auto grid max-w-6xl grid-cols-1 gap-4 p-3 sm:p-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
          <aside className="no-print min-w-0 space-y-4 rounded-xl border border-line bg-surface p-4 lg:sticky lg:top-4">
            <div>
              <p className="mb-1.5 text-sm font-medium text-muted">{L("Document language", "שפת המסמך")}</p>
              <Segment value={lang} options={LANG_OPTIONS} onChange={setLang} />
            </div>
            {chosen ? (
              <div>
                <p className="mb-1.5 text-sm font-medium text-muted">{L("Show", "להציג")}</p>
                <Segment
                  value={scope}
                  options={[
                    { id: "all", label: L("All options", "כל האפשרויות") },
                    { id: "chosen", label: L("Chosen only", "רק הנבחרת") },
                  ]}
                  onChange={setScope}
                />
              </div>
            ) : null}
            <Toggle
              on={Boolean(proposal.financing)}
              onChange={(on) => upsert("proposals", { ...proposal, financing: on })}
              label={L("Financing note", "הערת מימון")}
              hint={L("Shows a monthly estimate over 12 months.", "מציג הערכה חודשית על פני 12 חודשים.")}
            />
            <Btn
              tone="accent"
              size="lg"
              className="w-full"
              onClick={() => printAs(pdfTitle([P[lang].title, proposal.number, proposal.clientName]))}
            >
              <Printer className="size-4" />
              {L("Print / Save PDF", "הדפסה / שמירה כ-PDF")}
            </Btn>
          </aside>
          <div id="print-doc" className="doc-print-reset min-w-0">
            <ProposalPaper proposal={proposal} settings={settings} lang={lang} only={scope === "chosen" ? chosen : null} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProposalPaper({
  proposal,
  settings,
  lang,
  only,
}: {
  proposal: Proposal;
  settings: Settings;
  lang: ReportLang;
  only?: ProposalOption | null;
}) {
  const t: Copy = P[lang];
  const locale = LOCALES[lang];
  const biz = settings.businessName.trim() || "Dryer Vent Services";
  const options = only ? [only] : proposal.options;
  const rec = recommendedOption(proposal);
  const accepted = proposal.status === "accepted" ? proposal.chosenOptionId : null;
  const expired = isExpired(proposal);
  const left = daysLeft(proposal);
  const decidedOn = proposal.decidedAt ? formatISODate(proposal.decidedAt.slice(0, 10), locale) : "";
  const all = proposal.options.map((option) => ({ option, totals: optionTotals(option, proposal.taxPct, proposal.depositPct) }));
  const shownTotals = options.map((option) => optionTotals(option, proposal.taxPct, proposal.depositPct));
  const priciest = Math.max(0, ...shownTotals.map((x) => x.total));
  const recTotal = all.find((x) => x.option.id === rec?.id)?.totals.total;
  const payFor = accepted ? all.find((x) => x.option.id === accepted) : options.length === 1 ? all.find((x) => x.option.id === options[0].id) : null;

  return (
    <Page lang={lang} watermark={expired ? t.expired : undefined} watermarkTone="muted">
      <Letterhead
        settings={settings}
        lang={lang}
        title={t.title}
        meta={[
          [t.number, proposal.number],
          [t.date, formatISODate(createdOn(proposal), locale)],
          [t.valid, formatISODate(expiresOn(proposal), locale)],
        ]}
      />

      <div className="mt-6 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <Party label={t.for} lines={[proposal.clientName, proposal.clientAddress, proposal.clientPhone]} />
        <Party label={t.from} lines={[biz, settings.techName, settings.phone, settings.email]} />
      </div>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-extrabold">{proposal.title}</h2>
        {accepted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-paper-ok px-3 py-1 text-xs font-bold text-paper-ok-ink">
            <Check className="size-3.5" aria-hidden="true" />
            {decidedOn ? t.acceptedOn.replace("{date}", decidedOn) : t.chosen}
          </span>
        ) : !expired && proposal.status !== "declined" ? (
          <span className="rounded-full bg-paper-soft px-3 py-1 text-xs font-bold">
            {left > 0 ? t.expires.replace("{n}", String(left)) : t.expiresToday}
          </span>
        ) : null}
      </div>

      {options.length > 1 ? (
        <section className="doc-row mt-4 overflow-x-auto rounded-lg border border-paper-line">
          <table className="w-full border-collapse text-sm tabular-nums">
            <caption className="bg-paper-soft px-3 py-2 text-start text-xs font-bold tracking-widest text-paper-muted uppercase">
              {t.compare}
            </caption>
            <thead>
              <tr className="border-b-2 border-paper-ink text-xs">
                <th className="px-3 py-1.5 text-start" />
                {options.map((option, index) => (
                  <th key={option.id} className="px-3 py-1.5 text-end align-bottom font-bold">
                    {t.option} {index + 1}
                    {rec?.id === option.id && !accepted ? <span className="block text-[10px] text-accent uppercase">{t.recommended}</span> : null}
                    {accepted === option.id ? <span className="block text-[10px] text-paper-ok-ink uppercase">{t.chosen}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-paper-line">
                <th className="px-3 py-1.5 text-start font-semibold">{t.description}</th>
                {options.map((option) => (
                  <td key={option.id} className="px-3 py-1.5 text-end">
                    {option.name}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-paper-line">
                <th className="px-3 py-1.5 text-start font-semibold">{t.lines}</th>
                {options.map((option) => (
                  <td key={option.id} className="px-3 py-1.5 text-end font-mono">
                    {option.lines.length}
                  </td>
                ))}
              </tr>
              {proposal.depositPct > 0 ? (
                <tr className="border-b border-paper-line">
                  <th className="px-3 py-1.5 text-start font-semibold">{t.deposit}</th>
                  {shownTotals.map((x, index) => (
                    <td key={options[index].id} className="px-3 py-1.5 text-end font-mono" dir="ltr">
                      {money(x.deposit)}
                    </td>
                  ))}
                </tr>
              ) : null}
              <tr>
                <th className="px-3 py-1.5 text-start font-extrabold">{t.total}</th>
                {shownTotals.map((x, index) => (
                  <td
                    key={options[index].id}
                    className={`px-3 py-1.5 text-end font-mono font-extrabold ${x.total === priciest ? "" : "text-paper-ok-ink"}`}
                    dir="ltr"
                  >
                    {money(x.total)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>
      ) : null}

      {options.map((option, index) => {
        const totals = optionTotals(option, proposal.taxPct, proposal.depositPct);
        const tag = accepted === option.id ? t.chosen : !accepted && options.length > 1 && rec?.id === option.id ? t.recommended : null;
        return (
          <section key={option.id} className="doc-row mt-6 break-inside-avoid rounded-lg border border-paper-line p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg font-extrabold">
                {options.length > 1 ? `${t.option} ${index + 1}: ` : ""}
                {option.name}
              </h3>
              {tag ? <span className="rounded-md border border-paper-ink px-2 py-0.5 text-xs font-bold uppercase">{tag}</span> : null}
            </div>
            {option.summary.trim() ? <p className="mt-1 text-paper-muted">{option.summary}</p> : null}
            <table className="mt-3 w-full border-collapse">
              <thead>
                <tr className="border-b-2 border-paper-ink text-xs tracking-wide uppercase">
                  <th className="py-1.5 text-start font-bold">{t.description}</th>
                  <th className="w-12 py-1.5 text-center font-bold">{t.qty}</th>
                  <th className="hidden w-24 py-1.5 text-end font-bold sm:table-cell print:table-cell">{t.price}</th>
                  <th className="w-24 py-1.5 text-end font-bold">{t.amount}</th>
                </tr>
              </thead>
              <tbody>
                {option.lines.map((line) => (
                  <tr key={line.id} className="border-b border-paper-line align-top">
                    <td className="py-1.5 pe-3">{line.text}</td>
                    <td className="py-1.5 text-center font-mono">{line.qty}</td>
                    <td className="hidden py-1.5 text-end font-mono sm:table-cell print:table-cell" dir="ltr">
                      {money(line.unitPrice)}
                    </td>
                    <td className="py-1.5 text-end font-mono font-semibold" dir="ltr">
                      {money(lineTotal(line))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Totals
              rows={[
                ...(totals.tax ? [{ label: t.subtotal, value: money(totals.subtotal) }, { label: `${t.tax} ${proposal.taxPct}%`, value: money(totals.tax) }] : []),
                { label: t.total, value: money(totals.total), strong: true },
                ...(totals.deposit
                  ? [
                      { label: `${t.deposit} (${proposal.depositPct}%)`, value: money(totals.deposit) },
                      { label: t.balance, value: money(totals.balance) },
                    ]
                  : []),
              ]}
            />
          </section>
        );
      })}

      {proposal.note.trim() ? (
        <Block title={t.notes}>
          <p className="whitespace-pre-line">{proposal.note.trim()}</p>
        </Block>
      ) : null}

      {proposal.financing && priciest > 0 ? (
        <Block title={t.financing}>
          <p>
            {t.financingBody
              .replace("{monthly}", money(Math.ceil((payFor?.totals.total ?? recTotal ?? priciest) / 12)))
              .replace("{total}", money(payFor?.totals.total ?? recTotal ?? priciest))}
          </p>
        </Block>
      ) : null}

      {payFor && payFor.totals.deposit > 0 && !expired && proposal.status !== "declined" ? (
        <PayOptionsBlock
          amount={payFor.totals.deposit}
          jobId={proposal.number}
          lang={lang}
          settings={settings}
          variant="paper"
          title={t.payDeposit}
          className="doc-row mt-6"
        />
      ) : null}

      <Block title={t.terms}>
        <p className="text-xs text-paper-muted">{t.termsBody.replace("{biz}", biz)}</p>
      </Block>

      <div className="doc-row mt-8 break-inside-avoid">
        {options.length > 1 ? (
          <p className="mb-4 text-sm">
            {t.choose}: {options.map((option) => `☐ ${option.name}`).join("   ")}
          </p>
        ) : null}
        <div className="flex flex-col gap-6 sm:flex-row print:flex-row">
          <SignatureLine
            label={
              proposal.signedName?.trim()
                ? `${t.signedBy.replace("{name}", proposal.signedName.trim())}${decidedOn ? ` · ${decidedOn}` : ""}`
                : t.clientSign
            }
            image={proposal.signature ?? null}
          />
          <SignatureLine label={t.techSign.replace("{biz}", biz)} />
        </div>
      </div>
      <DocFooter settings={settings} reference={proposal.number} />
    </Page>
  );
}
