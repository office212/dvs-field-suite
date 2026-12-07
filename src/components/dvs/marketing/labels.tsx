import { Mail, MessageSquare } from "lucide-react";
import { tx } from "@/lib/dvs/tx";
import type { Campaign, CampaignChannel, ReportLang, UiLang } from "@/lib/dvs/types";
import { WhatsAppIcon } from "../ui";

export const CHANNELS: CampaignChannel[] = ["whatsapp", "sms", "email"];

export function channelLabel(lang: UiLang, channel: CampaignChannel) {
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "sms") return tx(lang, "Text (SMS)", "SMS");
  return tx(lang, "Email", "אימייל");
}

export function openLabel(lang: UiLang, channel: CampaignChannel) {
  if (channel === "whatsapp") return tx(lang, "Open WhatsApp", "פתח WhatsApp");
  if (channel === "sms") return tx(lang, "Open Messages", "פתח הודעות");
  return tx(lang, "Open email", "פתח אימייל");
}

export function ChannelIcon({ channel, className }: { channel: CampaignChannel; className?: string }) {
  if (channel === "whatsapp") return <WhatsAppIcon className={className} />;
  if (channel === "sms") return <MessageSquare className={className} />;
  return <Mail className={className} />;
}

export function statusLabel(lang: UiLang, status: Campaign["status"]) {
  if (status === "done") return tx(lang, "Done", "הסתיים");
  if (status === "sending") return tx(lang, "Sending", "בשליחה");
  return tx(lang, "Not started", "לא התחיל");
}

export function statusTone(status: Campaign["status"]) {
  return status === "done" ? ("ok" as const) : status === "sending" ? ("warn" as const) : ("plain" as const);
}

export const MESSAGE_LANGS: { id: ReportLang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
  { id: "he", label: "עברית" },
];

export function ProgressBar({ pct, tone = "accent" }: { pct: number; tone?: "accent" | "ok" }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={tone === "ok" ? "h-full bg-ok transition-all" : "h-full bg-accent transition-all"} style={{ width: `${pct}%` }} />
    </div>
  );
}
