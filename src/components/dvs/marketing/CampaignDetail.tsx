import { Copy, Send, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { toast } from "sonner";
import { ATTRIBUTION_DAYS, assignVariants, attribute, newCampaign, progress, segmentLabel, variantResults } from "@/lib/dvs/campaigns";
import { formatISODate, money, totals } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Campaign } from "@/lib/dvs/types";
import { Badge, Btn, Section, Segment, Sheet, StatCard } from "../ui";
import { ChannelIcon, ProgressBar, channelLabel, statusLabel, statusTone } from "./labels";
import { useMarketingUi } from "./state";
import { useJobs } from "./useAudience";

type Filter = "all" | "sent" | "skipped" | "pending";

export function CampaignDetail() {
  const id = useMarketingUi((s) => s.detailId);
  const campaign = useDvs((s) => s.campaigns.find((c) => c.id === id) ?? null);
  const close = useMarketingUi((s) => s.closeDetail);
  if (!id || !campaign) return null;
  return <DetailBody key={campaign.id} campaign={campaign} onClose={close} />;
}

function DetailBody({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);
  const openQueue = useMarketingUi((s) => s.openQueue);
  const openDetail = useMarketingUi((s) => s.openDetail);
  const jobs = useJobs();
  const [filter, setFilter] = useState<Filter>("all");

  const p = progress(campaign);
  const result = useMemo(() => attribute(campaign, jobs), [campaign, jobs]);
  const booked = useMemo(() => {
    const ids = new Set(result.jobIds);
    return jobs.filter((j) => ids.has(j.id)).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
  }, [jobs, result]);
  const rate = p.sent ? Math.round((result.replied / p.sent) * 100) : 0;
  const variants = useMemo(() => (campaign.messageB?.trim() ? variantResults(campaign, jobs) : []), [campaign, jobs]);
  const winner =
    variants.length === 2 && variants[0].booked !== variants[1].booked
      ? variants[0].rate > variants[1].rate
        ? "a"
        : variants[1].rate > variants[0].rate
          ? "b"
          : null
      : null;

  const visible = campaign.recipients.filter((r) =>
    filter === "all" ? true : filter === "sent" ? !!r.sentAt : filter === "skipped" ? !r.sentAt && r.skipped : !r.sentAt && !r.skipped,
  );

  const remove = () => {
    removeFrom("campaigns", campaign.id);
    onClose();
    toast(L("Campaign deleted", "הקמפיין נמחק"), {
      action: { label: L("Undo", "בטל"), onClick: () => upsert("campaigns", campaign) },
    });
  };

  const duplicate = () => {
    const copy = newCampaign({
      name: `${campaign.name} (${L("again", "שוב")})`,
      segment: campaign.segment,
      channel: campaign.channel,
      message: campaign.message,
      messageB: campaign.messageB,
      subject: campaign.subject,
      lang: campaign.lang,
      presetId: campaign.presetId,
      recipients: (() => {
        const reset = campaign.recipients.map((r) => ({ ...r, sentAt: null, skipped: false }));
        return campaign.messageB?.trim() ? assignVariants(reset) : reset;
      })(),
    });
    upsert("campaigns", copy);
    openDetail(copy.id);
    toast.success(L("Copied with the same people", "הועתק עם אותם אנשים"));
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
      <Btn tone="danger" onClick={remove}>
        <Trash2 className="size-4" />
        <span className="hidden sm:inline">{L("Delete", "מחק")}</span>
      </Btn>
      <div className="flex gap-2">
        <Btn onClick={duplicate}>
          <Copy className="size-4" />
          {L("Run again", "שלח שוב")}
        </Btn>
        {p.left > 0 ? (
          <Btn tone="accent" onClick={() => openQueue(campaign.id)}>
            <Send className="size-4" />
            {p.done ? L("Continue sending", "המשך לשלוח") : L("Start sending", "התחל לשלוח")}
          </Btn>
        ) : null}
      </div>
    </div>
  );

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: `${L("All", "הכל")} ${p.total}` },
    { id: "sent", label: `${L("Sent", "נשלחו")} ${p.sent}` },
    { id: "skipped", label: `${L("Skipped", "דולגו")} ${p.skipped}` },
    { id: "pending", label: `${L("Left", "נשארו")} ${p.left}` },
  ];

  return (
    <Sheet open onClose={onClose} title={campaign.name} footer={footer} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          <Badge tone={statusTone(campaign.status)}>{statusLabel(lang, campaign.status)}</Badge>
          <span className="inline-flex items-center gap-1">
            <ChannelIcon channel={campaign.channel} className="size-3.5" />
            {channelLabel(lang, campaign.channel)}
          </span>
          <span>· {segmentLabel(campaign.segment, lang)}</span>
          <span>· {formatISODate(campaign.createdAt.slice(0, 10), locale)}</span>
        </div>

        <div>
          <ProgressBar pct={p.pct} tone={p.left === 0 ? "ok" : "accent"} />
          <p className="mt-1 text-xs text-muted">
            {L("{s} sent · {k} skipped · {l} left", "{s} נשלחו · {k} דולגו · {l} נשארו", { s: p.sent, k: p.skipped, l: p.left })}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCard label={L("Messages", "הודעות")} value={p.sent} />
          <StatCard label={L("Jobs booked", "עבודות")} value={booked.length} tone={booked.length ? "ok" : "plain"} />
          <StatCard label={L("Revenue", "הכנסה")} value={<span dir="ltr">{money(result.revenue)}</span>} tone={result.revenue ? "accent" : "plain"} />
          <StatCard label={L("Booked rate", "שיעור הזמנה")} value={`${rate}%`} hint={L("of people messaged", "מתוך מי שקיבל")} />
        </div>

        <Section title={L("Booked from this campaign", "הוזמנו מהקמפיין")}>
          {booked.length === 0 ? (
            <p className="text-sm text-muted">
              {L(
                "Nothing yet. A job counts when someone you messaged books within {d} days.",
                "עדיין כלום. עבודה נספרת כשמישהו שקיבל הודעה מזמין תוך {d} ימים.",
                { d: ATTRIBUTION_DAYS },
              )}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {booked.map((job) => (
                <li key={job.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{job.clientName || job.clientPhone}</span>
                    <span className="block text-xs text-muted">
                      {formatISODate(job.serviceDate, locale)} · <span dir="ltr">{job.id}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono font-bold" dir="ltr">
                    {money(totals(job).total)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {campaign.messageB?.trim() ? (
          <Section title={L("A/B test", "בדיקת A/B")}>
            <div className="grid gap-2 sm:grid-cols-2">
              {variants.map((v) => {
                const best = winner === v.variant;
                return (
                  <div key={v.variant} className={cn("min-w-0 rounded-xl border p-3", best ? "border-ok bg-ok-soft" : "border-line bg-surface-2")}>
                    <p className="flex items-center justify-between gap-2">
                      <span className="font-extrabold">{L("Version {v}", "גרסה {v}", { v: v.variant.toUpperCase() })}</span>
                      {best ? <Badge tone="ok">{L("Winning", "מובילה")}</Badge> : null}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {L("{s} sent · {b} booked", "{s} נשלחו · {b} הזמינו", { s: v.sent, b: v.booked })} · <span dir="ltr">{money(v.revenue)}</span>
                    </p>
                    <p className="tabular mt-1 font-mono text-xl font-bold" dir="ltr">
                      {v.rate}%
                    </p>
                    <p className="mt-2 line-clamp-4 text-xs leading-relaxed whitespace-pre-wrap text-muted" dir={campaign.lang === "he" ? "rtl" : "ltr"}>
                      {v.variant === "a" ? campaign.message : campaign.messageB}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-faint">
              {winner
                ? L("Use the winning version as the starting text next time.", "בפעם הבאה כדאי להתחיל מהגרסה המובילה.")
                : L("No clear winner yet. Give it a few weeks of bookings.", "עדיין אין מנצחת ברורה. כדאי לחכות כמה שבועות של הזמנות.")}
            </p>
          </Section>
        ) : (
          <Section title={L("Message", "הודעה")}>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap" dir={campaign.lang === "he" ? "rtl" : "ltr"}>
              {campaign.message}
            </p>
          </Section>
        )}

        <Section title={L("Recipients", "נמענים")}>
          <div className="mb-3">
            <Segment label={L("Filter", "סינון")} value={filter} options={filters} onChange={setFilter} />
          </div>
          <ul className="divide-y divide-line">
            {visible.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {r.name || L("No name", "ללא שם")}
                    {campaign.messageB?.trim() ? <span className="ms-1.5 rounded bg-surface-3 px-1 font-mono text-[10px] text-muted">{(r.variant ?? "a").toUpperCase()}</span> : null}
                  </span>
                  <span className="block truncate text-xs text-muted" dir="ltr">
                    {campaign.channel === "email" ? r.email : r.phone}
                  </span>
                </span>
                {r.sentAt ? (
                  <Badge tone="ok">{L("Sent", "נשלח")}</Badge>
                ) : r.skipped ? (
                  <Badge>{L("Skipped", "דולג")}</Badge>
                ) : (
                  <Badge tone="warn">{L("Waiting", "ממתין")}</Badge>
                )}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </Sheet>
  );
}
