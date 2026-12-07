import { todayISO } from "@/lib/dvs/calc";
import type { DocPrefs, Job, Settings } from "@/lib/dvs/types";

/** Document preferences with defaults filled in (older saves have none). */
export function docPrefs(settings: Pick<Settings, "docPrefs">): Required<DocPrefs> {
  const p = settings.docPrefs ?? {};
  const int = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    invoicePrefix: (p.invoicePrefix ?? "").trim().slice(0, 12),
    netDays: int(p.netDays ?? 15, 15, 0, 120),
    estimateDays: int(p.estimateDays ?? 30, 30, 1, 365),
    taxId: (p.taxId ?? "").trim().slice(0, 40),
    invoiceNote: (p.invoiceNote ?? "").slice(0, 600),
    invoiceTerms: (p.invoiceTerms ?? "").slice(0, 1200),
    warrantyMonths: int(p.warrantyMonths ?? 12, 12, 1, 120),
  };
}

/** Invoice number: the optional prefix in front of the job number ("INV-" + "DVS-1042"). */
export function invoiceNumber(job: Pick<Job, "id">, settings: Pick<Settings, "docPrefs">) {
  const prefix = docPrefs(settings).invoicePrefix;
  return prefix && !job.id.startsWith(prefix) ? `${prefix}${job.id}` : job.id;
}

/** Whole days an invoice is past its due date (0 when not yet due). */
export function daysPastDue(dueISO: string, today = todayISO()) {
  const a = Date.parse(`${dueISO}T12:00:00`);
  const b = Date.parse(`${today}T12:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Safe file name for "Save as PDF": "Invoice INV-DVS-1042 Leah Cohen". */
export function pdfTitle(parts: (string | null | undefined)[]) {
  return parts
    .map((part) => (part ?? "").replace(/[\\/:*?"<>|#]+/g, " ").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .slice(0, 120);
}

/** Print with a meaningful document title, so the saved PDF gets a real file name. */
export function printAs(title: string) {
  const previous = document.title;
  if (title) document.title = title;
  const restore = () => {
    document.title = previous;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
  // Browsers without afterprint (older iOS) still get the title back.
  setTimeout(restore, 4000);
}
