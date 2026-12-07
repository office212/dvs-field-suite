import { TIER_NAME } from "@/lib/dvs/plans";
import { tx } from "@/lib/dvs/tx";
import type { PlanStatus, PlanTier, UiLang } from "@/lib/dvs/types";

export function tierLabel(lang: UiLang, tier: PlanTier) {
  return lang === "he" ? TIER_NAME[tier].he : TIER_NAME[tier].en;
}

export function statusLabel(lang: UiLang, status: PlanStatus) {
  switch (status) {
    case "active":
      return tx(lang, "Active", "פעילה");
    case "paused":
      return tx(lang, "Paused", "מושהית");
    case "cancelled":
      return tx(lang, "Cancelled", "בוטלה");
  }
}

export function statusTone(status: PlanStatus): "ok" | "warn" | "danger" {
  return status === "active" ? "ok" : status === "paused" ? "warn" : "danger";
}
