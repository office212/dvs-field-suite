import { BRAND } from "@/lib/dvs/brand";
import type { ReactNode } from "react";
import { money } from "@/lib/dvs/calc";
import { COMPANY } from "@/lib/dvs/content";
import type { ReportLang, Settings } from "@/lib/dvs/types";
import { docPrefs } from "./prefs";
import { d } from "./strings";

/**
 * Building blocks shared by every printable document: a letter-size sheet,
 * the letterhead, party blocks, an items table, totals and signature lines.
 * Paper tokens keep documents light in both app themes.
 */

const STAMP_TONE = {
  ok: "border-paper-ok-ink/25 text-paper-ok-ink/20",
  danger: "border-paper-danger-ink/30 text-paper-danger-ink/25",
  muted: "border-paper-muted/25 text-paper-muted/20",
} as const;

export function Page({
  lang,
  watermark,
  watermarkTone = "ok",
  children,
}: {
  lang: ReportLang;
  watermark?: string;
  /** PAID is green, OVERDUE red, EXPIRED grey. */
  watermarkTone?: keyof typeof STAMP_TONE;
  children: ReactNode;
}) {
  return (
    <article
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
      className={`doc-paper relative mx-auto w-full max-w-[816px] overflow-hidden rounded-lg border border-paper-line bg-paper px-5 py-6 text-sm text-paper-ink shadow-sm sm:px-10 sm:py-10 ${lang === "he" ? "font-he" : ""}`}
    >
      {watermark ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
          <span
            className={`doc-watermark -rotate-[24deg] rounded-xl border-[6px] px-8 py-2 text-6xl font-black tracking-widest sm:text-8xl ${STAMP_TONE[watermarkTone]}`}
          >
            {watermark}
          </span>
        </div>
      ) : null}
      <div className="relative">{children}</div>
    </article>
  );
}

