import { AlertTriangle, CalendarDays, Clock3, Copy, Crosshair, History, KeyRound, MapPin, Navigation, PawPrint, Phone, Receipt } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { digitsPhone, formatISODate, formatUsPhone, money, phoneIssue, tagAddress, todayISO, totals } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { AREAS, DRYERS, TERMINATIONS } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
import { jobMetrics } from "@/lib/dvs/report";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Job, JobStage } from "@/lib/dvs/types";
import { DictateButton, TagEditor } from "../extras";
import { controlClass, Field, Section, Segment, SelectField, WhatsAppIcon } from "../ui";
import {
  addressIssues,
  brandByName,
  DRYER_BRANDS,
  duplicateClient,
  lastPricedVisit,
  MAX_ACCESS,
  MAX_BRAND,
  MAX_GATE,
  MAX_MODEL,
  previousVisits,
  recentAddresses,
  tidyName,
  townForZip,
} from "./logic";
import { CharCount, Note, useLang } from "./shared";

export function IntakePanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const patch = useDvs((state) => state.patch);
  const setTermination = useDvs((state) => state.setTermination);
  const loadSample = useDvs((state) => state.loadSample);
  const archive = useDvs((state) => state.archive);
  const appointments = useDvs((state) => state.appointments);
  const knownClients = useMemo(() => {
    const seen = new Set<string>();
    return latestJobs(archive).filter((item) => {
      const name = item.clientName.trim();
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }, [archive]);
  const recent = useMemo(() => recentAddresses(archive, appointments, job.clientAddress), [archive, appointments, job.clientAddress]);
  const duplicate = useMemo(() => duplicateClient(job, archive), [job, archive]);
  const phoneProblem = phoneIssue(job.clientPhone);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [addressTouched, setAddressTouched] = useState(false);
  const addrIssues = addressIssues(job.clientAddress);
  const zipTown = townForZip(job.clientAddress);
  const zipTownMissing = zipTown && !job.clientAddress.toLowerCase().includes(zipTown.split(",")[0].toLowerCase());
  const locale = lang === "he" ? "he-IL" : "en-US";
  const tmr = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const weekday = (() => {
    const [y, m, d] = job.serviceDate.split("-").map(Number);
    if (!y || !m || !d) return "";
    return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: "long" });
  })();

  return (
    <Section
      title={t(lang, "clientProfile")}
      action={
        <button
          type="button"
          className="min-h-11 px-1 text-sm font-semibold text-accent"
          onClick={() => {
            loadSample(
              lang === "he"
                ? "מומלץ ניקוי שנתי — מסלול ארוך בין קורות המרתף."
                : "Annual cleaning recommended — long duct run through the basement joists.",
            );
            toast.success(t(lang, "sampleLoaded"));
          }}
        >
          {t(lang, "sample")}
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Field label={t(lang, "clientName")}>
            <input
              className={controlClass}
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              placeholder={t(lang, "placeholderName")}
              list="dvs-known-clients"
              value={job.clientName}
              onChange={(event) => {
                const name = event.target.value;
                const known = knownClients.find((item) => item.clientName === name);
                // Picking a known client from the list fills the contact details once.
                if (known && !job.clientPhone.trim() && !job.clientAddress.trim()) {
                  patch({ clientName: name, clientPhone: known.clientPhone, clientAddress: known.clientAddress, ...(known.gateCode ? { gateCode: known.gateCode } : {}), ...(known.pets ? { pets: known.pets } : {}), ...(known.accessNotes ? { accessNotes: known.accessNotes } : {}) });
                  toast.success(L("Filled from {name}'s last visit", "מולא מהביקור האחרון של {name}", { name }));
                } else patch({ clientName: name });
              }}
              onBlur={() => {
                const tidy = tidyName(job.clientName);
                if (tidy !== job.clientName) patch({ clientName: tidy });
              }}
            />
            <datalist id="dvs-known-clients">
              {knownClients.map((item) => (
                <option key={item.id} value={item.clientName}>
                  {item.clientAddress}
                </option>
              ))}
            </datalist>
          </Field>
        </div>
        <div>
          <Field label={t(lang, "phone")}>
            <input
              className={cn(controlClass, "font-mono", phoneTouched && phoneProblem && "border-warn")}
              dir="ltr"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              enterKeyHint="next"
              aria-invalid={phoneTouched && phoneProblem ? true : undefined}
              placeholder={t(lang, "placeholderPhone")}
              value={job.clientPhone}
              onChange={(event) => patch({ clientPhone: event.target.value })}
              onBlur={() => {
                setPhoneTouched(true);
                const pretty = formatUsPhone(job.clientPhone);
                if (pretty !== job.clientPhone) patch({ clientPhone: pretty });
              }}
            />
          </Field>
          {phoneTouched && phoneProblem ? (
            <Note tone="warn">
              {phoneProblem === "short"
                ? L("That's fewer than 10 digits. Add the area code.", "פחות מ-10 ספרות. הוסף קידומת.")
                : phoneProblem === "long"
                  ? L("Too many digits for a US number. Add + for international.", "יותר מדי ספרות למספר אמריקאי. הוסף + למספר בינלאומי.")
                  : L("US area codes never start with 0 or 1.", "קידומת אמריקאית לא מתחילה ב-0 או 1.")}
            </Note>
          ) : null}
        </div>
        {duplicate ? (
          <div className="sm:col-span-2 rounded-lg border border-warn bg-warn-soft p-3 text-sm" role="status">
            <p className="flex items-start gap-2 font-semibold text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {duplicate.kind === "phone"
                ? L("This phone is saved under {name}.", "הטלפון הזה שמור על שם {name}.", { name: duplicate.other.clientName })
                : L("{name} is saved with a different phone: {phone}.", "{name} שמור עם טלפון אחר: {phone}.", { name: duplicate.other.clientName, phone: duplicate.other.clientPhone })}
            </p>
            <p className="mt-0.5 text-xs text-muted">{duplicate.other.clientAddress}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="min-h-10 rounded-lg border border-warn bg-surface px-3 text-xs font-bold text-fg"
                onClick={() => {
                  patch({ clientName: duplicate.other.clientName, clientPhone: duplicate.other.clientPhone, clientAddress: job.clientAddress || duplicate.other.clientAddress });
                  toast.success(L("Matched to the saved client", "הותאם ללקוח השמור"));
                }}
              >
                {L("Same person, use saved details", "אותו אדם, השתמש בפרטים השמורים")}
              </button>
            </div>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <Field label={t(lang, "address")}>
            <div className="relative">
              <input
                className={cn(controlClass, "pe-12")}
                autoComplete="street-address"
                enterKeyHint="next"
                placeholder={t(lang, "placeholderAddress")}
                value={job.clientAddress}
                onChange={(event) => patch({ clientAddress: event.target.value })}
                onBlur={() => {
                  setAddressTouched(true);
                  const tidy = job.clientAddress.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
                  if (tidy !== job.clientAddress) patch({ clientAddress: tidy });
                }}
              />
              {job.clientAddress.trim() ? (
                <button
                  type="button"
                  className="absolute end-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-md text-faint hover:text-fg"
                  aria-label={L("Copy address", "העתק כתובת")}
                  onClick={() => void copyText(job.clientAddress).then((ok) => toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail")))}
                >
                  <Copy className="size-4" />
                </button>
              ) : null}
            </div>
          </Field>
          {addressTouched && addrIssues.includes("number") ? (
            <Note tone="warn">{L("No house number yet. Add it so Maps lands on the right door.", "אין עדיין מספר בית. הוסף כדי שהניווט יגיע לדלת הנכונה.")}</Note>
          ) : null}
          {zipTownMissing ? (
            <button
              type="button"
              className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-accent bg-accent-soft px-3 text-xs font-bold text-accent"
              onClick={() => patch({ clientAddress: tagAddress(job.clientAddress.replace(/,?\s*\b\d{5}(?:-\d{4})?\b/, "").trim(), `${zipTown}${job.clientAddress.match(/\b\d{5}\b/) ? ` ${job.clientAddress.match(/\b\d{5}\b/)?.[0]}` : ""}`) })}
            >
              <MapPin className="size-3.5" /> {L("ZIP says {town}. Add it", "המיקוד מצביע על {town}. הוסף", { town: zipTown ?? "" })}
            </button>
          ) : addressTouched && addrIssues.includes("town") ? (
            <Note tone="info">{L("Add the town or ZIP, or tap an area below.", "הוסף עיר או מיקוד, או בחר אזור למטה.")}</Note>
          ) : null}
          {!job.clientAddress.trim() && recent.length > 0 ? (
            <div className="mt-2">
              <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-faint">
                <Clock3 className="size-3.5" /> {L("Recent addresses", "כתובות אחרונות")}
              </p>
              <div className="flex flex-wrap gap-2">
                {recent.map((item) => (
                  <button
                    key={item.address}
                    type="button"
                    className="press min-h-11 max-w-full min-w-0 truncate rounded-lg border border-line bg-surface-2 px-3 text-start text-sm"
                    onClick={() =>
                      patch({
                        clientAddress: item.address,
                        clientName: job.clientName || item.name,
                        clientPhone: job.clientPhone || item.phone,
                      })
                    }
                  >
                    <span className="font-semibold">{item.address}</span>
                    {item.name ? <span className="ms-1.5 text-xs text-faint">· {item.name}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="mt-2">
            <p className="mb-1.5 text-xs font-medium text-faint">{t(lang, "area")}</p>
            <div className="flex flex-wrap gap-2">
              {AREAS.map((area) => {
                const on = job.clientAddress.toLowerCase().includes(area.text.split(",")[0].toLowerCase());
                return (
                  <button
                    key={area.id}
                    type="button"
                    aria-pressed={on}
                    className={cn("press min-h-11 rounded-lg border px-3 text-sm font-semibold", on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-fg")}
                    onClick={() => patch({ clientAddress: tagAddress(job.clientAddress, area.text) })}
                  >
                    {lang === "he" ? area.he : area.en}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div>
          <Field label={t(lang, "serviceDate")}>
            <input
              type="date"
              className={controlClass}
              value={job.serviceDate}
              onChange={(event) => patch({ serviceDate: event.target.value || job.serviceDate })}
            />
          </Field>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {[
              { iso: todayISO(), label: L("Today", "היום") },
              { iso: tmr, label: L("Tomorrow", "מחר") },
            ].map((chip) => (
              <button
                key={chip.iso}
                type="button"
                aria-pressed={job.serviceDate === chip.iso}
                className={cn("press min-h-10 rounded-lg border px-3 text-xs font-bold", job.serviceDate === chip.iso ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted")}
                onClick={() => patch({ serviceDate: chip.iso })}
              >
                {chip.label}
              </button>
            ))}
            {weekday ? (
              <span className="inline-flex items-center gap-1 text-xs text-faint">
                <CalendarDays className="size-3.5" /> {weekday}
              </span>
            ) : null}
          </div>
        </div>
        <div className="hidden sm:block" />
        <SelectField label={t(lang, "termination")} value={job.termination} onChange={setTermination}>
          {TERMINATIONS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name[lang]}
            </option>
          ))}
        </SelectField>
        <SelectField label={t(lang, "dryer")} value={job.dryer} onChange={(dryer) => patch({ dryer })}>
          {DRYERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name[lang]}
            </option>
          ))}
        </SelectField>
        <DryerModel job={job} />
        <div className="sm:col-span-2">
          <div className="mb-1 flex items-center justify-end gap-2">
            <CharCount value={job.notes} max={1200} />
            <DictateButton onText={(text) => patch({ notes: `${useDvs.getState().job.notes.trim()} ${text}`.trim() })} />
          </div>
          <Field label={t(lang, "notes")}>
            <textarea
              rows={3}
              maxLength={1200}
              className={cn(controlClass, "h-auto py-3")}
              placeholder={t(lang, "placeholderNotes")}
              value={job.notes}
              onChange={(event) => patch({ notes: event.target.value })}
            />
          </Field>
        </div>
      </div>
      <AccessBlock job={job} />
      <IntakeExtras />
    </Section>
  );
}

/** Brand + model, with each brand's typical max vent length one tap away. */
function DryerModel({ job }: { job: Job }) {
  const L = useTx();
  const patch = useDvs((state) => state.patch);
  const brand = brandByName(job.dryerBrand);
  return (
    <div className="sm:col-span-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("Dryer brand", "יצרן המייבש")}>
          <input
            className={controlClass}
            list="dvs-dryer-brands"
            maxLength={MAX_BRAND}
            enterKeyHint="next"
            placeholder="Whirlpool"
            value={job.dryerBrand ?? ""}
            onChange={(event) => patch({ dryerBrand: event.target.value.slice(0, MAX_BRAND) })}
          />
          <datalist id="dvs-dryer-brands">
            {DRYER_BRANDS.map((item) => (
              <option key={item.id} value={item.name}>
                {L("max {n} ft", "עד {n} רגל", { n: item.maxFt })}
              </option>
            ))}
          </datalist>
        </Field>
        <Field label={L("Model no.", "מספר דגם")}>
          <input
            className={cn(controlClass, "font-mono uppercase")}
            dir="ltr"
            maxLength={MAX_MODEL}
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="next"
            placeholder="WED5000DW"
            value={job.dryerModel ?? ""}
            onChange={(event) => patch({ dryerModel: event.target.value.toUpperCase().slice(0, MAX_MODEL) })}
          />
        </Field>
      </div>
      {brand ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>
            {L("{brand} manuals typically allow up to {n} ft equivalent (4 in rigid). Check the label.", "במדריכים של {brand} מותר בדרך כלל עד {n} רגל שקולה (4 אינץ' קשיח). בדוק במדבקה.", {
              brand: brand.name,
              n: brand.maxFt,
            })}
          </span>
          {job.limitFt !== brand.maxFt ? (
            <button
              type="button"
              className="min-h-10 rounded-lg border border-accent px-3 font-bold text-accent"
              onClick={() => {
                patch({ limitFt: brand.maxFt });
                toast.success(L("Duct limit set to {n} ft", "מגבלת התעלה נקבעה ל-{n} רגל", { n: brand.maxFt }));
              }}
            >
              {L("Use {n} ft as the limit", "השתמש ב-{n} רגל כמגבלה", { n: brand.maxFt })}
            </button>
          ) : (
            <span className="font-semibold text-ok">✓ {L("Limit set", "המגבלה נקבעה")}</span>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Gate code, pets and how to get in: internal only, never printed for the customer. */
function AccessBlock({ job }: { job: Job }) {
  const L = useTx();
  const patch = useDvs((state) => state.patch);
  const filled = [job.gateCode, job.pets, job.accessNotes].filter((v) => v?.trim()).length;
  const [open, setOpen] = useState(filled > 0);
  return (
    <div className="mt-4 rounded-xl border border-line bg-bg">
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-3 text-start"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="size-4 text-accent" />
          {L("Access, gate code and pets", "גישה, קוד שער וחיות")}
          {filled ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent">{filled}</span> : null}
        </span>
        <span className="text-xs text-faint">{open ? L("Hide", "הסתר") : L("Show", "הצג")}</span>
      </button>
      {!open && filled ? (
        <p className="-mt-1 px-3 pb-3 text-xs text-muted">
          {[job.gateCode?.trim() && `${L("Code", "קוד")} ${job.gateCode.trim()}`, job.pets?.trim(), job.accessNotes?.trim()].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {open ? (
        <div className="grid gap-3 border-t border-line p-3 sm:grid-cols-2">
          <Field label={L("Gate / door code", "קוד שער / דלת")}>
            <input
              className={cn(controlClass, "font-mono")}
              dir="ltr"
              maxLength={MAX_GATE}
              autoComplete="off"
              spellCheck={false}
              placeholder="#1234"
              value={job.gateCode ?? ""}
              onChange={(event) => patch({ gateCode: event.target.value.slice(0, MAX_GATE) })}
            />
          </Field>
          <Field label={L("Pets", "חיות מחמד")}>
            <div className="relative">
              <PawPrint className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                className={cn(controlClass, "ps-9")}
                maxLength={60}
                placeholder={L("Dog in the yard", "כלב בחצר")}
                value={job.pets ?? ""}
                onChange={(event) => patch({ pets: event.target.value })}
              />
            </div>
          </Field>
          <div className="flex flex-wrap gap-1.5 sm:col-span-2">
            {[
              { en: "Dog", he: "כלב" },
              { en: "Cat", he: "חתול" },
              { en: "Keep door closed", he: "לשמור דלת סגורה" },
            ].map((chip) => (
              <button
                key={chip.en}
                type="button"
                className="press min-h-10 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold"
                onClick={() => {
                  const word = L(chip.en, chip.he);
                  const current = (job.pets ?? "").trim();
                  if (current.toLowerCase().includes(word.toLowerCase())) return;
                  patch({ pets: current ? `${current}, ${word}` : word });
                }}
              >
                + {L(chip.en, chip.he)}
              </button>
            ))}
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-end justify-between gap-2">
              <span className="mb-1.5 block text-sm font-medium text-muted">{L("How to get in", "איך נכנסים")}</span>
              <CharCount value={job.accessNotes ?? ""} max={MAX_ACCESS} />
            </div>
            <textarea
              rows={2}
              maxLength={MAX_ACCESS}
              aria-label={L("How to get in", "איך נכנסים")}
              className={cn(controlClass, "h-auto py-2.5")}
              placeholder={L("Side door, basement. Park in the driveway. Ask for the super.", "דלת צד, מרתף. חניה בשביל. לבקש את אב הבית.")}
              value={job.accessNotes ?? ""}
              onChange={(event) => patch({ accessNotes: event.target.value })}
            />
          </div>
          <p className="text-xs text-faint sm:col-span-2">{L("Only on your copy and the Housecall note. Never on the customer's report.", "רק בעותק שלך ובהערת Housecall. לעולם לא בדו״ח ללקוח.")}</p>
        </div>
      ) : null}
    </div>
  );
}

const STAGES: { id: JobStage; en: string; he: string }[] = [
  { id: "lead", en: "Lead", he: "פנייה" },
  { id: "scheduled", en: "Scheduled", he: "מתוזמן" },
  { id: "onsite", en: "On site", he: "בשטח" },
  { id: "done", en: "Done", he: "בוצע" },
  { id: "closed", en: "Closed", he: "סגור" },
];

const COMMON_TAGS = ["vip", "landlord", "repeat", "referral", "commercial", "pets", "parking", "upsell"];

function IntakeExtras() {
  const L = useTx();
  const lang = useLang();
  const job = useDvs((state) => state.job);
  const patch = useDvs((state) => state.patch);
  const setStage = useDvs((state) => state.setStage);
  const toggleTag = useDvs((state) => state.toggleTag);
  const archive = useDvs((state) => state.archive);
  const previous = useMemo(() => previousVisits(job, archive), [job, archive]);
  const last = previous[0];
  const priced = useMemo(() => lastPricedVisit(job, archive), [job, archive]);
  const tagPool = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of archive) for (const tag of entry.job.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const used = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
    return [...new Set([...used, ...COMMON_TAGS])];
  }, [archive]);
  const phone = job.clientPhone.trim();
  const address = job.clientAddress.trim();
  const link = "press flex h-12 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-semibold";

  function pinGps() {
    if (!navigator.geolocation) return void toast.error(L("No GPS on this device", "אין GPS במכשיר"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        patch({ gps: { lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6 } });
        toast.success(L("Location pinned to this job", "המיקום נשמר לעבודה"));
      },
      () => toast.error(L("Location unavailable", "המיקום לא זמין")),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      {last ? (
        <div className="rounded-xl border border-accent bg-accent-soft p-3">
          <div className="flex items-start gap-3">
            <History className="mt-0.5 size-5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">
                {L("Returning client · {n} earlier visits", "לקוח חוזר · {n} ביקורים קודמים", { n: previous.length })}
              </p>
              <p className="text-xs text-muted">
                {L("Last visit", "ביקור אחרון")}: {formatISODate(last.serviceDate, lang === "he" ? "he-IL" : "en-US")} · {last.id} ·{" "}
                {Math.round(jobMetrics(last).afterCfm)} CFM · {money(totals(last).total)}
              </p>
              {last.notes.trim() ? <p className="mt-1 line-clamp-2 text-xs text-fg">“{last.notes.trim()}”</p> : null}
              {last.gateCode || last.pets || last.accessNotes ? (
                <p className="mt-1 text-xs text-muted">
                  {[last.gateCode && `${L("Code", "קוד")} ${last.gateCode}`, last.pets, last.accessNotes].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="press min-h-10 rounded-lg bg-accent px-3 text-xs font-bold text-ink"
              onClick={() => {
                patch({
                  termination: last.termination,
                  dryer: last.dryer,
                  ductFeet: last.ductFeet,
                  elbows90: last.elbows90,
                  elbows45: last.elbows45,
                  limitFt: last.limitFt,
                  clientName: job.clientName || last.clientName,
                  clientPhone: job.clientPhone || last.clientPhone,
                  clientAddress: job.clientAddress || last.clientAddress,
                  tags: [...new Set([...job.tags, ...last.tags, "repeat"])],
                  dryerBrand: job.dryerBrand || last.dryerBrand,
                  dryerModel: job.dryerModel || last.dryerModel,
                  gateCode: job.gateCode || last.gateCode,
                  pets: job.pets || last.pets,
                  accessNotes: job.accessNotes || last.accessNotes,
                  customerLang: job.customerLang ?? last.customerLang,
                });
                if (last.customerLang) useDvs.getState().setReportLang(last.customerLang);
                toast.success(L("Filled from the last visit", "מולא מהביקור הקודם"));
              }}
            >
              {L("Reuse system details", "השתמש בפרטי המערכת")}
            </button>
            {priced ? (
              <button
                type="button"
                className="press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-accent bg-surface px-3 text-xs font-bold text-accent"
                onClick={() => {
                  patch(samePriceAs(priced.job));
                  toast.success(L("Price set like last time: {total}", "המחיר הוגדר כמו בפעם הקודמת: {total}", { total: money(priced.total) }));
                }}
              >
                <Receipt className="size-3.5" />
                {L("Same price as last time ({total})", "אותו מחיר כמו בפעם הקודמת ({total})", { total: money(priced.total) })}
              </button>
            ) : null}
            {last.airAfter > 0 ? (
              <span className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface px-3 text-xs text-muted">
                {L("Last before → after", "פעם קודמת לפני ← אחרי")}: {last.airBefore} → {last.airAfter} {last.unit}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <a className={cn(link, !phone && "pointer-events-none opacity-40")} aria-disabled={!phone} href={phone ? `tel:${digitsPhone(phone)}` : undefined}>
          <Phone className="size-4" /> {t(lang, "call")}
        </a>
        <a className={cn(link, !phone && "pointer-events-none opacity-40")} aria-disabled={!phone} href={phone ? whatsappUrl(phone, "") : undefined} target="_blank" rel="noreferrer">
          <WhatsAppIcon className="size-4" /> {t(lang, "whatsapp")}
        </a>
        <a
          className={cn(link, !address && "pointer-events-none opacity-40")}
          aria-disabled={!address}
          href={address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}` : undefined}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation className="size-4" /> {L("Maps", "מפות")}
        </a>
        <a
          className={cn(link, !address && "pointer-events-none opacity-40")}
          aria-disabled={!address}
          href={address ? `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes` : undefined}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin className="size-4" /> Waze
        </a>
        <button type="button" className={cn(link, "col-span-2 sm:col-span-1", job.gps && "border-ok text-ok")} onClick={pinGps}>
          <Crosshair className="size-4" /> {job.gps ? L("GPS pinned", "GPS נשמר") : L("Pin GPS", "שמור GPS")}
        </button>
      </div>
      {!phone && !address ? <p className="-mt-2 text-xs text-faint">{L("Add a phone or address to call, message or navigate.", "הוסף טלפון או כתובת כדי להתקשר, לשלוח הודעה או לנווט.")}</p> : null}
      {job.gps ? (
        <p className="-mt-2 font-mono text-xs text-faint" dir="ltr">
          <a className="underline decoration-dotted" href={`https://www.google.com/maps?q=${job.gps.lat},${job.gps.lng}`} target="_blank" rel="noreferrer">
            {job.gps.lat}, {job.gps.lng}
          </a>
        </p>
      ) : null}

      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Pipeline stage", "שלב בתהליך")}</p>
        <Segment label={L("Pipeline stage", "שלב בתהליך")} value={job.stage} onChange={setStage} options={STAGES.map((stage) => ({ id: stage.id, label: lang === "he" ? stage.he : stage.en }))} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Tags", "תגיות")}</p>
        <TagEditor tags={job.tags} onToggle={toggleTag} suggestions={tagPool} />
      </div>
    </div>
  );
}

/** The pricing fields of an earlier job, ready to patch onto this one (custom lines get fresh ids). */
export function samePriceAs(source: Job): Partial<Job> {
  return {
    catalogOn: [...source.catalogOn],
    priceOverrides: { ...source.priceOverrides },
    customItems: source.customItems.map((item, i) => ({ ...item, id: `cx-${Date.now().toString(36)}${i}` })),
    discount: source.discount,
    discountMode: source.discountMode,
    autoPrice: false,
  };
}
