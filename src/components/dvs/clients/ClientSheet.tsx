import { CalendarPlus, ClipboardCopy, Contact, FileDown, MapPin, MessageSquare, Navigation, Phone, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { digitsPhone, formatISODate, money, todayISO, totals, uid } from "@/lib/dvs/calc";
import { HAZARDS } from "@/lib/dvs/content";
import { displayName, vcardFile, type Client } from "@/lib/dvs/crm";
import { download, jobsCsv } from "@/lib/dvs/exporters";
import { buildReport } from "@/lib/dvs/report";
import { copyText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { DEFAULT_TEMPLATES, useDvs } from "@/lib/dvs/store";
import { fillTemplate, jobVars } from "@/lib/dvs/templates";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Appointment, Job } from "@/lib/dvs/types";
import { Badge, Btn, Section, Sheet, StatCard, Toggle, WhatsAppIcon, controlClass } from "../ui";

export function fileSlug(text: string) {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "client"
  );
}

/** A template body by id, falling back to the shipped text if the user deleted it. */
export function templateBody(id: string) {
  const own = useDvs.getState().templates.find((tpl) => tpl.id === id);
  return own?.body ?? DEFAULT_TEMPLATES.find((tpl) => tpl.id === id)?.body ?? "";
}

export function ClientSheet({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const title = client ? displayName(client, L("Client", "לקוח")) : "";
  return (
    <Sheet open={Boolean(client)} onClose={onClose} title={title} wide>
      {client ? <ClientBody key={client.key} client={client} lang={lang} /> : null}
    </Sheet>
  );
}

function ClientBody({ client, lang }: { client: Client; lang: "en" | "he" }) {
  const L = useTx();
  const locale = localeOf(lang);
  const settings = useDvs((state) => state.settings);
  const reportLang = useDvs((state) => state.reportLang);
  const noteRecord = useDvs((state) => state.clientNotes.find((note) => note.key === client.key));
  const setClientNote = useDvs((state) => state.setClientNote);
  const duplicateJob = useDvs((state) => state.duplicateJob);
  const setConfirm = useDvs((state) => state.setConfirm);
  const upsert = useDvs((state) => state.upsert);
  const setScreen = useDvs((state) => state.setScreen);

  const [note, setNote] = useState(noteRecord?.note ?? "");
  const [tagDraft, setTagDraft] = useState("");

  const phone = client.phones[0] ?? "";
  const address = client.addresses[0] ?? "";
  const latest = client.jobs.find((job) => job.id === client.latestJobId) ?? client.jobs[client.jobs.length - 1];
  const name = displayName(client, L("Client", "לקוח"));
  const noteTags = noteRecord?.tags ?? [];
  const jobTags = client.tags.filter((tag) => !noteTags.includes(tag));
  const dnc = noteRecord?.doNotContact ?? false;

  // Saved on blur, and once more on close: a backdrop tap unmounts the sheet before blur fires.
  const draft = useRef({ note, saved: noteRecord?.note ?? "" });
  draft.current.note = note;
  draft.current.saved = noteRecord?.note ?? "";
  const saveNote = () => {
    if (draft.current.note !== draft.current.saved) setClientNote(client.key, { note: draft.current.note });
  };
  useEffect(() => () => saveNote(), []);
  const addTag = () => {
    const tag = tagDraft.trim().replace(/^#/, "");
    setTagDraft("");
    if (!tag || noteTags.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
    setClientNote(client.key, { tags: [...noteTags, tag] });
  };
  const removeTag = (tag: string) => setClientNote(client.key, { tags: noteTags.filter((t) => t !== tag) });

  const message = (templateId: string, job: Job) => fillTemplate(templateBody(templateId), jobVars(job, settings));

  const bookAppointment = () => {
    const appt: Appointment = {
      id: uid("ap"),
      date: todayISO(),
      time: settings.dayStart || "08:00",
      durationMin: 60,
      clientName: client.name,
      clientPhone: phone,
      clientAddress: address,
      termination: latest?.termination ?? "",
      note: "",
      status: "booked",
      jobId: null,
      createdAt: new Date().toISOString(),
    };
    upsert("appointments", appt);
    toast.success(L("Booked for today — adjust the time in Schedule", "נקבע להיום — עדכן שעה ביומן"));
    setScreen("schedule");
  };

  const copyReport = async () => {
    if (!latest) return;
    const ok = await copyText(buildReport(latest, reportLang, settings));
    if (ok) toast.success(L("Report copied", "הדוח הועתק"));
    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
  };

  const linkCls =
    "inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold text-fg hover:border-accent";

  return (
    <div className="space-y-4">
      {/* Contact strip */}
      <div className="space-y-1">
        {client.phones.map((p) => (
          <p key={p} dir="ltr" className="text-start font-mono text-sm text-muted">
            {p}
          </p>
        ))}
        {client.addresses.map((a) => (
          <p key={a} className="text-sm text-muted">
            {a}
          </p>
        ))}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {client.vip ? <Badge tone="accent">VIP</Badge> : null}
          {dnc ? <Badge tone="danger">{L("Do not contact", "לא ליצור קשר")}</Badge> : null}
          {client.outstanding > 0 ? <Badge tone="warn">{L("Owes {n}", "חייב {n}", { n: money(client.outstanding) })}</Badge> : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {phone ? (
          <>
            <a className={linkCls} href={`tel:${digitsPhone(phone)}`}>
              <Phone className="size-4" /> {L("Call", "התקשר")}
            </a>
            <a className={linkCls} href={whatsappUrl(phone, "")} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="size-4" /> WhatsApp
            </a>
            <a className={linkCls} href={smsUrl(phone, "")}>
              <MessageSquare className="size-4" /> SMS
            </a>
          </>
        ) : null}
        {address ? (
          <>
            <a
              className={linkCls}
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin className="size-4" /> {L("Map", "מפה")}
            </a>
            <a
              className={linkCls}
              href={`https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation className="size-4" /> Waze
            </a>
          </>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={L("Visits", "ביקורים")} value={client.visitCount} />
        <StatCard label={L("Lifetime", "סה״כ")} value={<span dir="ltr">{money(client.lifetimeValue)}</span>} tone="accent" />
        <StatCard
          label={L("Outstanding", "יתרה")}
          value={<span dir="ltr">{money(client.outstanding)}</span>}
          tone={client.outstanding > 0 ? "warn" : "plain"}
        />
        <StatCard
          label={L("Next due", "הבא בתור")}
          value={client.nextDue ? formatISODate(client.nextDue, locale) : "—"}
          hint={dueHint(client.daysToDue, L)}
          tone={client.daysToDue !== null && client.daysToDue <= 0 ? "danger" : client.daysToDue !== null && client.daysToDue <= 30 ? "warn" : "plain"}
        />
      </div>

      {/* Primary actions */}
      <div className="grid gap-2 sm:grid-cols-2">
        <Btn tone="accent" size="lg" onClick={() => duplicateJob(client.latestJobId)}>
          <Plus className="size-4" /> {L("New visit for this client", "ביקור חדש ללקוח")}
        </Btn>
        <Btn size="lg" onClick={bookAppointment}>
          <CalendarPlus className="size-4" /> {L("Book appointment", "קבע תור")}
        </Btn>
      </div>

      {/* Messages */}
      {phone ? (
        <Section title={L("Messages", "הודעות")}>
          {dnc ? (
            <p className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              {L("Marked do-not-contact. Reminders are off for this client.", "סומן ״לא ליצור קשר״. התזכורות כבויות ללקוח זה.")}
            </p>
          ) : null}
          <div className="space-y-2">
            {latest ? (
              <MessageRow
                label={L("Annual cleaning reminder", "תזכורת ניקוי שנתי")}
                phone={phone}
                text={message("tpl-annual", latest)}
                disabled={dnc}
              />
            ) : null}
            {client.owedJob ? (
              <MessageRow
                label={L("Payment reminder ({n})", "תזכורת תשלום ({n})", { n: money(totals(client.owedJob).balance) })}
                phone={phone}
                text={message("tpl-pay", client.owedJob)}
                disabled={dnc}
              />
            ) : null}
          </div>
        </Section>
      ) : null}

      {/* Visits */}
      <Section title={L("Visits", "ביקורים")}>
        {client.airflow.length > 0 ? (
          <div className="mb-4">
            <p className="mb-1 text-xs font-semibold text-muted">{L("Airflow after cleaning (CFM)", "זרימת אוויר אחרי ניקוי (CFM)")}</p>
            <AirSparkline points={client.airflow} locale={locale} />
          </div>
        ) : null}
        <ol className="space-y-2">
          {[...client.jobs].reverse().map((job) => (
            <VisitRow key={job.id} job={job} locale={locale} onOpen={() => setConfirm({ kind: "load", id: job.id })} />
          ))}
        </ol>
        {client.hazards.length > 0 ? (
          <div className="mt-4">
            <p className="mb-1.5 text-xs font-semibold text-muted">{L("Hazards seen", "סיכונים שנמצאו")}</p>
            <div className="flex flex-wrap gap-1.5">
              {client.hazards.map((id) => (
                <Badge key={id} tone="danger">
                  {HAZARDS.find((h) => h.id === id)?.name[lang] ?? id}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}
      </Section>

      {/* Private memory */}
      <Section title={L("Private notes", "הערות פרטיות")}>
        <textarea
          className={cn(controlClass, "h-24 py-2")}
          value={note}
          placeholder={L("Gate code, dog, parking, preferences…", "קוד שער, כלב, חניה, העדפות…")}
          onChange={(event) => setNote(event.target.value)}
          onBlur={saveNote}
        />
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {jobTags.map((tag) => (
            <Badge key={tag}>#{tag}</Badge>
          ))}
          {noteTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => removeTag(tag)}
              className="inline-flex min-h-8 items-center gap-1 rounded-md bg-accent-soft px-2 text-xs font-bold text-accent"
              aria-label={L("Remove tag {t}", "הסר תגית {t}", { t: tag })}
            >
              #{tag} <X className="size-3" />
            </button>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addTag();
          }}
        >
          <input
            className={controlClass}
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            placeholder={L("Add a tag (e.g. vip, landlord)", "הוסף תגית (למשל vip, בעל בית)")}
          />
          <Btn type="submit" size="lg" disabled={!tagDraft.trim()}>
            {L("Add", "הוסף")}
          </Btn>
        </form>
        <div className="mt-3 border-t border-line pt-2">
          <Toggle
            on={dnc}
            onChange={(on) => setClientNote(client.key, { doNotContact: on })}
            label={L("Do not contact", "לא ליצור קשר")}
            hint={L("Hide from reminders and due lists", "הסתר מתזכורות ורשימות")}
          />
        </div>
      </Section>

      {/* Export */}
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => void copyReport()} disabled={!latest}>
          <ClipboardCopy className="size-4" /> {L("Copy last report", "העתק דוח אחרון")}
        </Btn>
        <Btn onClick={() => download(`${fileSlug(name)}-history.csv`, jobsCsv(client.jobs), "text/csv")}>
          <FileDown className="size-4" /> {L("History CSV", "היסטוריה CSV")}
        </Btn>
        <Btn onClick={() => download(`${fileSlug(name)}.vcf`, vcardFile([client], settings.businessName), "text/vcard")}>
          <Contact className="size-4" /> {L("Save contact (.vcf)", "שמור איש קשר (.vcf)")}
        </Btn>
      </div>
    </div>
  );
}

function dueHint(days: number | null, L: ReturnType<typeof useTx>) {
  if (days === null) return undefined;
  if (days < 0) return L("{n} days overdue", "באיחור {n} ימים", { n: -days });
  if (days === 0) return L("Due today", "היום");
  return L("in {n} days", "בעוד {n} ימים", { n: days });
}

function MessageRow({ label, phone, text, disabled }: { label: string; phone: string; text: string; disabled: boolean }) {
  const L = useTx();
  const btn = "grid size-11 place-items-center rounded-lg border border-line bg-surface-2 text-fg hover:border-accent";
  return (
    <div className={cn("flex items-center gap-2 rounded-lg border border-line bg-bg p-2 ps-3", disabled && "opacity-50")}>
      <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={text}>
        {label}
      </p>
      {disabled ? null : (
        <>
          <a className={btn} href={whatsappUrl(phone, text)} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp">
            <WhatsAppIcon className="size-5" />
          </a>
          <a className={btn} href={smsUrl(phone, text)} aria-label="SMS">
            <MessageSquare className="size-5" />
          </a>
          <button
            type="button"
            className={btn}
            aria-label={L("Copy", "העתק")}
            onClick={() => void copyText(text).then((ok) => ok && toast.success(L("Copied", "הועתק")))}
          >
            <ClipboardCopy className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}

function VisitRow({ job, locale, onOpen }: { job: Job; locale: string; onOpen: () => void }) {
  const L = useTx();
  const sum = totals(job);
  const status =
    job.payStatus === "paid" ? (
      <Badge tone="ok">{L("Paid", "שולם")}</Badge>
    ) : job.payStatus === "estimate" ? (
      <Badge>{L("Estimate", "הצעה")}</Badge>
    ) : (
      <Badge tone="warn">{L("Due", "לתשלום")}</Badge>
    );
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-line bg-bg px-3 py-2 text-start hover:border-accent"
      >
        <span className="size-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{formatISODate(job.serviceDate, locale)}</span>
          <span dir="ltr" className="block text-start font-mono text-xs text-faint">
            {job.id}
          </span>
        </span>
        {status}
        <span dir="ltr" className="font-mono text-sm font-bold">
          {money(sum.total)}
        </span>
      </button>
    </li>
  );
}

/** Tiny airflow trend: after-cleaning CFM per visit, with the before reading as a faint line. */
function AirSparkline({ points, locale }: { points: Client["airflow"]; locale: string }) {
  const W = 300;
  const H = 72;
  const pad = 8;
  const max = Math.max(...points.map((p) => Math.max(p.after, p.before)), 1);
  const x = (i: number) => (points.length === 1 ? W / 2 : pad + (i * (W - pad * 2)) / (points.length - 1));
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const path = (key: "after" | "before") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <div dir="ltr" className="flex items-center gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[72px] w-full max-w-sm" role="img" aria-label={points.map((p) => `${p.date}: ${p.after} CFM`).join(", ")}>
        {max >= 120 ? <line x1={pad} x2={W - pad} y1={y(120)} y2={y(120)} className="stroke-line" strokeDasharray="3 4" /> : null}
        {points.length > 1 ? <path d={path("before")} fill="none" className="stroke-faint" strokeWidth={1.5} /> : null}
        {points.length > 1 ? <path d={path("after")} fill="none" className="stroke-accent" strokeWidth={2.5} strokeLinejoin="round" /> : null}
        {points.map((p, i) => (
          <circle key={p.jobId} cx={x(i)} cy={y(p.after)} r={3.5} className="fill-accent">
            <title>{`${formatISODate(p.date, locale)} · ${p.after} CFM`}</title>
          </circle>
        ))}
      </svg>
      <div className="shrink-0 text-end">
        <p className="font-mono text-lg font-bold">{last.after}</p>
        <p className="text-[11px] text-faint">CFM</p>
      </div>
    </div>
  );
}