export function Letterhead({
  settings,
  lang,
  title,
  meta,
}: {
  settings: Settings;
  lang: ReportLang;
  title: string;
  meta: [string, string][];
}) {
  const contact = [settings.phone, settings.email].map((s) => s.trim()).filter(Boolean);
  const name = settings.businessName.trim() || COMPANY.name;
  // The built-in logo already spells the name; a custom logo or another business gets it in type.
  const showName = Boolean(settings.logo) || !/dryer\s*vent/i.test(name);
  const taxId = docPrefs(settings).taxId;
  return (
    <header className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-accent pb-5">
      <div className="min-w-0">
        <img src={settings.logo || BRAND.logo} alt={settings.businessName.trim() || COMPANY.name} className="h-20 w-auto max-w-[16rem] object-contain" />
        {showName ? <p className="mt-2 text-lg leading-tight font-extrabold">{name}</p> : null}
        <p className={showName ? "text-paper-muted" : "mt-2 text-paper-muted"}>{COMPANY.region}</p>
        {contact.length ? (
          <p className="mt-1" dir="ltr">
            {contact.join(" · ")}
          </p>
        ) : null}
        {settings.site.trim() ? (
          <p className="text-paper-muted" dir="ltr">
            {settings.site.trim()}
          </p>
        ) : null}
        {settings.licenseNo?.trim() ? (
          <p className="mt-1 font-mono text-xs text-paper-muted">
            {d(lang, "license")} {settings.licenseNo.trim()}
          </p>
        ) : null}
        {taxId ? (
          <p className="font-mono text-xs text-paper-muted">
            {d(lang, "taxId")} <bdi>{taxId}</bdi>
          </p>
        ) : null}
      </div>
      <div className="text-end">
        <h1 className="text-2xl font-black tracking-tight text-navy uppercase sm:text-3xl print:text-3xl">{title}</h1>
        <dl className="mt-2 grid grid-cols-[auto_auto] justify-end gap-x-4 gap-y-0.5 text-xs">
          {meta.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-paper-muted">{label}</dt>
              <dd className="font-mono font-semibold">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}

export function Party({ label, lines }: { label: string; lines: (string | null | undefined | false)[] }) {
  const shown = lines.filter((line): line is string => typeof line === "string" && line.trim() !== "");
  return (
    <div className="min-w-0">
      <p className="text-xs font-bold tracking-widest text-paper-muted uppercase">{label}</p>
      {shown.map((line, index) => (
        <p key={index} className={index === 0 ? "mt-1 text-base font-bold" : ""}>
          <bdi>{line}</bdi>
        </p>
      ))}
    </div>
  );
}

export function Items({
  lang,
  lines,
  compact,
}: {
  lang: ReportLang;
  lines: { id: string; name: string; price: number }[];
  /** Drop the unit price column (every line is qty 1 anyway). */
  compact?: boolean;
}) {
  const L = (key: Parameters<typeof d>[1]) => d(lang, key);
  return (
    <table className="mt-4 w-full border-collapse tabular-nums">
      <thead>
        <tr className="border-b-2 border-paper-ink text-xs tracking-wide uppercase">
          <th className="py-2 text-start font-bold">{L("description")}</th>
          <th className="w-12 py-2 text-center font-bold">{L("qty")}</th>
          {compact ? null : (
            <th className="hidden w-28 py-2 text-end font-bold sm:table-cell print:table-cell">{L("unitPrice")}</th>
          )}
          <th className="w-28 py-2 text-end font-bold">{L("amount")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.length === 0 ? (
          <tr>
            <td colSpan={4} className="py-3 text-paper-muted">
              {L("noLines")}
            </td>
          </tr>
        ) : null}
        {lines.map((line) => (
          <tr key={line.id} className="doc-row border-b border-paper-line align-top">
            <td className="py-2 pe-3">{line.name}</td>
            <td className="py-2 text-center font-mono">1</td>
            {compact ? null : (
              <td className="hidden py-2 text-end font-mono sm:table-cell print:table-cell" dir="ltr">
                {money(line.price)}
              </td>
            )}
            <td className="py-2 text-end font-mono font-semibold" dir="ltr">
              {money(line.price)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export type TotalRow = { label: string; value: string; strong?: boolean; tone?: "ok" | "danger" };

export function Totals({ rows }: { rows: TotalRow[] }) {
  return (
    <div className="doc-row mt-4 flex justify-end">
      <dl className="w-full max-w-xs space-y-1 tabular-nums">
        {rows.map((row) => (
          <div
            key={row.label}
            className={[
              "flex justify-between gap-4",
              row.strong ? "border-t-2 border-paper-ink pt-2 text-base font-extrabold" : "",
              row.tone === "ok" ? "text-paper-ok-ink" : row.tone === "danger" ? "text-paper-danger-ink" : "",
            ].join(" ")}
          >
            <dt>{row.label}</dt>
            <dd className="font-mono" dir="ltr">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="doc-row mt-6">
      <h2 className="mb-1.5 text-xs font-bold tracking-widest text-paper-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

export function SignatureLine({ label, image }: { label: string; image?: string | null }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex h-14 items-end border-b border-paper-ink">
        {image ? <img src={image} alt="" className="max-h-12" /> : null}
      </div>
      <p className="mt-1 text-xs text-paper-muted">{label}</p>
    </div>
  );
}

/** Closing line on every document: who to call, and the reference again for the last page. */
export function DocFooter({ settings, reference }: { settings: Settings; reference?: string }) {
  const name = settings.businessName.trim() || COMPANY.name;
  const parts = [name, settings.phone.trim(), settings.email.trim(), settings.site.trim().replace(/^https?:\/\//, "").replace(/\/$/, "")].filter(Boolean);
  return (
    <footer className="doc-row mt-8 flex flex-wrap items-baseline justify-between gap-2 border-t border-paper-line pt-2 text-[11px] text-paper-muted">
      <p dir="ltr">{parts.join(" · ")}</p>
      {reference ? (
        <p className="font-mono">
          <bdi>{reference}</bdi>
        </p>
      ) : null}
    </footer>
  );
}
