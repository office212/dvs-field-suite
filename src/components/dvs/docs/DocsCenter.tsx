import { useBackLayer } from "@/lib/dvs/backstack";
import { Copy, FileText, Link2, Mail, Printer, Settings2, Share2, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { addMonthsISO, clientKey, formatISODate, money, todayISO } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { buildClients } from "@/lib/dvs/crm";
import { copyText, mailtoUrl, shareText, whatsappUrl } from "@/lib/dvs/share";
import { buildCertPayload, linkForPayload } from "@/lib/dvs/sharelink";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Job, ReportLang } from "@/lib/dvs/types";
import { CustomerCard } from "../CustomerView";
import { QrCode } from "../extras";
import { Btn, controlClass, EmptyState, Field, Segment, SelectField, Toggle, WhatsAppIcon } from "../ui";
import { EstimateDoc, InspectionDoc, InvoiceDoc, PlanDoc, ReceiptDoc, StatementDoc, ThanksDoc, WarrantyDoc } from "./documents";
import { MessagesPanel } from "./MessagesPanel";
import { estimateText, invoiceText, receiptText, statementText, thanksText, warrantyText } from "./plaintext";
import { docPrefs, invoiceNumber, pdfTitle, printAs } from "./prefs";
import { copyCertLink, sendCertLinkOnWhatsApp } from "./linkActions";
import { docJobs, openDocs, useDocs, type DocType } from "./state";
import { d, LANG_OPTIONS } from "./strings";

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const job = useDvs.getState().job;
  const group = L("Documents", "מסמכים");
  return [
    {
      id: "docs-open",
      group,
      title: L("Documents", "מסמכים"),
      keywords: "print pdf paper invoice estimate receipt statement agreement inspection הדפסה חשבונית קבלה",
      run: () => openDocs("invoice"),
    },
    {
      id: "docs-invoice",
      group,
      title: L("Invoice for this job", "חשבונית לעבודה הזו"),
      keywords: "bill pdf print",
      run: () => openDocs("invoice", { jobId: job.id }),
    },
    {
      id: "docs-estimate",
      group,
      title: L("Estimate", "הצעת מחיר להדפסה"),
      keywords: "quote proposal pdf print",
      run: () => openDocs("estimate", { jobId: job.id }),
    },
    {
      id: "docs-receipt",
      group,
      title: L("Receipt", "קבלה"),
      keywords: "paid proof pdf print",
      run: () => openDocs("receipt", { jobId: job.id }),
    },
    {
      id: "docs-statement",
      group,
      title: L("Client statement…", "דף חשבון ללקוח…"),
      keywords: "landlord account balance units",
      run: () => openDocs("statement", { clientKey: clientKey(job) || undefined }),
    },
    {
      id: "docs-plan",
      group,
      title: L("Plan agreement", "הסכם תוכנית שירות"),
      keywords: "contract maintenance membership",
      run: () => openDocs("plan"),
    },
    {
      id: "docs-warranty",
      group,
      title: L("Warranty card", "תעודת אחריות"),
      keywords: "guarantee workmanship parts אחריות",
      run: () => openDocs("warranty", { jobId: job.id }),
    },
    {
      id: "docs-thanks",
      group,
      title: L("Thank-you card", "כרטיס תודה"),
      keywords: "card leave behind review referral תודה",
      run: () => openDocs("thanks", { jobId: job.id }),
    },
    {
      id: "docs-messages",
      group,
      title: L("Message library", "ספריית הודעות"),
      keywords: "templates text sms whatsapp late weather review referral תבניות הודעות",
      run: () => openDocs("messages", { jobId: job.id }),
    },
    {
      id: "docs-link-copy",
      group,
      title: L("Copy digital certificate link", "העתק קישור לתעודה דיגיטלית"),
      keywords: "share url customer online",
      run: () => void copyCertLink(lang),
    },
    {
      id: "docs-link-whatsapp",
      group,
      title: L("Send certificate link on WhatsApp", "שלח קישור לתעודה בוואטסאפ"),
      keywords: "share url customer message",
      run: () => void sendCertLinkOnWhatsApp(lang),
    },
  ];
});

