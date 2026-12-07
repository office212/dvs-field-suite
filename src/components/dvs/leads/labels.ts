import type { LeadSource, LeadStatus, UiLang } from "@/lib/dvs/types";
import { tx } from "@/lib/dvs/tx";

export function stageLabel(lang: UiLang, stage: LeadStatus) {
  switch (stage) {
    case "new":
      return tx(lang, "New", "חדש");
    case "contacted":
      return tx(lang, "Contacted", "נוצר קשר");
    case "quoted":
      return tx(lang, "Quoted", "הצעת מחיר");
    case "won":
      return tx(lang, "Won", "נסגר");
    case "lost":
      return tx(lang, "Lost", "אבד");
  }
}

export function sourceLabel(lang: UiLang, source: LeadSource) {
  switch (source) {
    case "call":
      return tx(lang, "Phone call", "שיחת טלפון");
    case "google":
      return "Google";
    case "referral":
      return tx(lang, "Referral", "המלצה");
    case "yelp":
      return "Yelp";
    case "thumbtack":
      return "Thumbtack";
    case "facebook":
      return "Facebook";
    case "repeat":
      return tx(lang, "Repeat client", "לקוח חוזר");
    case "other":
      return tx(lang, "Other", "אחר");
  }
}

export function stageTone(stage: LeadStatus): "plain" | "accent" | "ok" | "danger" | "warn" {
  if (stage === "won") return "ok";
  if (stage === "lost") return "danger";
  if (stage === "quoted") return "warn";
  if (stage === "contacted") return "accent";
  return "plain";
}

/** Quick picks for "what do they need", stored in English for the job notes. */
export const NEED_PICKS: { en: string; he: string }[] = [
  { en: "Dryer vent cleaning", he: "ניקוי צנרת מייבש" },
  { en: "Dryer takes too long", he: "המייבש לא מייבש" },
  { en: "Bird nest / blocked hood", he: "קן / כיסוי חסום" },
  { en: "New vent / reroute", he: "צנרת חדשה / הסטה" },
  { en: "Inspection for buyer or landlord", he: "בדיקה לקונה או בעל נכס" },
  { en: "Building, several units", he: "בניין, כמה דירות" },
];
