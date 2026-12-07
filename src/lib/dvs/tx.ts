import { useDvs } from "./store";
import type { UiLang } from "./types";

/**
 * Inline bilingual copy for the v4 screens: tx(lang, "Save", "שמור").
 * The original dictionary in i18n.ts still drives the visit flow and the
 * customer-facing text (which also has Spanish); newer screens keep their
 * copy next to the markup instead of growing that file forever.
 */
export function tx(lang: UiLang, en: string, he: string, vars?: Record<string, string | number>) {
  let s = lang === "he" ? he : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Hook form: const L = useTx(); L("Save", "שמור"). */
export function useTx() {
  const lang = useDvs((state) => state.settings.uiLang);
  return (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);
}

export function localeOf(lang: UiLang) {
  return lang === "he" ? "he-IL" : "en-US";
}