/** Mounted once next to the command palette; renders nothing while closed. */
export function DocsCenter() {
  const open = useDocs((state) => state.open);
  const nonce = useDocs((state) => state.nonce);
  useBackLayer(open, () => useDocs.getState().close());
  if (!open) return null;
  // A portal keeps the overlay a direct child of <body>, so print rules can
  // drop the whole app and let long documents flow onto more pages.
  return createPortal(<DocsOverlay key={nonce} />, document.body);
}

const NET_OPTIONS = [0, 7, 15, 30] as const;
const VALID_OPTIONS = [15, 30, 60] as const;
const WARRANTY_OPTIONS = [6, 12, 24] as const;
const TIER_LABEL = { basic: "tierBasic", plus: "tierPlus", landlord: "tierLandlord" } as const;

function DocsOverlay() {
  const L = useTx();
  const uiLang = useDvs((state) => state.settings.uiLang);
  const current = useDvs((state) => state.job);
  const archive = useDvs((state) => state.archive);
  const settings = useDvs((state) => state.settings);
  const plans = useDvs((state) => state.plans);
  const reportLang = useDvs((state) => state.reportLang);
  const { kind, setKind, close } = useDocs();
  const initial = useDocs.getState();

  const [lang, setLang] = useState<ReportLang>(initial.lang ?? reportLang);
  // Without an explicit job, a blank visit on screen gives way to the newest saved one.
  const [jobId, setJobId] = useState(() => initial.jobId ?? (isBlank(current) ? (archive[0]?.job.id ?? current.id) : current.id));
  const [issueDate, setIssueDate] = useState("");
  const prefs = docPrefs(settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const savePrefs = (partial: Partial<typeof prefs>) => patchSettings({ docPrefs: { ...(settings.docPrefs ?? {}), ...partial } });
  // Payment terms remember the last choice.
  const net = prefs.netDays;
  const setNet = (n: number) => savePrefs({ netDays: n });
  const [allLangs, setAllLangs] = useState(false);
  const [clientId, setClientId] = useState(initial.clientKey ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [planId, setPlanId] = useState(initial.planId ?? "");
  const [includeNotes, setIncludeNotes] = useState(false);

  useEffect(() => {
    document.body.dataset.printing = "doc";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete document.body.dataset.printing;
      window.removeEventListener("keydown", onKey);
    };
  }, [close]);

  const jobs = useMemo(() => docJobs(current, archive), [current, archive]);
  const paidJobs = useMemo(() => jobs.filter((job) => job.payStatus === "paid"), [jobs]);
  const inspectedJobs = useMemo(() => jobs.filter((job) => job.inspection), [jobs]);
  const pool = kind === "receipt" ? paidJobs : kind === "inspection" ? inspectedJobs : jobs;
  const job = pool.find((item) => item.id === jobId) ?? pool[0] ?? null;

  const clients = useMemo(
    () => buildClients(jobs, [], settings.reminderMonths).sort((a, b) => b.lastVisit.localeCompare(a.lastVisit)),
    [jobs, settings.reminderMonths],
  );
  const client = clients.find((item) => item.key === clientId) ?? clients[0] ?? null;
  const today = todayISO();
  const rangeFrom = from || client?.firstVisit || today;
  const rangeTo = to || (client && client.lastVisit > today ? client.lastVisit : today);

  const plan = plans.find((item) => item.id === planId) ?? plans[0] ?? null;

  // The digital link for this job, printed as a QR on invoices and estimates.
  const [onlineUrl, setOnlineUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!job || (kind !== "invoice" && kind !== "estimate")) return;
    let cancelled = false;
    const payload = buildCertPayload(job, settings, lang);
    if (kind === "estimate") {
      payload.k = "e";
      payload.p = "e";
      delete payload.py;
    }
    void linkForPayload(payload).then((url) => {
      if (!cancelled) setOnlineUrl(url);
    });
    return () => {
      cancelled = true;
      setOnlineUrl(undefined);
    };
  }, [job, settings, lang, kind]);

  const setRange = (preset: "year" | "12m" | "all") => {
    if (!client) return;
    if (preset === "year") setFrom(`${today.slice(0, 4)}-01-01`);
    else if (preset === "12m") setFrom(addMonthsISO(today, -12));
    else setFrom(client.firstVisit);
    setTo(today > client.lastVisit ? today : client.lastVisit);
  };

  const kinds: { id: DocType; label: string }[] = [
    { id: "invoice", label: L("Invoice", "חשבונית") },
    { id: "estimate", label: L("Estimate", "הצעת מחיר") },
    { id: "receipt", label: L("Receipt", "קבלה") },
    { id: "statement", label: L("Statement", "דף חשבון") },
    { id: "plan", label: L("Plan", "תוכנית") },
    { id: "inspection", label: L("Inspection", "בדיקת תקן") },
    { id: "warranty", label: L("Warranty", "אחריות") },
    { id: "thanks", label: L("Thank-you card", "כרטיס תודה") },
    { id: "link", label: L("Digital link", "קישור דיגיטלי") },
    { id: "messages", label: L("Messages", "הודעות") },
  ];

  let doc: ReactNode = null;
  let empty: ReactNode = null;
  if (kind === "invoice" && job) {
    doc = (
      <InvoiceDoc
        job={job}
        settings={settings}
        lang={lang}
        issueDate={issueDate || job.serviceDate}
        netDays={net}
        onlineUrl={job.payStatus === "paid" ? undefined : onlineUrl}
      />
    );
  } else if (kind === "estimate" && job) {
    doc = <EstimateDoc job={job} settings={settings} lang={lang} issueDate={issueDate || job.serviceDate} onlineUrl={onlineUrl} />;
  } else if (kind === "receipt") {
    if (job && allLangs)
      doc = (
        <div className="space-y-6">
          {(["en", "es", "he"] as const).map((code, index) => (
            <div key={code} className={index > 0 ? "doc-page-break" : ""}>
              <ReceiptDoc job={job} settings={settings} lang={code} />
            </div>
          ))}
        </div>
      );
    else if (job) doc = <ReceiptDoc job={job} settings={settings} lang={lang} />;
    else
      empty = (
        <EmptyState
          title={L("No paid jobs yet", "אין עדיין עבודות ששולמו")}
          body={L("Mark a job paid and its receipt shows up here.", "סמנו עבודה כשולמה והקבלה תופיע כאן.")}
        />
      );
  } else if (kind === "statement") {
    if (client) {
      doc = (
        <StatementDoc
          name={client.name}
          phones={client.phones}
          addresses={client.addresses}
          jobs={client.jobs}
          from={rangeFrom}
          to={rangeTo}
          settings={settings}
          lang={lang}
        />
      );
    } else
      empty = (
        <EmptyState
          title={L("No clients yet", "אין עדיין לקוחות")}
          body={L("Save a job with a phone or address first.", "שמרו קודם עבודה עם טלפון או כתובת.")}
        />
      );
  } else if (kind === "plan") {
    if (plan) doc = <PlanDoc plan={plan} settings={settings} lang={lang} />;
    else
      empty = (
        <EmptyState
          title={L("No service plans yet", "אין עדיין תוכניות שירות")}
          body={L(
            "Create a plan on the Plans screen, then print its agreement here.",
            "צרו תוכנית במסך התוכניות ואז הדפיסו כאן את ההסכם.",
          )}
        />
      );
  } else if (kind === "inspection") {
    if (job) doc = <InspectionDoc job={job} settings={settings} lang={lang} />;
    else
      empty = (
        <EmptyState
          title={L("No inspections yet", "אין עדיין בדיקות תקן")}
          body={L(
            "Start a code inspection on the visit's work step and the report shows up here.",
            "התחילו בדיקת תקן בשלב העבודה של הביקור והדוח יופיע כאן.",
          )}
        />
      );
  } else if (kind === "link" && job) {
    doc = <LinkPreview job={job} lang={lang} includeNotes={includeNotes} />;
  } else if (kind === "warranty" && job) {
    doc = <WarrantyDoc job={job} settings={settings} lang={lang} months={prefs.warrantyMonths} />;
  } else if (kind === "thanks" && job) {
    doc = <ThanksDoc job={job} settings={settings} lang={lang} />;
  } else if (kind === "messages" && job) {
    empty = <MessagesPanel job={job} lang={lang} />;
  }

  // Plain-text version for email / WhatsApp, and the PDF file name.
  const issue = job ? issueDate || job.serviceDate : "";
  let text = "";
  let title = "";
  if (job && kind === "invoice") {
    text = invoiceText(job, settings, lang, issue, net);
    title = pdfTitle([d(lang, "invoice"), invoiceNumber(job, settings), job.clientName]);
  } else if (job && kind === "estimate") {
    text = estimateText(job, settings, lang, issue);
    title = pdfTitle([d(lang, "estimate"), job.id, job.clientName]);
  } else if (job && kind === "receipt") {
    text = receiptText(job, settings, lang);
    title = pdfTitle([d(lang, "receipt"), job.id, job.clientName]);
  } else if (client && kind === "statement") {
    text = statementText(client.name, client.jobs, rangeFrom, rangeTo, settings, lang);
    title = pdfTitle([d(lang, "statement"), client.name, rangeTo]);
  } else if (job && kind === "warranty") {
    text = warrantyText(job, settings, lang, prefs.warrantyMonths);
    title = pdfTitle([d(lang, "warrantyTitle"), job.id, job.clientName]);
  } else if (job && kind === "inspection") {
    title = pdfTitle([d(lang, "inspectionShort"), job.id, job.clientName]);
  } else if (job && kind === "thanks") {
    text = thanksText(job, settings, lang);
    title = pdfTitle([d(lang, "thanksTitle"), job.clientName]);
  } else if (plan && kind === "plan") {
    title = pdfTitle([d(lang, "planAgreement"), plan.clientName]);
  }
  const textPhone = kind === "statement" ? (client?.phones[0] ?? "") : (job?.clientPhone ?? "");

  // Ctrl/Cmd+P prints with the document's own file name, like the button.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        printAs(title);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [title]);

  const jobLabel = (item: Job) =>
    [item.id, item.clientName.trim() || "—", formatISODate(item.serviceDate, localeOf(uiLang))].join(" · ") +
    (item.id === current.id ? ` (${L("on screen", "במסך")})` : "");

  const jobPicker = pool.length ? (
    <SelectField label={L("Job", "עבודה")} value={job?.id ?? ""} onChange={setJobId}>
      {pool.map((item) => (
        <option key={item.id} value={item.id}>
          {jobLabel(item)}
        </option>
      ))}
    </SelectField>
  ) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={L("Documents", "מסמכים")}
      className="doc-print-reset fixed inset-0 z-50 flex flex-col bg-bg text-fg"
    >
      <header className="no-print flex items-center gap-3 border-b border-line bg-surface px-4 py-2">
        <FileText className="size-5 text-accent" />
        <h2 className="flex-1 text-base font-extrabold">{L("Documents", "מסמכים")}</h2>
        <button
          type="button"
          onClick={close}
          aria-label={L("Close", "סגור")}
          className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg"
        >
          <X className="size-5" />
        </button>
      </header>

      <div className="doc-print-reset flex-1 overflow-y-auto">
        <div className="doc-print-reset mx-auto grid max-w-6xl gap-4 p-3 sm:p-4 grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          <aside className="no-print min-w-0 space-y-4 lg:sticky lg:top-4">
            <div className="scroll-x -mx-3 flex gap-1 px-3 lg:mx-0 lg:flex-wrap lg:px-0">
              {kinds.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={kind === item.id}
                  onClick={() => setKind(item.id)}
                  className={cn(
                    "min-h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold whitespace-nowrap",
                    kind === item.id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="space-y-4 rounded-xl border border-line bg-surface p-4">
              <Group label={L("Document language", "שפת המסמך")}>
                <Segment value={lang} options={LANG_OPTIONS} onChange={setLang} />
              </Group>

              {kind === "invoice" ||
              kind === "estimate" ||
              kind === "receipt" ||
              kind === "inspection" ||
              kind === "link" ||
              kind === "warranty" ||
              kind === "thanks" ||
              kind === "messages"
                ? jobPicker
                : null}

              {kind === "receipt" && job ? (
                <Toggle
                  on={allLangs}
                  onChange={setAllLangs}
                  label={L("All three languages", "בכל שלוש השפות")}
                  hint={L("English, Spanish and Hebrew, one page each.", "אנגלית, ספרדית ועברית, עמוד לכל שפה.")}
                />
              ) : null}

              {kind === "estimate" ? (
                <Group label={L("Valid for", "בתוקף למשך")}>
                  <Segment
                    value={String(prefs.estimateDays)}
                    options={VALID_OPTIONS.map((n) => ({ id: String(n), label: L("{n} days", "{n} ימים", { n }) }))}
                    onChange={(value) => savePrefs({ estimateDays: Number(value) })}
                  />
                </Group>
              ) : null}

              {kind === "warranty" ? (
                <Group label={L("Warranty length", "משך האחריות")}>
                  <Segment
                    value={String(prefs.warrantyMonths)}
                    options={WARRANTY_OPTIONS.map((n) => ({ id: String(n), label: L("{n} months", "{n} חודשים", { n }) }))}
                    onChange={(value) => savePrefs({ warrantyMonths: Number(value) })}
                  />
                </Group>
              ) : null}

              {(kind === "invoice" || kind === "estimate") && job ? (
                <Field label={kind === "invoice" ? L("Issue date", "תאריך הפקה") : L("Estimate date", "תאריך ההצעה")}>
                  <input
                    dir="ltr"
                    type="date"
                    className={controlClass}
                    value={issueDate || job.serviceDate}
                    onChange={(event) => setIssueDate(event.target.value)}
                  />
                </Field>
              ) : null}

              {kind === "invoice" ? (
                <Group label={L("Payment terms", "תנאי תשלום")}>
                  <Segment
                    value={String(net)}
                    options={NET_OPTIONS.map((n) => ({
                      id: String(n),
                      label: n === 0 ? L("On receipt", "מיידי") : L("Net {n}", "שוטף +{n}", { n }),
                    }))}
                    onChange={(value) => setNet(Number(value))}
                  />
                </Group>
              ) : null}

              {kind === "statement" && clients.length ? (
                <>
                  <SelectField
                    label={L("Client", "לקוח")}
                    value={client?.key ?? ""}
                    onChange={(value) => {
                      setClientId(value);
                      setFrom("");
                      setTo("");
                    }}
                  >
                    {clients.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.name || item.phones[0] || item.addresses[0] || item.key}
                        {item.jobs.length > 1 ? ` · ${item.jobs.length}` : ""}
                      </option>
                    ))}
                  </SelectField>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["year", L("This year", "השנה")],
                        ["12m", L("Last 12 months", "12 חודשים אחרונים")],
                        ["all", L("All time", "מההתחלה")],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRange(id)}
                        className="min-h-9 rounded-full border border-line bg-surface-2 px-3 text-xs font-semibold text-muted hover:text-fg"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={L("From", "מתאריך")}>
                      <input
                        dir="ltr"
                        type="date"
                        className={controlClass}
                        value={rangeFrom}
                        onChange={(event) => setFrom(event.target.value)}
                      />
                    </Field>
                    <Field label={L("To", "עד תאריך")}>
                      <input
                        dir="ltr"
                        type="date"
                        className={controlClass}
                        value={rangeTo}
                        onChange={(event) => setTo(event.target.value)}
                      />
                    </Field>
                  </div>
                </>
              ) : null}

              {kind === "plan" && plans.length ? (
                <SelectField label={L("Plan", "תוכנית")} value={plan?.id ?? ""} onChange={setPlanId}>
                  {plans.map((item) => (
                    <option key={item.id} value={item.id}>
                      {(item.clientName || item.clientAddress || item.id) + ` · ${d(lang, TIER_LABEL[item.tier] ?? "tierBasic")}`}
                    </option>
                  ))}
                </SelectField>
              ) : null}

              {kind === "link" && job ? (
                <LinkControls job={job} lang={lang} includeNotes={includeNotes} onIncludeNotes={setIncludeNotes} />
              ) : null}
            </div>

            {doc && kind !== "link" ? (
              <Btn tone="accent" size="lg" className="w-full" onClick={() => printAs(title)}>
                <Printer className="size-4" />
                {L("Print / Save PDF", "הדפסה / שמירה כ-PDF")}
              </Btn>
            ) : doc ? (
              <Btn tone="outline" className="w-full" onClick={() => printAs(title)}>
                <Printer className="size-4" />
                {L("Print / Save PDF", "הדפסה / שמירה כ-PDF")}
              </Btn>
            ) : null}

            {text ? <TextActions text={text} subject={title} phone={textPhone} /> : null}

            {kind === "invoice" || kind === "estimate" || kind === "statement" ? (
              <DocSettings prefs={prefs} onSave={savePrefs} />
            ) : null}
          </aside>

          <div id="print-doc" className="doc-print-reset min-w-0">
            {doc ?? empty}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The same document as plain text: copy it, email it, or send it on WhatsApp. */
