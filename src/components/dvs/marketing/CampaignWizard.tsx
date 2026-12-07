import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Send, Tag, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  MESSAGE_VARS,
  PRESETS,
  TAG_PREFIX,
  assignVariants,
  fillMessage,
  forChannel,
  newCampaign,
  personVars,
  presetById,
  recipientFrom,
  seasonalPreset,
  segmentById,
  smsInfo,
  unfilled,
  type PresetId,
} from "@/lib/dvs/campaigns";
import { formatISODate } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { CampaignChannel, ReportLang } from "@/lib/dvs/types";
import { Badge, Btn, EmptyState, Field, Segment, Sheet, controlClass } from "../ui";
import { CHANNELS, ChannelIcon, MESSAGE_LANGS, channelLabel } from "./labels";
import { useMarketingUi } from "./state";
import { useAudience } from "./useAudience";

type Step = 0 | 1 | 2 | 3;

export function CampaignWizard() {
  const wizard = useMarketingUi((s) => s.wizard);
  if (!wizard) return null;
  return <WizardBody key={wizard.nonce} initialSegment={wizard.segment} initialPreset={wizard.preset ?? null} />;
}

function WizardBody({ initialSegment, initialPreset }: { initialSegment: string | null; initialPreset: string | null }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const uiLang = settings.uiLang;
  const upsert = useDvs((s) => s.upsert);
  const close = useMarketingUi((s) => s.closeWizard);
  const openQueue = useMarketingUi((s) => s.openQueue);
  const audience = useAudience();

  const firstPreset = (segmentId: string | null): PresetId => {
    if (!segmentId || segmentId === "everyone" || segmentId.startsWith(TAG_PREFIX)) return seasonalPreset();
    return segmentById(audience, segmentId, uiLang)?.preset ?? seasonalPreset();
  };
  const startLang: ReportLang = uiLang === "he" ? "he" : "en";
  const startPreset = presetById(initialPreset ?? undefined) ?? presetById(firstPreset(initialSegment))!;

  const [step, setStep] = useState<Step>(initialSegment ? 1 : 0);
  const [segmentId, setSegmentId] = useState<string>(initialSegment ?? "due");
  const [tagPick, setTagPick] = useState("");
  const [channel, setChannel] = useState<CampaignChannel>("whatsapp");
  const [lang, setLang] = useState<ReportLang>(startLang);
  const [presetId, setPresetId] = useState<PresetId>(startPreset.id);
  const [message, setMessage] = useState(startPreset.body[startLang]);
  const [subject, setSubject] = useState(startPreset.subject[startLang]);
  const [name, setName] = useState(startPreset.label[uiLang === "he" ? "he" : "en"]);
  const [sample, setSample] = useState(0);
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [abOn, setAbOn] = useState(false);
  const [messageB, setMessageB] = useState("");

  const segment = useMemo(() => segmentById(audience, segmentId, uiLang), [audience, segmentId, uiLang]);
  const reachable = useMemo(() => (segment ? forChannel(segment.people, channel) : []), [segment, channel]);
  const chosen = reachable.filter((p) => !excluded.has(p.key));
  const samplePerson = reachable.length ? reachable[sample % reachable.length] : null;
  const preview = fillMessage(
    message,
    personVars(samplePerson ?? { name: uiLang === "he" ? "דנה כהן" : "Maria Russo", lastVisit: "" }, settings, lang),
  );
  const missing = unfilled(preview);
  const sms = smsInfo(preview);

  const applyPreset = (id: PresetId, nextLang = lang) => {
    const preset = presetById(id);
    if (!preset) return;
    setPresetId(id);
    setMessage(preset.body[nextLang]);
    setSubject(preset.subject[nextLang]);
    setName(preset.label[uiLang === "he" ? "he" : "en"]);
    setAbOn(false);
    setMessageB("");
  };

  const pickSegment = (id: string) => {
    setSegmentId(id);
    setExcluded(new Set());
    setSample(0);
    applyPreset(firstPreset(id));
    setStep(1);
  };

  const insertVar = (key: string) => setMessage((m) => `${m}${m.endsWith(" ") || !m ? "" : " "}{${key}}`);

  const useB = abOn && messageB.trim().length > 0 && messageB.trim() !== message.trim();
  const previewB = fillMessage(
    messageB,
    personVars(samplePerson ?? { name: uiLang === "he" ? "דנה כהן" : "Maria Russo", lastVisit: "" }, settings, lang),
  );

  const create = (startNow: boolean) => {
    if (!segment || chosen.length === 0) return;
    const campaign = newCampaign({
      name: name.trim() || segment.label,
      segment: segment.id,
      channel,
      message,
      subject: channel === "email" ? subject : undefined,
      lang,
      presetId,
      messageB: useB ? messageB : undefined,
      recipients: useB ? assignVariants(chosen.map((p) => recipientFrom(p, settings, lang))) : chosen.map((p) => recipientFrom(p, settings, lang)),
    });
    upsert("campaigns", campaign);
    toast.success(L("Campaign ready: {n} people", "הקמפיין מוכן: {n} אנשים", { n: chosen.length }));
    if (startNow) openQueue(campaign.id);
    else close();
  };

  const steps = [L("Audience", "קהל"), L("Channel", "ערוץ"), L("Message", "הודעה"), L("Review", "סיכום")];
  const Back = uiLang === "he" ? ArrowRight : ArrowLeft;
  const Next = uiLang === "he" ? ArrowLeft : ArrowRight;

  const footer = (
    <div className="flex items-center justify-between gap-2 pb-3">
      {step > 0 ? (
        <Btn onClick={() => setStep((s) => (s - 1) as Step)}>
          <Back className="size-4" />
          {L("Back", "חזרה")}
        </Btn>
      ) : (
        <span />
      )}
      {step === 0 ? null : step < 3 ? (
        <Btn tone="accent" disabled={reachable.length === 0 || (step === 2 && !message.trim())} onClick={() => setStep((s) => (s + 1) as Step)}>
          {L("Next", "הבא")}
          <Next className="size-4" />
        </Btn>
      ) : (
        <div className="flex gap-2">
          <Btn onClick={() => create(false)} disabled={chosen.length === 0}>
            {L("Save", "שמור")}
          </Btn>
          <Btn tone="accent" onClick={() => create(true)} disabled={chosen.length === 0}>
            <Send className="size-4" />
            {L("Start sending", "התחל לשלוח")}
          </Btn>
        </div>
      )}
    </div>
  );

  return (
    <Sheet open onClose={close} title={L("New campaign", "קמפיין חדש")} footer={footer} wide>
      <ol className="mb-4 flex gap-1" aria-label={L("Steps", "שלבים")}>
        {steps.map((label, i) => (
          <li key={label} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={i > step}
              onClick={() => setStep(i as Step)}
              className={cn(
                "w-full truncate rounded-md border-b-2 pb-1 text-center text-xs font-bold",
                i === step ? "border-accent text-fg" : i < step ? "border-ok text-muted" : "border-line text-faint",
              )}
            >
              {i + 1}. {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="space-y-3">
          <ul className="grid gap-2 sm:grid-cols-2">
            {audience.segments.map((s) => (
              <li key={s.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => pickSegment(s.id)}
                  className={cn(
                    "flex h-full w-full items-start gap-3 rounded-xl border bg-surface-2 p-3 text-start transition-colors hover:border-accent",
                    segmentId === s.id ? "border-accent" : "border-line",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{s.label}</span>
                    <span className="block text-xs text-muted">{s.description}</span>
                  </span>
                  <Badge tone={s.count ? "accent" : "plain"}>{s.count}</Badge>
                </button>
              </li>
            ))}
          </ul>
          {audience.tags.length ? (
            <div className="rounded-xl border border-line bg-surface-2 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                <Tag className="size-4" />
                {L("By tag", "לפי תגית")}
              </p>
              <div className="flex gap-2">
                <select className={cn(controlClass, "min-w-0 flex-1")} value={tagPick} onChange={(e) => setTagPick(e.target.value)} aria-label={L("Tag", "תגית")}>
                  <option value="">{L("Choose a tag", "בחר תגית")}</option>
                  {audience.tags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <Btn tone="accent" disabled={!tagPick} onClick={() => pickSegment(`${TAG_PREFIX}${tagPick}`)}>
                  {L("Use", "בחר")}
                </Btn>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 1 && segment ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            <span className="font-bold text-fg">{segment.label}</span> · {L("{n} people", "{n} אנשים", { n: segment.count })}
          </p>
          <div className="grid gap-2">
            {CHANNELS.map((c) => {
              const n = forChannel(segment.people, c).length;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setChannel(c);
                    setExcluded(new Set());
                    setSample(0);
                  }}
                  aria-pressed={channel === c}
                  className={cn(
                    "flex min-h-14 items-center gap-3 rounded-xl border px-3 text-start transition-colors",
                    channel === c ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
                  )}
                >
                  <ChannelIcon channel={c} className="size-5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{channelLabel(uiLang, c)}</span>
                    <span className="block text-xs text-muted">
                      {c === "email"
                        ? L("Only people with an email in their notes", "רק מי שיש לו אימייל בהערות")
                        : L("Opens the app with the message filled in", "פותח את האפליקציה עם ההודעה מוכנה")}
                    </span>
                  </span>
                  <Badge tone={n ? "accent" : "plain"}>{L("{n} reachable", "{n} זמינים", { n })}</Badge>
                </button>
              );
            })}
          </div>
          {reachable.length === 0 ? (
            <p className="text-sm text-warn">{L("Nobody in this audience can be reached this way.", "אף אחד בקהל הזה לא זמין בערוץ הזה.")}</p>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">{L("Start from", "להתחיל מ")}</p>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  aria-pressed={presetId === p.id}
                  className={cn(
                    "min-h-9 rounded-lg border px-2.5 text-xs font-semibold",
                    presetId === p.id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {p.label[uiLang === "he" ? "he" : "en"]}
                </button>
              ))}
            </div>
          </div>
          <Segment
            label={L("Message language", "שפת ההודעה")}
            value={lang}
            options={MESSAGE_LANGS}
            onChange={(next) => {
              setLang(next);
              applyPreset(presetId, next);
            }}
          />
          <Field label={L("Campaign name", "שם הקמפיין")}>
            <input className={controlClass} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {channel === "email" ? (
            <Field label={L("Subject", "נושא")}>
              <input className={controlClass} value={subject} onChange={(e) => setSubject(e.target.value)} dir={lang === "he" ? "rtl" : "ltr"} />
            </Field>
          ) : null}
          <Field label={L("Message", "הודעה")}>
            <textarea
              className={cn(controlClass, "h-36 resize-y py-2 leading-relaxed")}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              dir={lang === "he" ? "rtl" : "ltr"}
            />
          </Field>
          <div className="flex flex-wrap gap-1.5" aria-label={L("Insert a variable", "הוסף משתנה")}>
            {MESSAGE_VARS.map((v) => (
              <button key={v} type="button" onClick={() => insertVar(v)} className="min-h-8 rounded-md border border-line bg-surface-2 px-2 font-mono text-xs" dir="ltr">
                {`{${v}}`}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-dashed border-line p-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-accent"
                checked={abOn}
                onChange={(e) => {
                  setAbOn(e.target.checked);
                  if (e.target.checked && !messageB.trim()) setMessageB(message);
                }}
              />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{L("A/B test a second message", "בדיקת A/B עם הודעה שנייה")}</span>
                <span className="block text-xs text-muted">
                  {L("Every other person gets version B. Results show which one booked more jobs.", "כל אדם שני מקבל את גרסה B. התוצאות יראו איזו הביאה יותר עבודות.")}
                </span>
              </span>
            </label>
            {abOn ? (
              <div className="mt-2 space-y-2">
                <Field label={L("Message B", "הודעה B")}>
                  <textarea
                    className={cn(controlClass, "h-28 resize-y py-2 leading-relaxed")}
                    value={messageB}
                    onChange={(e) => setMessageB(e.target.value)}
                    dir={lang === "he" ? "rtl" : "ltr"}
                  />
                </Field>
                {messageB.trim() && messageB.trim() !== message.trim() ? (
                  <p className="rounded-lg bg-surface-2 p-2 text-xs leading-relaxed break-words whitespace-pre-wrap text-muted" dir={lang === "he" ? "rtl" : "ltr"}>
                    <span className="font-bold text-fg">B · </span>
                    {previewB}
                  </p>
                ) : (
                  <p className="text-xs font-semibold text-warn">{L("Change version B so the two differ.", "שנו את גרסה B כך שתהיה שונה.")}</p>
                )}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs font-bold tracking-widest text-faint uppercase">
                {L("Preview", "תצוגה מקדימה")}
                {samplePerson ? ` · ${samplePerson.name || samplePerson.phone}` : ""}
              </p>
              {reachable.length > 1 ? (
                <div className="flex shrink-0 gap-1" dir="ltr">
                  <button type="button" className="grid size-8 place-items-center rounded-md border border-line" onClick={() => setSample((n) => (n - 1 + reachable.length) % reachable.length)} aria-label={L("Previous person", "הקודם")}>
                    <ChevronLeft className="size-4" />
                  </button>
                  <button type="button" className="grid size-8 place-items-center rounded-md border border-line" onClick={() => setSample((n) => n + 1)} aria-label={L("Next person", "הבא")}>
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              ) : null}
            </div>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap" dir={lang === "he" ? "rtl" : "ltr"}>
              {preview}
            </p>
            <p className="mt-2 text-xs text-muted" dir="auto">
              {L("{c} characters", "{c} תווים", { c: sms.chars })}
              {channel === "sms"
                ? ` · ${L("{n} SMS segments", "{n} מקטעי SMS", { n: sms.segments })}${sms.unicode ? ` (${L("Unicode", "יוניקוד")})` : ""}`
                : ""}
            </p>
            {missing.length ? (
              <p className="mt-1 text-xs font-semibold text-warn">
                {L("Not filled: {list}. Add them in Settings or remove them.", "לא מולא: {list}. הוסף בהגדרות או מחק מההודעה.", {
                  list: missing.map((m) => `{${m}}`).join(" "),
                })}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <AudienceStep
          people={reachable}
          excluded={excluded}
          setExcluded={setExcluded}
          channel={channel}
          summary={
            L("{n} of {total} selected", "{n} מתוך {total} נבחרו", { n: chosen.length, total: reachable.length }) +
            (useB ? ` · ${L("A: {a}, B: {b}", "A: {a}, B: {b}", { a: Math.ceil(chosen.length / 2), b: Math.floor(chosen.length / 2) })}` : "")
          }
        />
      ) : null}
    </Sheet>
  );
}

function AudienceStep({
  people,
  excluded,
  setExcluded,
  channel,
  summary,
}: {
  people: ReturnType<typeof forChannel>;
  excluded: Set<string>;
  setExcluded: (next: Set<string>) => void;
  channel: CampaignChannel;
  summary: string;
}) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const toggle = (key: string) => {
    const next = new Set(excluded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExcluded(next);
  };
  if (people.length === 0) return <EmptyState icon={<Users className="size-8" />} title={L("Nobody to message", "אין למי לשלוח")} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{summary}</p>
        <div className="flex gap-2">
          <Btn size="sm" onClick={() => setExcluded(new Set())}>
            {L("All", "הכל")}
          </Btn>
          <Btn size="sm" onClick={() => setExcluded(new Set(people.map((p) => p.key)))}>
            {L("None", "אף אחד")}
          </Btn>
        </div>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {people.map((p) => {
          const on = !excluded.has(p.key);
          return (
            <li key={p.key}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={on} onChange={() => toggle(p.key)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.name || L("No name", "ללא שם")}</span>
                  <span className="block truncate text-xs text-muted">
                    <span dir="ltr">{channel === "email" ? p.email : p.phone}</span>
                    {p.lastVisit ? ` · ${L("last {date}", "אחרון {date}", { date: formatISODate(p.lastVisit, locale) })}` : ""}
                    {p.source === "lead" ? ` · ${L("lead", "ליד")}` : p.source === "plan" ? ` · ${L("plan", "תוכנית")}` : ""}
                  </span>
                </span>
                {on ? <Check className="size-4 shrink-0 text-ok" /> : null}
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-faint">
        {L(
          "People on the opt-out list are already left out. Nothing is sent until you tap through the queue.",
          "מי שברשימת ההסרה כבר לא כלול. שום דבר לא נשלח עד שתעבור על התור.",
        )}
      </p>
    </div>
  );
}
