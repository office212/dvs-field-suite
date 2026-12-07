import {
  BarChart3,
  Check,
  Copy,
  DoorOpen,
  ExternalLink,
  Gift,
  Home as HomeIcon,
  Image as ImageIcon,
  MessageSquare,
  Newspaper,
  Plus,
  Printer,
  Share2,
  Star,
  Trash2,
  Undo2,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { logoSrc } from "@/lib/dvs/brand";
import { hasRealReadings } from "@/lib/dvs/analytics";
import { daysBetweenISO, formatISODate, gainPct, money, toCfm, todayISO, totals, uid } from "@/lib/dvs/calc";
import {
  GBP_MAX,
  beforeAfterCaption,
  campaignTable,
  googlePost,
  makeReferralCode,
  neighborNote,
  referralRedemptions,
  referralShareText,
  reviewAskText,
  reviewCandidates,
  reviewStats,
  streetOf,
  type CaptionStyle,
  type PostTopic,
} from "@/lib/dvs/campaigns";
import { copyText, shareText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job, ReferralCode, ReportLang } from "@/lib/dvs/types";
import { QrCode } from "../extras";
import { Badge, Btn, EmptyState, Field, Segment, Sheet, StatCard, WhatsAppIcon, controlClass } from "../ui";
import { MESSAGE_LANGS } from "./labels";
import { PrintOverlay } from "./PrintOverlay";
import { useMarketingUi } from "./state";
import { useJobs } from "./useAudience";

/** Every growth tool sheet; mounted once by the Marketing screen. */
export function GrowthTools() {
  const tool = useMarketingUi((s) => s.tool);
  const setTool = useMarketingUi((s) => s.setTool);
  const close = () => setTool(null);
  if (tool === "reviews") return <ReviewsSheet onClose={close} />;
  if (tool === "referrals") return <ReferralsSheet onClose={close} />;
  if (tool === "gbp") return <GbpSheet onClose={close} />;
  if (tool === "caption") return <CaptionSheet onClose={close} />;
  if (tool === "flyer") return <FlyerPrint onClose={close} />;
  if (tool === "neighbors") return <NeighborPrint onClose={close} />;
  if (tool === "results") return <ResultsSheet onClose={close} />;
  return null;
}

function useCopy() {
  const L = useTx();
  return async (text: string) => {
    const ok = await copyText(text);
    if (ok) toast.success(L("Copied", "הועתק"));
    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
  };
}

/** QR scanners only open a link when it has a scheme: "site.com" → "https://site.com". */
function qrUrl(link: string) {
  const t = link.trim();
  if (!t) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

function startLang(uiLang: string): ReportLang {
  return uiLang === "he" ? "he" : "en";
}

/* ------------------------------------------------------------------ */
/* Review requests                                                     */
/* ------------------------------------------------------------------ */

type ReviewFilter = "waiting" | "asked" | "all";

function ReviewsSheet({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const patchArchived = useDvs((s) => s.patchArchived);
  const locale = localeOf(settings.uiLang);
  const jobs = useJobs();
  const today = todayISO();
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));
  const [filter, setFilter] = useState<ReviewFilter>("waiting");
  const [via, setVia] = useState<"whatsapp" | "sms">("whatsapp");
  const copy = useCopy();
  const list = useMemo(() => reviewCandidates(jobs, today), [jobs, today]);
  const stats = useMemo(() => reviewStats(jobs, today), [jobs, today]);
  const shown = list.filter((j) => (filter === "all" ? true : filter === "asked" ? Boolean(j.reviewAskedAt) : !j.reviewAskedAt));
  const noLink = !settings.reviewLink.trim();

  const mark = (job: Job, asked: boolean) => {
    patchArchived(job.id, { reviewAskedAt: asked ? new Date().toISOString() : null });
    if (asked)
      toast.success(L("Marked asked: {name}", "סומן שנשאל: {name}", { name: job.clientName || job.id }), {
        action: { label: L("Undo", "בטל"), onClick: () => patchArchived(job.id, { reviewAskedAt: null }) },
      });
  };

  return (
    <Sheet open onClose={onClose} title={L("Review requests", "בקשות ביקורת")} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <StatCard label={L("Asked", "נשאלו")} value={stats.asked} tone={stats.asked ? "ok" : "plain"} />
          <StatCard label={L("Waiting", "ממתינים")} value={stats.waiting} tone={stats.waiting ? "warn" : "plain"} />
          <StatCard label={L("Ask rate", "שיעור בקשה")} value={`${stats.rate}%`} hint={L("last 120 days", "120 ימים אחרונים")} />
        </div>
        {noLink ? (
          <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
            {L("Add your Google review link in Settings so the message has somewhere to send people.", "הוסיפו קישור לביקורות גוגל בהגדרות כדי שלהודעה יהיה לאן לשלוח.")}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-muted" dir="ltr">
              {settings.reviewLink}
            </span>
            <Btn size="sm" onClick={() => void copy(settings.reviewLink)}>
              <Copy className="size-3.5" />
              {L("Copy link", "העתק קישור")}
            </Btn>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segment
            label={L("Show", "הצג")}
            value={filter}
            onChange={setFilter}
            options={[
              { id: "waiting", label: `${L("Not asked", "לא נשאלו")} ${stats.waiting}` },
              { id: "asked", label: `${L("Asked", "נשאלו")} ${stats.asked}` },
              { id: "all", label: L("All", "הכל") },
            ]}
          />
          <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
          <Segment
            label={L("Send by", "לשלוח ב")}
            value={via}
            onChange={setVia}
            options={[
              { id: "whatsapp", label: "WhatsApp" },
              { id: "sms", label: L("Text", "SMS") },
            ]}
          />
        </div>
        {shown.length === 0 ? (
          <EmptyState
            icon={<Star className="size-8" />}
            title={filter === "waiting" ? L("Everyone's been asked", "כולם כבר נשאלו") : L("Nothing here", "אין כאן כלום")}
            body={L("Jobs from the last 120 days with a phone number show up here.", "עבודות מ-120 הימים האחרונים עם מספר טלפון מופיעות כאן.")}
          />
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {shown.slice(0, 60).map((job) => {
              const age = daysBetweenISO(job.serviceDate, today);
              return (
                <li key={job.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{job.clientName || job.clientPhone}</span>
                    <span className="block text-xs text-muted">
                      {formatISODate(job.serviceDate, locale)} · {age === 0 ? L("today", "היום") : L("{n}d ago", "לפני {n} ימים", { n: age })}
                      {job.reviewAskedAt ? ` · ${L("asked {date}", "נשאל {date}", { date: formatISODate(job.reviewAskedAt.slice(0, 10), locale) })}` : ""}
                    </span>
                  </span>
                  {job.reviewAskedAt ? (
                    <>
                      <Badge tone="ok" dot>
                        {L("Asked", "נשאל")}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => mark(job, false)}
                        className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
                        aria-label={L("Mark not asked", "סמן כלא נשאל")}
                        title={L("Mark not asked", "סמן כלא נשאל")}
                      >
                        <Undo2 className="size-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <Btn size="sm" tone="ghost" onClick={() => mark(job, true)}>
                        <Check className="size-3.5" />
                        {L("Mark asked", "סמן נשאל")}
                      </Btn>
                      <a
                        href={via === "sms" ? smsUrl(job.clientPhone, reviewAskText(job, settings, lang)) : whatsappUrl(job.clientPhone, reviewAskText(job, settings, lang))}
                        target={via === "sms" ? undefined : "_blank"}
                        rel="noopener noreferrer"
                        onClick={() => mark(job, true)}
                        className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-ok/40 bg-ok-soft px-3 text-xs font-bold text-ok"
                      >
                        {via === "sms" ? <MessageSquare className="size-4" /> : <WhatsAppIcon className="size-4" />}
                        {L("Ask", "בקש")}
                      </a>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-faint">
          {L(
            "Best time to ask is the same day, while the clean vent is fresh. Tapping Ask opens WhatsApp or Messages and marks the job as asked.",
            "הזמן הכי טוב לבקש הוא באותו יום, כשהניקוי עוד טרי. לחיצה על 'בקש' פותחת WhatsApp או הודעות ומסמנת את העבודה כנשאלה.",
          )}
        </p>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Referral program                                                    */
/* ------------------------------------------------------------------ */

function ReferralsSheet({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const patchSettings = useDvs((s) => s.patchSettings);
  const leads = useDvs((s) => s.leads);
  const jobs = useJobs();
  const copy = useCopy();
  const codes = useMemo(() => settings.referrals ?? [], [settings.referrals]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [reward, setReward] = useState(settings.uiLang === "he" ? "20$ הנחה על הניקוי הבא" : "$20 off your next cleaning");
  const [offer, setOffer] = useState(settings.uiLang === "he" ? "15$ הנחה" : "$15 off");
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));

  const clients = useMemo(() => {
    const seen = new Map<string, Job>();
    for (const j of jobs) if (j.clientName.trim() && !seen.has(j.clientName.trim())) seen.set(j.clientName.trim(), j);
    return [...seen.values()].slice(0, 200);
  }, [jobs]);

  const rows = useMemo(
    () =>
      codes
        .map((code) => {
          const r = referralRedemptions(code.code, jobs, leads);
          const owed = r.jobs.filter((j) => !code.rewarded.includes(j.id));
          return { code, jobs: r.jobs, leads: r.leads, owed, revenue: r.jobs.reduce((sum, j) => sum + totals(j).total, 0) };
        })
        .sort((a, b) => b.jobs.length - a.jobs.length || b.code.createdAt.localeCompare(a.code.createdAt)),
    [codes, jobs, leads],
  );

  const save = (next: ReferralCode[]) => patchSettings({ referrals: next });

  const add = () => {
    const who = name.trim();
    if (!who) return;
    const code: ReferralCode = {
      id: uid("ref"),
      code: makeReferralCode(who, codes.map((c) => c.code)),
      name: who,
      phone: phone.trim(),
      createdAt: new Date().toISOString(),
      reward: reward.trim(),
      rewarded: [],
    };
    save([code, ...codes]);
    setName("");
    setPhone("");
    toast.success(L("Code {code} created", "הקוד {code} נוצר", { code: code.code }));
  };

  const sums = rows.reduce((acc, r) => ({ referred: acc.referred + r.jobs.length, owed: acc.owed + r.owed.length }), { referred: 0, owed: 0 });

  return (
    <Sheet open onClose={onClose} title={L("Referral program", "תוכנית חבר מביא חבר")} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <StatCard label={L("Codes out", "קודים בחוץ")} value={codes.length} />
          <StatCard label={L("New clients", "לקוחות חדשים")} value={sums.referred} tone={sums.referred ? "ok" : "plain"} />
          <StatCard label={L("Rewards owed", "פרסים לתת")} value={sums.owed} tone={sums.owed ? "warn" : "plain"} />
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-sm font-bold">{L("Give a client a code", "תנו ללקוח קוד")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={L("Client name", "שם הלקוח")}>
              <input
                className={controlClass}
                list="ref-clients"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  const match = clients.find((j) => j.clientName.trim() === e.target.value.trim());
                  if (match) setPhone(match.clientPhone);
                }}
              />
              <datalist id="ref-clients">
                {clients.map((j) => (
                  <option key={j.id} value={j.clientName.trim()} />
                ))}
              </datalist>
            </Field>
            <Field label={L("Phone", "טלפון")}>
              <input className={controlClass} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label={L("Their reward per new client", "הפרס שלהם לכל לקוח חדש")}>
              <input className={controlClass} value={reward} onChange={(e) => setReward(e.target.value)} />
            </Field>
            <Field label={L("Friend's offer", "ההטבה לחבר")}>
              <input className={controlClass} value={offer} onChange={(e) => setOffer(e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
            <Btn tone="accent" disabled={!name.trim()} onClick={add}>
              <Plus className="size-4" />
              {L("Create code", "צור קוד")}
            </Btn>
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Gift className="size-8" />}
            title={L("No referral codes yet", "אין עדיין קודי הפניה")}
            body={L(
              "Give happy clients a code. When a friend books, type the code in the job notes and it's counted here automatically.",
              "תנו ללקוחות מרוצים קוד. כשחבר מזמין, כתבו את הקוד בהערות העבודה והוא ייספר כאן אוטומטית.",
            )}
          />
        ) : (
          <ul className="space-y-2">
            {rows.map(({ code, jobs: won, leads: leadHits, owed, revenue }, index) => {
              const text = referralShareText(settings, lang, code.code, offer.trim());
              return (
                <li key={code.id} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {index === 0 && won.length > 0 ? <Badge tone="accent">{L("Top referrer", "מפנה מוביל")}</Badge> : null}
                    <span className="min-w-0 flex-1 truncate font-bold">{code.name}</span>
                    <button
                      type="button"
                      onClick={() => void copy(code.code)}
                      className="rounded-md border border-dashed border-accent bg-accent-soft px-2 py-1 font-mono text-sm font-bold tracking-wider text-accent"
                      dir="ltr"
                      title={L("Copy code", "העתק קוד")}
                    >
                      {code.code}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {L("{j} booked · {l} leads", "{j} הזמינו · {l} לידים", { j: won.length, l: leadHits.length })}
                    {revenue > 0 ? <> · <span dir="ltr">{money(revenue)}</span></> : null}
                    {code.reward ? ` · ${L("reward: {r}", "פרס: {r}", { r: code.reward })}` : ""}
                  </p>
                  {owed.length ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-sm">
                      <span className="min-w-0 flex-1 font-semibold text-warn">
                        {L("{n} reward(s) owed: {names}", "{n} פרסים לתת: {names}", { n: owed.length, names: owed.map((j) => j.clientName || j.id).join(", ") })}
                      </span>
                      <Btn size="sm" onClick={() => save(codes.map((c) => (c.id === code.id ? { ...c, rewarded: [...c.rewarded, ...owed.map((j) => j.id)] } : c)))}>
                        <Check className="size-3.5" />
                        {L("Rewarded", "ניתן")}
                      </Btn>
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {code.phone ? (
                      <a
                        href={whatsappUrl(code.phone, text)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-ok/40 bg-ok-soft px-3 text-xs font-bold text-ok"
                      >
                        <WhatsAppIcon className="size-4" />
                        {L("Send to {name}", "שלח ל{name}", { name: code.name.split(/\s+/)[0] })}
                      </a>
                    ) : null}
                    <Btn size="sm" onClick={() => void copy(text)}>
                      <Copy className="size-3.5" />
                      {L("Copy message", "העתק הודעה")}
                    </Btn>
                    <Btn
                      size="sm"
                      tone="ghost"
                      onClick={() => {
                        save(codes.filter((c) => c.id !== code.id));
                        toast(L("Code removed", "הקוד הוסר"), { action: { label: L("Undo", "בטל"), onClick: () => save(codes) } });
                      }}
                    >
                      <Trash2 className="size-3.5" />
                      <span className="sr-only sm:not-sr-only">{L("Remove", "הסר")}</span>
                    </Btn>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Google Business post                                                */
/* ------------------------------------------------------------------ */

function GbpSheet({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const jobs = useJobs();
  const copy = useCopy();
  const [topic, setTopic] = useState<PostTopic>("tip");
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));
  const [offer, setOffer] = useState("");
  const [area, setArea] = useState("");
  const recovery = useMemo(() => {
    const best = jobs
      .filter((j) => hasRealReadings(j) && j.airBefore > 0)
      .slice(0, 30)
      .map((j) => gainPct(toCfm(j.airBefore, j.unit), toCfm(j.airAfter, j.unit)) ?? 0)
      .sort((a, b) => b - a)[0];
    return best ?? 0;
  }, [jobs]);
  const generated = googlePost(topic, settings, lang, { offer, area, recovery });
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? generated;
  const over = text.length > GBP_MAX;

  const topics: { id: PostTopic; label: string }[] = [
    { id: "tip", label: L("Tip", "טיפ") },
    { id: "season", label: L("Season", "עונה") },
    { id: "offer", label: L("Offer", "מבצע") },
    { id: "proof", label: L("Results", "תוצאות") },
    { id: "plan", label: L("Plans", "מנויים") },
  ];

  return (
    <Sheet
      open
      onClose={onClose}
      title={L("Google Business post", "פוסט ל-Google Business")}
      wide
      footer={
        <div className="flex flex-wrap justify-end gap-2 pb-3">
          <a
            href="https://business.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="press inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold"
          >
            <ExternalLink className="size-4" />
            {L("Open Google Business", "פתח Google Business")}
          </a>
          <Btn tone="accent" onClick={() => void copy(text)} disabled={!text.trim()}>
            <Copy className="size-4" />
            {L("Copy post", "העתק פוסט")}
          </Btn>
        </div>
      }
    >
      <div className="space-y-4">
        <Segment
          label={L("Topic", "נושא")}
          value={topic}
          options={topics}
          onChange={(t) => {
            setTopic(t);
            setEdited(null);
          }}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {topic === "offer" ? (
            <Field label={L("Offer", "הטבה")}>
              <input
                className={controlClass}
                value={offer}
                placeholder={L("$20 off", "20$ הנחה")}
                onChange={(e) => {
                  setOffer(e.target.value);
                  setEdited(null);
                }}
              />
            </Field>
          ) : null}
          <Field label={L("Service area", "אזור שירות")}>
            <input
              className={controlClass}
              value={area}
              placeholder={L("Staten Island, NY and NJ", "סטטן איילנד, ניו יורק וניו ג'רזי")}
              onChange={(e) => {
                setArea(e.target.value);
                setEdited(null);
              }}
            />
          </Field>
        </div>
        <Segment
          label={L("Language", "שפה")}
          value={lang}
          options={MESSAGE_LANGS}
          onChange={(l) => {
            setLang(l);
            setEdited(null);
          }}
        />
        <Field label={L("Post (edit freely)", "הפוסט (אפשר לערוך)")}>
          <textarea className={cn(controlClass, "h-56 resize-y py-2 leading-relaxed")} value={text} onChange={(e) => setEdited(e.target.value)} dir={lang === "he" ? "rtl" : "ltr"} />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={over ? "font-bold text-danger" : "text-muted"} dir="ltr">
            {text.length} / {GBP_MAX}
          </span>
          {edited !== null ? (
            <button type="button" className="font-semibold text-accent" onClick={() => setEdited(null)}>
              {L("Reset to generated text", "חזרה לטקסט שנוצר")}
            </button>
          ) : null}
        </div>
        <p className="text-xs text-faint">
          {L(
            "Posts with a photo get far more views. Add a before/after photo from today's job when you paste this in.",
            "פוסטים עם תמונה מקבלים הרבה יותר צפיות. הוסיפו תמונת לפני/אחרי מהעבודה של היום כשאתם מדביקים.",
          )}
        </p>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Before / after caption                                              */
/* ------------------------------------------------------------------ */

function CaptionSheet({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const current = useDvs((s) => s.job);
  const locale = localeOf(settings.uiLang);
  const jobs = useJobs();
  const copy = useCopy();
  const options = useMemo(() => {
    const list = [current, ...jobs.filter((j) => j.id !== current.id)].filter((j) => hasRealReadings(j));
    return list.slice(0, 25);
  }, [current, jobs]);
  const [jobId, setJobId] = useState(options[0]?.id ?? "");
  const [style, setStyle] = useState<CaptionStyle>("instagram");
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));
  const job = options.find((j) => j.id === jobId) ?? null;
  const text = beforeAfterCaption(job, settings, lang, style);
  const photo = job?.photoAfter[0] ?? job?.photoBefore[0] ?? null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={L("Before / after caption", "כיתוב לפני / אחרי")}
      wide
      footer={
        <div className="flex justify-end gap-2 pb-3">
          <Btn onClick={() => void copy(text)}>
            <Copy className="size-4" />
            {L("Copy", "העתק")}
          </Btn>
          <Btn
            tone="accent"
            onClick={() =>
              void shareText(settings.businessName || "Dryer Vent Services", text).then((r) => {
                if (r === "copied") toast.success(L("Copied to share", "הועתק לשיתוף"));
              })
            }
          >
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
        </div>
      }
    >
      <div className="space-y-4">
        {options.length ? (
          <Field label={L("From job", "מעבודה")}>
            <select className={controlClass} value={jobId} onChange={(e) => setJobId(e.target.value)}>
              {options.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.clientName || j.id} · {formatISODate(j.serviceDate, locale)}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
            {L("No jobs with real airflow readings yet, so the caption uses general wording.", "עדיין אין עבודות עם מדידות זרימה אמיתיות, אז הכיתוב כללי.")}
          </p>
        )}
        <Segment
          label={L("Style", "סגנון")}
          value={style}
          onChange={setStyle}
          options={[
            { id: "instagram", label: "Instagram" },
            { id: "facebook", label: "Facebook" },
            { id: "short", label: L("One line", "שורה אחת") },
          ]}
        />
        <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
        <div className="flex gap-3 rounded-xl border border-line bg-surface-2 p-3">
          {photo ? <img src={photo} alt="" className="size-20 shrink-0 rounded-lg object-cover" /> : null}
          <p className="min-w-0 flex-1 text-sm leading-relaxed break-words whitespace-pre-wrap" dir={lang === "he" ? "rtl" : "ltr"}>
            {text}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Flyer / door hanger                                                 */
/* ------------------------------------------------------------------ */

type FlyerFormat = "flyer" | "hanger";

const FLYER_COPY: Record<ReportLang, { head: string; sub: string; bullets: string[]; scan: string; call: string }> = {
  en: {
    head: "Is your dryer vent a fire hazard?",
    sub: "Clogged dryer vents cause thousands of home fires every year.",
    bullets: ["Airflow tested before and after", "Clothes dry faster, lower energy bills", "Photos and a written report", "Licensed, insured, local"],
    scan: "Scan to book",
    call: "Call or text",
  },
  es: {
    head: "¿Su ducto de secadora es un peligro?",
    sub: "Los ductos tapados causan miles de incendios cada año.",
    bullets: ["Flujo de aire medido antes y después", "Secado más rápido, menos gasto", "Fotos e informe escrito", "Con licencia, asegurados, locales"],
    scan: "Escanee para reservar",
    call: "Llame o escriba",
  },
  he: {
    head: "האם צינור המייבש שלכם מסוכן?",
    sub: "צינורות מייבש סתומים גורמים לאלפי שריפות בבתים כל שנה.",
    bullets: ["מדידת זרימה לפני ואחרי", "ייבוש מהיר יותר, חשבון חשמל נמוך יותר", "תמונות ודוח כתוב", "מורשים, מבוטחים, מקומיים"],
    scan: "סרקו להזמנה",
    call: "טלפון / הודעה",
  },
};

function FlyerPrint({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const patchSettings = useDvs((s) => s.patchSettings);
  const [format, setFormat] = useState<FlyerFormat>("flyer");
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));
  const [offer, setOffer] = useState(settings.uiLang === "he" ? "15$ הנחה עם הדף הזה" : "$15 off with this flyer");
  const link = settings.bookingUrl ?? settings.site;
  const t = FLYER_COPY[lang];

  const controls = (
    <>
      <Segment
        label={L("Format", "פורמט")}
        value={format}
        onChange={setFormat}
        options={[
          { id: "flyer", label: L("Flyer (letter)", "עלון (A4/Letter)") },
          { id: "hanger", label: L("Door hangers (2 per page)", "תליוני דלת (2 לעמוד)") },
        ]}
      />
      <Field label={L("Offer", "הטבה")}>
        <input className={controlClass} value={offer} onChange={(e) => setOffer(e.target.value)} />
      </Field>
      <Field label={L("QR points to (booking link)", "ה-QR מוביל ל (קישור הזמנה)")}>
        <input className={controlClass} dir="ltr" value={link} onChange={(e) => patchSettings({ bookingUrl: e.target.value })} placeholder="https://" />
      </Field>
      <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
      <p className="text-xs text-faint">
        {L("Tip: make a booking link in Schedule and paste it here, so people land straight on your open times.", "טיפ: צרו קישור הזמנה ביומן והדביקו כאן, כדי שאנשים יגיעו ישר לשעות הפנויות.")}
      </p>
    </>
  );

  const card = (compact: boolean) => (
    <div
      dir={lang === "he" ? "rtl" : "ltr"}
      className={cn(
        "doc-paper relative flex flex-col overflow-hidden rounded-xl border border-paper-line bg-white text-paper-ink",
        compact ? "min-h-[9.5in] p-6" : "min-h-[10in] p-10",
      )}
    >
      {compact ? (
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full border-2 border-dashed border-paper-line" aria-hidden="true">
          <span className="size-10 rounded-full border border-paper-line" />
        </div>
      ) : null}
      <img src={logoSrc(settings)} alt="" className={cn("object-contain", compact ? "mx-auto h-12" : "h-16 self-start")} />
      <h1 className={cn("mt-6 leading-tight font-extrabold text-navy", compact ? "text-center text-2xl" : "text-5xl")}>{t.head}</h1>
      <p className={cn("mt-3 text-paper-muted", compact ? "text-center text-sm" : "text-xl")}>{t.sub}</p>
      <ul className={cn("mt-6 space-y-2", compact ? "text-sm" : "text-xl")}>
        {t.bullets.map((b) => (
          <li key={b} className="flex items-start gap-2">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-accent" />
            {b}
          </li>
        ))}
      </ul>
      {offer.trim() ? (
        <p className={cn("mt-6 rounded-xl bg-accent px-4 py-3 text-center font-extrabold text-white", compact ? "text-lg" : "text-3xl")}>{offer}</p>
      ) : null}
      <div className={cn("mt-auto flex items-end gap-4 pt-6", compact ? "flex-col items-center text-center" : "justify-between")}>
        <div className="min-w-0">
          <p className="text-sm font-bold text-paper-muted uppercase">{t.call}</p>
          <p className={cn("font-mono font-extrabold text-navy", compact ? "text-2xl" : "text-4xl")} dir="ltr">
            {settings.phone}
          </p>
          <p className="mt-1 text-sm text-paper-muted">{settings.businessName}</p>
        </div>
        {link.trim() ? (
          <div className="text-center">
            <QrCode text={qrUrl(link)} size={compact ? 110 : 150} />
            <p className="mt-1 text-xs font-bold text-paper-muted uppercase">{t.scan}</p>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <PrintOverlay title={L("Flyer and door hanger", "עלון ותליון דלת")} icon={<DoorOpen />} controls={controls} onClose={onClose}>
      {format === "flyer" ? card(false) : <div className="grid grid-cols-2 gap-4">{[0, 1].map((i) => <div key={i}>{card(true)}</div>)}</div>}
    </PrintOverlay>
  );
}

/* ------------------------------------------------------------------ */
/* Neighbor marketing                                                  */
/* ------------------------------------------------------------------ */

function NeighborPrint({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const appointments = useDvs((s) => s.appointments);
  const jobs = useJobs();
  const locale = localeOf(settings.uiLang);
  const copy = useCopy();
  const today = todayISO();
  const places = useMemo(() => {
    const out: { key: string; label: string; street: string }[] = [];
    const seen = new Set<string>();
    const push = (address: string, label: string) => {
      const street = streetOf(address);
      if (!street || seen.has(street.toLowerCase())) return;
      seen.add(street.toLowerCase());
      out.push({ key: `${street}-${out.length}`, label, street });
    };
    for (const a of appointments.filter((x) => x.date === today && x.status !== "cancelled")) push(a.clientAddress, L("Today", "היום"));
    for (const j of jobs.filter((x) => daysBetweenISO(x.serviceDate, today) <= 7 && daysBetweenISO(x.serviceDate, today) >= 0))
      push(j.clientAddress, formatISODate(j.serviceDate, locale));
    return out;
  }, [appointments, jobs, today, locale, L]);
  const [street, setStreet] = useState(places[0]?.street ?? "");
  const [offer, setOffer] = useState(settings.uiLang === "he" ? "10$ הנחה השבוע" : "$10 off this week");
  const [lang, setLang] = useState<ReportLang>(startLang(settings.uiLang));
  const text = neighborNote(settings, lang, street.trim(), offer.trim());
  const link = qrUrl(settings.bookingUrl ?? settings.site);

  const controls = (
    <>
      {places.length ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("Streets you worked on", "רחובות שעבדתם בהם")}</p>
          <div className="flex flex-wrap gap-1.5">
            {places.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setStreet(p.street)}
                aria-pressed={street === p.street}
                className={cn("min-h-9 rounded-lg border px-2.5 text-xs font-semibold", street === p.street ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted")}
              >
                {p.street} <span className="opacity-70">· {p.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">{L("No jobs in the last week. Type a street below.", "אין עבודות בשבוע האחרון. כתבו רחוב למטה.")}</p>
      )}
      <Field label={L("Street", "רחוב")}>
        <input className={controlClass} value={street} onChange={(e) => setStreet(e.target.value)} />
      </Field>
      <Field label={L("Neighbor offer", "הטבת שכנים")}>
        <input className={controlClass} value={offer} onChange={(e) => setOffer(e.target.value)} />
      </Field>
      <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
      <Btn className="w-full" onClick={() => void copy(text)}>
        <Copy className="size-4" />
        {L("Copy as a Nextdoor post", "העתק כפוסט לשכונה")}
      </Btn>
      <p className="text-xs text-faint">{L("Prints 4 cards per page. Leave them in mailbox flags or door handles, never inside mailboxes.", "מדפיס 4 כרטיסים לעמוד. השאירו על ידית הדלת, לא בתוך תיבת הדואר.")}</p>
    </>
  );

  return (
    <PrintOverlay title={L("We're on your street", "אנחנו ברחוב שלכם")} icon={<HomeIcon />} controls={controls} onClose={onClose}>
      <div className="doc-paper grid grid-cols-2 gap-3 rounded-xl bg-white p-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} dir={lang === "he" ? "rtl" : "ltr"} className="doc-row flex min-h-[4.6in] flex-col rounded-lg border-2 border-dashed border-paper-line p-5 text-paper-ink">
            <img src={logoSrc(settings)} alt="" className="h-9 self-start object-contain" />
            <p className="mt-3 text-xl leading-tight font-extrabold text-navy">{L("We're on your street!", "אנחנו ברחוב שלכם!")}</p>
            <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</p>
            <div className="mt-auto flex items-end justify-between gap-2 pt-3">
              <p className="font-mono text-lg font-extrabold text-accent" dir="ltr">
                {settings.phone}
              </p>
              {link ? <QrCode text={link} size={76} /> : null}
            </div>
          </div>
        ))}
      </div>
    </PrintOverlay>
  );
}

/* ------------------------------------------------------------------ */
/* Campaign results                                                    */
/* ------------------------------------------------------------------ */

function ResultsSheet({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const campaigns = useDvs((s) => s.campaigns);
  const jobs = useJobs();
  const copy = useCopy();
  const rows = useMemo(() => campaignTable(campaigns, jobs), [campaigns, jobs]);
  const sum = rows.reduce((acc, r) => ({ sent: acc.sent + r.sent, booked: acc.booked + r.booked, revenue: acc.revenue + r.revenue }), { sent: 0, booked: 0, revenue: 0 });
  const best = rows.find((r) => r.booked > 0) ?? null;
  const csv = [
    ["Campaign", "Sent", "Booked", "Rate %", "Revenue", "Per message"].join(","),
    ...rows.map((r) => [JSON.stringify(r.name), r.sent, r.booked, r.rate, r.revenue, r.perMessage].join(",")),
  ].join("\n");

  return (
    <Sheet
      open
      onClose={onClose}
      title={L("Campaign results", "תוצאות קמפיינים")}
      wide
      footer={
        rows.length ? (
          <div className="flex justify-end pb-3">
            <Btn onClick={() => void copy(csv)}>
              <Copy className="size-4" />
              {L("Copy as CSV", "העתק כ-CSV")}
            </Btn>
          </div>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-8" />} title={L("No messages sent yet", "עדיין לא נשלחו הודעות")} body={L("Results show up once a campaign has gone out.", "התוצאות יופיעו אחרי שקמפיין יוצא.")} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <StatCard label={L("Sent", "נשלחו")} value={sum.sent} />
            <StatCard label={L("Booked", "הזמינו")} value={sum.booked} tone={sum.booked ? "ok" : "plain"} hint={sum.sent ? `${Math.round((sum.booked / sum.sent) * 1000) / 10}%` : undefined} />
            <StatCard label={L("Revenue", "הכנסה")} value={<span dir="ltr">{money(sum.revenue)}</span>} tone="accent" />
          </div>
          {best ? (
            <p className="flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-sm">
              <Star className="size-4 shrink-0 fill-ok text-ok" />
              <span>
                {L("Best so far: {name}, {rate}% booked.", "הכי טוב עד עכשיו: {name}, {rate}% הזמינו.", { name: best.name, rate: best.rate })}
              </span>
            </p>
          ) : null}
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-surface-2 text-[11px] font-bold tracking-wider text-faint uppercase">
                <tr>
                  <th className="px-3 py-2 text-start">{L("Campaign", "קמפיין")}</th>
                  <th className="px-2 py-2 text-end">{L("Sent", "נשלחו")}</th>
                  <th className="px-2 py-2 text-end">{L("Booked", "הזמינו")}</th>
                  <th className="px-2 py-2 text-end">{L("Rate", "שיעור")}</th>
                  <th className="px-2 py-2 text-end">{L("Revenue", "הכנסה")}</th>
                  <th className="px-3 py-2 text-end">{L("Per msg", "להודעה")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="max-w-48 truncate px-3 py-2 font-semibold">{r.name}</td>
                    <td className="px-2 py-2 text-end font-mono">{r.sent}</td>
                    <td className={cn("px-2 py-2 text-end font-mono", r.booked ? "font-bold text-ok" : "")}>{r.booked}</td>
                    <td className="px-2 py-2 text-end font-mono" dir="ltr">
                      {r.rate}%
                    </td>
                    <td className="px-2 py-2 text-end font-mono" dir="ltr">
                      {money(r.revenue)}
                    </td>
                    <td className="px-3 py-2 text-end font-mono" dir="ltr">
                      {money(r.perMessage)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Tiles for the Marketing screen                                      */
/* ------------------------------------------------------------------ */

export function GrowthTiles() {
  const L = useTx();
  const setTool = useMarketingUi((s) => s.setTool);
  const settings = useDvs((s) => s.settings);
  const jobs = useJobs();
  const today = todayISO();
  const stats = useMemo(() => reviewStats(jobs, today), [jobs, today]);
  const refs = settings.referrals?.length ?? 0;
  const tiles: { id: Parameters<typeof setTool>[0]; icon: ReactNode; title: string; sub: string; badge?: ReactNode }[] = [
    {
      id: "reviews",
      icon: <Star />,
      title: L("Review requests", "בקשות ביקורת"),
      sub: L("{n} recent clients not asked yet", "{n} לקוחות אחרונים שעוד לא נשאלו", { n: stats.waiting }),
      badge: stats.waiting ? <Badge tone="warn">{stats.waiting}</Badge> : undefined,
    },
    {
      id: "referrals",
      icon: <Gift />,
      title: L("Referral program", "חבר מביא חבר"),
      sub: refs ? L("{n} codes handed out", "{n} קודים חולקו", { n: refs }) : L("Codes for happy clients", "קודים ללקוחות מרוצים"),
    },
    { id: "gbp", icon: <Newspaper />, title: L("Google Business post", "פוסט ל-Google"), sub: L("Ready-to-paste text", "טקסט מוכן להדבקה") },
    { id: "caption", icon: <ImageIcon />, title: L("Before/after caption", "כיתוב לפני/אחרי"), sub: L("From real readings", "ממדידות אמיתיות") },
    { id: "flyer", icon: <Printer />, title: L("Flyer / door hanger", "עלון / תליון דלת"), sub: L("Printable, with a QR to book", "להדפסה, עם QR להזמנה") },
    { id: "neighbors", icon: <HomeIcon />, title: L("Neighbor cards", "כרטיסי שכנים"), sub: L("“We're on your street”", "“אנחנו ברחוב שלכם”") },
    { id: "results", icon: <BarChart3 />, title: L("Campaign results", "תוצאות קמפיינים"), sub: L("Booked, revenue, per message", "הזמנות, הכנסה, להודעה") },
  ];
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <li key={t.id} className="min-w-0">
          <button
            type="button"
            onClick={() => setTool(t.id)}
            className="press relative flex h-full w-full min-w-0 flex-col items-start gap-2 rounded-xl border border-line bg-surface p-3 text-start shadow-card transition-colors hover:border-accent/60 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent sm:size-10 [&>svg]:size-5">{t.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug font-bold sm:truncate">{t.title}</span>
              <span className="line-clamp-2 block text-xs text-muted sm:truncate">{t.sub}</span>
            </span>
            {t.badge ? <span className="absolute end-2 top-2 sm:static">{t.badge}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
