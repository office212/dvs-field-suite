import { Ban, Megaphone, Plus, QrCode as QrIcon, Rocket, Search, Send, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { formatISODate, money, moneyShort } from "@/lib/dvs/calc";
import {
  SEGMENT_IDS,
  attribute,
  marketingKpis,
  pendingIndex,
  presetById,
  progress,
  seasonalPreset,
  segmentLabel,
} from "@/lib/dvs/campaigns";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Campaign, Job } from "@/lib/dvs/types";
import { CampaignDetail } from "../marketing/CampaignDetail";
import { CampaignWizard } from "../marketing/CampaignWizard";
import { GrowthTiles, GrowthTools } from "../marketing/GrowthTools";
import { SeasonCalendar } from "../marketing/SeasonCalendar";
import { OptOutSheet } from "../marketing/OptOutSheet";
import { ReferralCard } from "../marketing/ReferralCard";
import { SendQueue } from "../marketing/SendQueue";
import { ChannelIcon, ProgressBar, channelLabel, statusLabel, statusTone } from "../marketing/labels";
import { useMarketingUi, type MarketingTool } from "../marketing/state";
import { useAudience, useJobs } from "../marketing/useAudience";
import { Badge, Btn, EmptyState, PageTitle, Section, Segment, StatCard, controlClass } from "../ui";
import { cn } from "@/lib/cn";

function go(then?: () => void) {
  useDvs.getState().setScreen("marketing");
  then?.();
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Marketing", "שיווק");
  const ui = useMarketingUi.getState();
  const app = useDvs.getState();
  const commands: Command[] = [
    {
      id: "marketing-open",
      group,
      title: L("Open marketing", "פתח שיווק"),
      keywords: "marketing campaigns blast promo שיווק קמפיינים",
      run: () => go(),
    },
    {
      id: "marketing-new",
      group,
      title: L("New campaign", "קמפיין חדש"),
      keywords: "campaign blast message bulk whatsapp sms email קמפיין הודעה",
      run: () => go(() => ui.openWizard()),
    },
    ...SEGMENT_IDS.map(
      (id): Command => ({
        id: `marketing-new-${id}`,
        group,
        title: `${L("Campaign", "קמפיין")}: ${segmentLabel(id, lang)}`,
        keywords: `campaign segment audience ${segmentLabel(id, "en")} ${segmentLabel(id, "he")}`,
        run: () => go(() => ui.openWizard(id)),
      }),
    ),
    {
      id: "marketing-referral",
      group,
      title: L("Referral card with QR", "כרטיס הפניה עם QR"),
      keywords: "referral qr card share friend הפניה",
      run: () => go(() => ui.setReferral(true)),
    },
    {
      id: "marketing-optouts",
      group,
      title: L("Marketing opt-out list", "רשימת הסרה מדיוור"),
      keywords: "opt out unsubscribe do not contact stop הסרה",
      run: () => go(() => ui.setOptOuts(true)),
    },
  ];
  const tools: [MarketingTool, string, string, string][] = [
    ["reviews", "Review requests: who to ask", "בקשות ביקורת: את מי לשאול", "review google stars ask ביקורת"],
    ["referrals", "Referral program and codes", "חבר מביא חבר וקודים", "referral code friend reward הפניה קוד"],
    ["gbp", "Write a Google Business post", "כתוב פוסט ל-Google Business", "google business profile gbp post פוסט"],
    ["caption", "Before/after photo caption", "כיתוב לתמונת לפני/אחרי", "instagram facebook caption social כיתוב"],
    ["flyer", "Print a flyer or door hanger", "הדפס עלון או תליון דלת", "flyer door hanger print qr עלון תליון"],
    ["neighbors", "Neighbor cards: we're on your street", "כרטיסי שכנים: אנחנו ברחוב שלכם", "neighbor street nextdoor door שכנים"],
    ["results", "Campaign results table", "טבלת תוצאות קמפיינים", "results roi conversion revenue תוצאות"],
  ];
  for (const [tool, en, he, keywords] of tools) {
    commands.push({ id: `marketing-tool-${tool}`, group, title: L(en, he), keywords, run: () => go(() => ui.setTool(tool)) });
  }
  const sending = app.campaigns.find((c) => pendingIndex(c) >= 0 && progress(c).done > 0);
  if (sending) {
    commands.push({
      id: "marketing-continue",
      group,
      title: L("Continue sending: {name}", "המשך שליחה: {name}").replace("{name}", sending.name),
      keywords: "queue continue send campaign המשך",
      hint: String(progress(sending).left),
      run: () => go(() => ui.openQueue(sending.id)),
    });
  }
  return commands;
});

