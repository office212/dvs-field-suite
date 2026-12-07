import { Ban, Check, PartyPopper, SkipForward, Undo2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { markRecipient, messageFor, openUrl, pendingIndex, previousHandled, progress, resetRecipient } from "@/lib/dvs/campaigns";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Campaign } from "@/lib/dvs/types";
import { Btn, Sheet } from "../ui";
import { ChannelIcon, ProgressBar, channelLabel, openLabel } from "./labels";
import { useMarketingUi } from "./state";

/**
 * The guided send queue: one recipient at a time, a big button that opens
 * WhatsApp / Messages / email with the text filled in, then Sent or Skip.
 * Desktop: Enter opens and marks sent, S skips, Backspace goes back.
 */
export function SendQueue() {
  const id = useMarketingUi((s) => s.queueId);
  const campaign = useDvs((s) => s.campaigns.find((c) => c.id === id) ?? null);
  const close = useMarketingUi((s) => s.closeQueue);
  if (!id || !campaign) return null;
  return <QueueBody key={campaign.id} campaign={campaign} onClose={close} />;
}

function QueueBody({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const upsert = useDvs((s) => s.upsert);
  const setClientNote = useDvs((s) => s.setClientNote);
  const openDetail = useMarketingUi((s) => s.openDetail);
  const [opened, setOpened] = useState(false);

  const index = pendingIndex(campaign);
  const current = index >= 0 ? campaign.recipients[index] : null;
  const p = progress(campaign);
  const text = current ? messageFor(campaign, current, settings) : "";
  const url = current ? openUrl(campaign, current, settings) : "";

  const save = useCallback(
    (next: Campaign) => {
      upsert("campaigns", next);
      setOpened(false);
    },
    [upsert],
  );

  const sent = useCallback(() => {
    if (index < 0) return;
    save(markRecipient(campaign, index, "sent"));
  }, [campaign, index, save]);

  const skip = useCallback(() => {
    if (index < 0) return;
    save(markRecipient(campaign, index, "skipped"));
  }, [campaign, index, save]);

  const back = useCallback(() => {
    const prev = previousHandled(campaign, index);
    if (prev < 0) return;
    save(resetRecipient(campaign, prev));
  }, [campaign, index, save]);

  const openApp = useCallback(() => {
    if (!url) return;
    if (campaign.channel === "whatsapp") window.open(url, "_blank", "noopener");
    else window.location.href = url;
    setOpened(true);
  }, [url, campaign.channel]);

  const optOut = () => {
    if (!current || index < 0) return;
    const key = current.clientKey ?? current.key;
    setClientNote(key, { doNotContact: true });
    save(markRecipient(campaign, index, "skipped"));
    toast.success(L("{name} won't get marketing messages", "{name} לא יקבל יותר הודעות שיווק", { name: current.name || current.phone }), {
      action: { label: L("Undo", "בטל"), onClick: () => setClientNote(key, { doNotContact: false }) },
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // The palette or another overlay owns the keyboard while it is open.
      if (useDvs.getState().overlay) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (index < 0) return;
        openApp();
        sent();
      } else if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        event.stopPropagation();
        skip();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        event.stopPropagation();
        back();
      }
    };
    // Capture phase, so the app-wide single-key shortcuts don't also fire.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, openApp, sent, skip, back]);

  const contact = current ? (campaign.channel === "email" ? current.email : current.phone) : "";

  return (
    <Sheet open onClose={onClose} title={campaign.name} wide>
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 font-semibold">
              <ChannelIcon channel={campaign.channel} className="size-4" />
              {channelLabel(lang, campaign.channel)}
            </span>
            <span className="font-mono text-muted" dir="ltr">
              {p.done} / {p.total}
            </span>
          </div>
          <ProgressBar pct={p.pct} tone={p.left === 0 ? "ok" : "accent"} />
          <p className="mt-1 text-xs text-muted">
            {L("{s} sent · {k} skipped · {l} left", "{s} נשלחו · {k} דולגו · {l} נשארו", { s: p.sent, k: p.skipped, l: p.left })}
          </p>
        </div>

        {current ? (
          <>
            <div className="rounded-2xl border border-line bg-surface-2 p-4">
              <p className="text-xs font-bold tracking-widest text-faint uppercase">
                {L("Next up · {n} of {total}", "הבא בתור · {n} מתוך {total}", { n: index + 1, total: p.total })}
              </p>
              <p className="mt-1 truncate text-2xl font-extrabold">{current.name || L("No name", "ללא שם")}</p>
              <p className="truncate font-mono text-sm text-muted" dir="ltr">
                {contact}
              </p>
              <p
                className="mt-3 max-h-40 overflow-y-auto rounded-lg bg-surface p-3 text-sm leading-relaxed break-words whitespace-pre-wrap"
                dir={campaign.lang === "he" ? "rtl" : "ltr"}
              >
                {text}
              </p>
            </div>

            <a
              href={url}
              target={campaign.channel === "whatsapp" ? "_blank" : undefined}
              rel="noreferrer"
              onClick={() => setOpened(true)}
              className={cn(
                "flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-extrabold",
                opened ? "border border-line bg-surface-2 text-fg" : "bg-accent text-ink",
              )}
            >
              <ChannelIcon channel={campaign.channel} className="size-5" />
              {openLabel(lang, campaign.channel)}
            </a>

            <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
              <Btn size="lg" onClick={back} disabled={previousHandled(campaign, index) < 0} title={L("Back", "חזרה")}>
                <Undo2 className="size-4" />
                <span className="sr-only sm:not-sr-only">{L("Back", "חזרה")}</span>
              </Btn>
              <Btn size="lg" onClick={skip}>
                <SkipForward className="size-4" />
                {L("Skip", "דלג")}
              </Btn>
              <Btn size="lg" tone={opened ? "accent" : "outline"} onClick={sent}>
                <Check className="size-4" />
                {L("Sent, next", "נשלח, הבא")}
              </Btn>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={optOut} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-danger">
                <Ban className="size-4" />
                {L("Opt out this person", "הסר את האדם הזה")}
              </button>
              <p className="hidden text-xs text-faint sm:block">
                {L("Enter: open and mark sent · S: skip · Backspace: back", "Enter: פתח וסמן כנשלח · S: דלג · Backspace: חזרה")}
              </p>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-8 text-center">
            <PartyPopper className="mx-auto mb-2 size-8 text-ok" />
            <p className="text-lg font-extrabold">{L("All done", "סיימת")}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              {L(
                "{n} messages sent. Jobs these people book in the next 90 days will show up as results.",
                "נשלחו {n} הודעות. עבודות שהאנשים האלה יזמינו ב-90 הימים הקרובים יופיעו כתוצאות.",
                { n: p.sent },
              )}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {p.done > 0 ? (
                <Btn onClick={back}>
                  <Undo2 className="size-4" />
                  {L("Back", "חזרה")}
                </Btn>
              ) : null}
              <Btn
                tone="accent"
                onClick={() => {
                  onClose();
                  openDetail(campaign.id);
                }}
              >
                {L("See results", "לתוצאות")}
              </Btn>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