function TextActions({ text, subject, phone }: { text: string; subject: string; phone: string }) {
  const L = useTx();
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="mb-2 text-xs font-bold text-muted">{L("Send as text (email-friendly)", "שליחה כטקסט (מתאים לאימייל)")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Btn
          onClick={async () => {
            if (await copyText(text)) toast.success(L("Text copied", "הטקסט הועתק"));
            else toast.error(L("Could not copy", "ההעתקה נכשלה"));
          }}
        >
          <Copy className="size-4" />
          {L("Copy", "העתק")}
        </Btn>
        <a
          href={mailtoUrl("", subject, text)}
          className="inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 text-sm font-bold"
        >
          <Mail className="size-4" />
          {L("Email", "אימייל")}
        </a>
        <a
          href={whatsappUrl(phone, text)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 text-sm font-bold"
        >
          <WhatsAppIcon className="size-4" />
          WhatsApp
        </a>
      </div>
    </div>
  );
}

type Prefs = ReturnType<typeof docPrefs>;

/** Numbering, tax ID, invoice note and terms, saved with the business settings. */
function DocSettings({ prefs, onSave }: { prefs: Prefs; onSave: (partial: Partial<Prefs>) => void }) {
  const L = useTx();
  const [draft, setDraft] = useState(prefs);
  const dirty =
    draft.invoicePrefix !== prefs.invoicePrefix ||
    draft.taxId !== prefs.taxId ||
    draft.invoiceNote !== prefs.invoiceNote ||
    draft.invoiceTerms !== prefs.invoiceTerms;
  return (
    <details className="rounded-xl border border-line bg-surface p-4">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold">
        <Settings2 className="size-4 text-accent" />
        {L("Document settings", "הגדרות מסמכים")}
      </summary>
      <div className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("Invoice prefix", "קידומת חשבונית")}>
            <input
              dir="ltr"
              className={controlClass}
              maxLength={12}
              placeholder="INV-"
              value={draft.invoicePrefix}
              onChange={(event) => setDraft({ ...draft, invoicePrefix: event.target.value })}
            />
          </Field>
          <Field label={L("Tax ID / EIN", "מס׳ עוסק / EIN")}>
            <input
              dir="ltr"
              className={controlClass}
              maxLength={40}
              placeholder="12-3456789"
              value={draft.taxId}
              onChange={(event) => setDraft({ ...draft, taxId: event.target.value })}
            />
          </Field>
        </div>
        <Field label={L("Note on every invoice", "הערה בכל חשבונית")}>
          <textarea
            dir="auto"
            className={cn(controlClass, "h-20 py-2")}
            maxLength={600}
            placeholder={L("Thank you for keeping your home safe!", "תודה ששומרים על בית בטוח!")}
            value={draft.invoiceNote}
            onChange={(event) => setDraft({ ...draft, invoiceNote: event.target.value })}
          />
        </Field>
        <Field label={L("Invoice terms", "תנאי חשבונית")}>
          <textarea
            dir="auto"
            className={cn(controlClass, "h-24 py-2")}
            maxLength={1200}
            placeholder={L("A $25 fee applies to returned checks.", "צ׳ק חוזר כרוך בעמלה של 25$.")}
            value={draft.invoiceTerms}
            onChange={(event) => setDraft({ ...draft, invoiceTerms: event.target.value })}
          />
        </Field>
        <Btn
          tone="accent"
          className="w-full"
          disabled={!dirty}
          onClick={() => {
            onSave({
              invoicePrefix: draft.invoicePrefix.trim(),
              taxId: draft.taxId.trim(),
              invoiceNote: draft.invoiceNote,
              invoiceTerms: draft.invoiceTerms,
            });
            toast.success(L("Document settings saved", "הגדרות המסמכים נשמרו"));
          }}
        >
          {L("Save", "שמור")}
        </Btn>
      </div>
    </details>
  );
}