export function MarketingScreen() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const campaigns = useDvs((s) => s.campaigns);
  const audience = useAudience();
  const jobs = useJobs();
  const ui = useMarketingUi();

  const kpis = useMemo(() => marketingKpis(campaigns, jobs), [campaigns, jobs]);
  const sorted = useMemo(() => [...campaigns].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [campaigns]);
  const [listFilter, setListFilter] = useState<"all" | "active" | "done">("all");
  const [query, setQuery] = useState("");
  const shown = sorted.filter(
    (c) =>
      (listFilter === "all" || (listFilter === "done" ? c.status === "done" : c.status !== "done")) &&
      (!query.trim() || `${c.name} ${c.message}`.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const clientNotes = useDvs((s) => s.clientNotes);
  const optOutCount = useMemo(() => clientNotes.filter((n) => n.doNotContact).length, [clientNotes]);

  const season = presetById(seasonalPreset())!;
  const due = audience.segments.find((s) => s.id === "due");
  const suggestSegment = due && due.count > 0 ? due : audience.segments.find((s) => s.id === "everyone");

  const sheets = (
    <>
      <CampaignWizard />
      <SendQueue />
      <CampaignDetail />
      <ReferralCard />
      <OptOutSheet />
      <GrowthTools />
    </>
  );

  const newBtn = (
    <Btn tone="accent" className="shrink-0 whitespace-nowrap" onClick={() => ui.openWizard()}>
      <Plus className="size-4" />
      {L("New campaign", "קמפיין חדש")}
    </Btn>
  );

  return (
    <>
      <PageTitle title={L("Marketing", "שיווק")} sub={L("Bring past clients back, one tap at a time", "להחזיר לקוחות, הקשה אחרי הקשה")} action={newBtn} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label={L("Campaigns sent", "קמפיינים שנשלחו")} value={kpis.campaigns} />
        <StatCard label={L("Messages sent", "הודעות שנשלחו")} value={kpis.messages} />
        <StatCard
          label={L("Jobs booked", "עבודות שהוזמנו")}
          value={kpis.jobs}
          tone={kpis.jobs ? "ok" : "plain"}
          hint={kpis.messages ? L("{pct}% of messages", "{pct}% מההודעות", { pct: Math.round((kpis.jobs / kpis.messages) * 1000) / 10 }) : L("within 90 days", "תוך 90 יום")}
          onClick={kpis.messages ? () => ui.setTool("results") : undefined}
        />
        <StatCard label={L("Revenue", "הכנסה")} value={<span dir="ltr">{moneyShort(kpis.revenue)}</span>} tone="accent" hint={L("attributed", "מיוחס לקמפיינים")} />
      </div>

      {suggestSegment && suggestSegment.count > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-accent/40 bg-accent-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="font-bold">{season.label[lang === "he" ? "he" : "en"]}</p>
              <p className="text-sm text-muted">
                {L("{n} people in “{segment}” are ready for it.", "{n} אנשים ב“{segment}” מחכים להודעה כזו.", {
                  n: suggestSegment.count,
                  segment: suggestSegment.label,
                })}
              </p>
            </div>
          </div>
          <Btn tone="accent" onClick={() => ui.openWizard(suggestSegment.id)}>
            <Send className="size-4" />
            {L("Start", "התחל")}
          </Btn>
        </div>
      ) : null}

      <Section title={L("Grow", "צמיחה")} icon={<Rocket />}>
        <GrowthTiles />
      </Section>

      <SeasonCalendar />

      <Section title={L("Audiences", "קהלים")}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {audience.segments.map((s) => (
            <li key={s.id} className="min-w-0">
              <button
                type="button"
                disabled={s.count === 0}
                onClick={() => ui.openWizard(s.id)}
                className="flex h-full w-full items-start gap-3 rounded-xl border border-line bg-surface-2 p-3 text-start transition-colors hover:border-accent disabled:opacity-50 disabled:hover:border-line"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{s.label}</span>
                  <span className="block text-xs text-muted">{s.description}</span>
                </span>
                <span className="shrink-0 font-mono text-lg font-bold">{s.count}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title={L("Campaigns", "קמפיינים")}
        action={campaigns.length ? <Badge>{campaigns.length}</Badge> : undefined}
      >
        {sorted.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="size-8" />}
            title={L("No campaigns yet", "אין קמפיינים עדיין")}
            body={L(
              "Pick an audience, write one message, then tap through the queue. WhatsApp or Messages opens with the text ready for each person.",
              "בוחרים קהל, כותבים הודעה אחת, ועוברים על התור. WhatsApp או ההודעות נפתחים עם הטקסט מוכן לכל אחד.",
            )}
            action={newBtn}
          />
        ) : (
          <>
          {sorted.length > 3 ? (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Segment
                label={L("Show", "הצג")}
                value={listFilter}
                onChange={setListFilter}
                options={[
                  { id: "all", label: `${L("All", "הכל")} ${sorted.length}` },
                  { id: "active", label: `${L("In progress", "בתהליך")} ${sorted.filter((c) => c.status !== "done").length}` },
                  { id: "done", label: `${L("Done", "הסתיימו")} ${sorted.filter((c) => c.status === "done").length}` },
                ]}
              />
              <label className="relative min-w-40 flex-1">
                <span className="sr-only">{L("Search campaigns", "חיפוש קמפיינים")}</span>
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
                <input type="search" className={cn(controlClass, "h-11 ps-9")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L("Search", "חיפוש")} />
              </label>
            </div>
          ) : null}
          {shown.length === 0 ? <p className="py-4 text-center text-sm text-muted">{L("No campaigns match.", "אין קמפיינים מתאימים.")}</p> : null}
          <ul className="grid gap-2 lg:grid-cols-2">
            {shown.map((c) => (
              <li key={c.id} className="min-w-0">
                <CampaignRow campaign={c} jobs={jobs} locale={locale} />
              </li>
            ))}
          </ul>
          </>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => ui.setReferral(true)}
          className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface p-4 text-start transition-colors hover:border-accent"
        >
          <QrIcon className="size-6 shrink-0 text-accent" />
          <span className="min-w-0">
            <span className="block font-bold">{L("Referral card", "כרטיס הפניה")}</span>
            <span className="block text-sm text-muted">{L("Text and a QR to your site or reviews", "טקסט וקוד QR לאתר או לביקורות")}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => ui.setOptOuts(true)}
          className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface p-4 text-start transition-colors hover:border-accent"
        >
          <Ban className="size-6 shrink-0 text-muted" />
          <span className="min-w-0">
            <span className="block font-bold">{L("Opt-out list", "רשימת הסרה")}</span>
            <span className="block text-sm text-muted">
              {optOutCount ? L("{n} people won't be messaged", "{n} אנשים לא יקבלו הודעות", { n: optOutCount }) : L("Nobody has opted out", "אף אחד לא ביקש הסרה")}
            </span>
          </span>
        </button>
      </div>

      {sheets}
    </>
  );
}

function CampaignRow({ campaign, jobs, locale }: { campaign: Campaign; jobs: Job[]; locale: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const openDetail = useMarketingUi((s) => s.openDetail);
  const openQueue = useMarketingUi((s) => s.openQueue);
  const p = progress(campaign);
  const result = useMemo(() => attribute(campaign, jobs), [campaign, jobs]);

  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3">
      <button type="button" className="block w-full text-start" onClick={() => openDetail(campaign.id)}>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate font-bold">{campaign.name}</span>
          <Badge tone={statusTone(campaign.status)}>{statusLabel(lang, campaign.status)}</Badge>
          {campaign.messageB?.trim() ? <Badge tone="navy">A/B</Badge> : null}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <ChannelIcon channel={campaign.channel} className="size-3.5" />
          <span>{channelLabel(lang, campaign.channel)}</span>
          <span>· {segmentLabel(campaign.segment, lang)}</span>
          <span>· {formatISODate(campaign.createdAt.slice(0, 10), locale)}</span>
        </span>
        <span className="mt-2 block">
          <ProgressBar pct={p.pct} tone={p.left === 0 ? "ok" : "accent"} />
        </span>
        <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs">
          <span className="text-muted">{L("{s} of {t} sent", "{s} מתוך {t} נשלחו", { s: p.sent, t: p.total })}</span>
          <span className={result.jobIds.length ? "font-bold text-ok" : "text-faint"}>
            {L("{n} booked", "{n} הזמינו", { n: result.jobIds.length })}
            {p.sent ? ` (${Math.round((result.jobIds.length / p.sent) * 100)}%)` : ""} · <span dir="ltr">{money(result.revenue)}</span>
          </span>
        </span>
      </button>
      {p.left > 0 ? (
        <Btn size="sm" tone={p.done ? "accent" : "outline"} className="mt-3 w-full" onClick={() => openQueue(campaign.id)}>
          <Send className="size-3.5" />
          {p.done ? L("Continue ({n} left)", "המשך ({n} נשארו)", { n: p.left }) : L("Start sending", "התחל לשלוח")}
        </Btn>
      ) : null}
    </div>
  );
}
