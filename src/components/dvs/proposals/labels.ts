import { KIND_INFO, kindOf } from "@/lib/dvs/proposals";
import { tx } from "@/lib/dvs/tx";
import type { ProposalLine, ProposalStatus, UiLang } from "@/lib/dvs/types";

export function kindLabel(lang: UiLang, kind: string) {
  const info = KIND_INFO[kindOf(kind)];
  return lang === "he" ? info.name.he : info.name.en;
}

export function kindBlurb(lang: UiLang, kind: string) {
  const info = KIND_INFO[kindOf(kind)];
  return lang === "he" ? info.blurb.he : info.blurb.en;
}

export function statusLabel(lang: UiLang, status: ProposalStatus) {
  switch (status) {
    case "draft":
      return tx(lang, "Draft", "טיוטה");
    case "sent":
      return tx(lang, "Sent", "נשלחה");
    case "accepted":
      return tx(lang, "Accepted", "התקבלה");
    case "declined":
      return tx(lang, "Declined", "נדחתה");
  }
}

export function statusTone(status: ProposalStatus): "plain" | "accent" | "ok" | "danger" {
  return status === "draft" ? "plain" : status === "sent" ? "accent" : status === "accepted" ? "ok" : "danger";
}

export function lineKindLabel(lang: UiLang, kind: ProposalLine["kind"]) {
  switch (kind) {
    case "part":
      return tx(lang, "Part", "חלק");
    case "labor":
      return tx(lang, "Labor", "עבודה");
    case "other":
      return tx(lang, "Other", "אחר");
  }
}