/** Label for a row of buttons (a <label> would forward clicks to the first one). */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-medium text-muted">{label}</p>
      {children}
    </div>
  );
}

function isBlank(job: Job) {
  return !job.clientName.trim() && !job.clientPhone.trim() && job.catalogOn.length + job.customItems.length === 0;
}

/* ------------------------------------------------------------------ */
/* Digital link tab                                                    */
/* ------------------------------------------------------------------ */

function usePayload(job: Job, lang: ReportLang, includeNotes: boolean) {
  const settings = useDvs((state) => state.settings);
  return useMemo(() => buildCertPayload(job, settings, lang, { includeNotes }), [job, settings, lang, includeNotes]);
}

function LinkPreview({ job, lang, includeNotes }: { job: Job; lang: ReportLang; includeNotes: boolean }) {
  const payload = usePayload(job, lang, includeNotes);
  return (
    <div className="mx-auto max-w-lg">
      <CustomerCard data={payload} />
    </div>
  );
}

function LinkControls({
  job,
  lang,
  includeNotes,
  onIncludeNotes,
}: {
  job: Job;
  lang: ReportLang;
  includeNotes: boolean;
  onIncludeNotes: (on: boolean) => void;
}) {
  const L = useTx();
  const payload = usePayload(job, lang, includeNotes);
  const [url, setUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    void linkForPayload(payload).then((link) => {
      if (!cancelled) setUrl(link);
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const message = url ? d(lang, "linkMessage", { biz: payload.b.n, url }) : "";

  return (
    <div className="space-y-3">
      {job.notes.trim() ? (
        <Toggle
          on={includeNotes}
          onChange={onIncludeNotes}
          label={L("Include technician notes", "כלול הערות טכנאי")}
          hint={L("Off by default: notes can be internal.", "כבוי כברירת מחדל: הערות עשויות להיות פנימיות.")}
        />
      ) : null}
      {payload.py && payload.m ? (
        <p className="rounded-lg bg-ok-soft px-3 py-2 text-xs font-semibold text-ok">
          {L(
            "Includes your pay links, so the client can pay the {amount} balance from the page.",
            "כולל את קישורי התשלום שלך, כך שהלקוח יכול לשלם את היתרה של {amount} מהדף.",
            { amount: money(payload.m.b) },
          )}
        </p>
      ) : null}
      {!job.showPricing ? (
        <p className="text-xs text-faint">
          {L("Prices are hidden on this job, so the link has no totals.", "המחירים מוסתרים בעבודה הזו, לכן אין סכומים בקישור.")}
        </p>
      ) : null}
      <div className="rounded-lg border border-line bg-bg p-3">
        <p className="flex items-center gap-1.5 text-xs font-bold text-muted">
          <Link2 className="size-3.5" />
          {url ? L("{n} characters, no photos", "{n} תווים, ללא תמונות", { n: url.length }) : L("Building link…", "בונה קישור…")}
        </p>
        <p dir="ltr" className="mt-1 line-clamp-2 font-mono text-xs break-all text-fg">
          {url}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Btn
          disabled={!url}
          onClick={async () => {
            const ok = await copyText(url);
            if (ok) toast.success(L("Link copied", "הקישור הועתק"));
            else toast.error(L("Could not copy", "ההעתקה נכשלה"));
          }}
        >
          <Copy className="size-4" />
          {L("Copy", "העתק")}
        </Btn>
        <Btn
          disabled={!url}
          onClick={async () => {
            const result = await shareText(d(lang, payload.k === "e" ? "estimateTitle" : "certTitle"), message);
            if (result === "copied") toast.success(L("Message copied", "ההודעה הועתקה"));
          }}
        >
          <Share2 className="size-4" />
          {L("Share", "שיתוף")}
        </Btn>
        <a
          href={url ? whatsappUrl(job.clientPhone, message) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!url}
          className={cn(
            "inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 text-sm font-bold",
            !url && "pointer-events-none opacity-40",
          )}
        >
          <WhatsAppIcon className="size-4" />
          WhatsApp
        </a>
      </div>
      {url ? (
        <div className="flex items-center gap-3">
          <QrCode text={url} size={132} className="shrink-0 rounded-md border border-line" />
          <p className="text-xs text-faint">
            {L(
              "The customer can scan this to open the certificate on their phone.",
              "הלקוח יכול לסרוק כדי לפתוח את התעודה בטלפון.",
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}
