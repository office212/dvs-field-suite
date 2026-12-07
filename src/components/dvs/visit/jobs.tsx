import { BellRing, Download, PartyPopper, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money, totals } from "@/lib/dvs/calc";
import { download, jobsCsv } from "@/lib/dvs/exporters";
import { t } from "@/lib/dvs/i18n";
import { buildFollowUp, buildReport } from "@/lib/dvs/report";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { importBackup, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { backupNow } from "../Background";
import { controlClass, EmptyState, Segment, WhatsAppIcon } from "../ui";
import { reviewsDue } from "./logic";
import { useLang } from "./shared";

type JobFilter = "all" | "due" | "paid" | "estimate" | "open" | "review";
type JobSort = "saved" | "service" | "total" | "name";

export function JobsOverlay() {
  const lang = useLang();
  const archive = useDvs((state) => state.archive);
  const setOverlay = useDvs((state) => state.setOverlay);
  const setConfirm = useDvs((state) => state.setConfirm);
  const markArchivedPaid = useDvs((state) => state.markArchivedPaid);
  const duplicateJob = useDvs((state) => state.duplicateJob);
  const patchArchived = useDvs((state) => state.patchArchived);
  const L = useTx();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<JobFilter>("all");
  const [sort, setSort] = useState<JobSort>("saved");
  const searchRef = useRef<HTMLInputElement>(null);
  const due = useMemo(() => reviewsDue(archive), [archive]);
  const dueIds = useMemo(() => new Set(due.map((job) => job.id)), [due]);
  const needle = query.trim().toLowerCase();

  useEffect(() => {
    // Desktop: start typing right away. Phones: don't pop the keyboard.
    if (window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus();
  }, []);

  const items = archive
    .filter((entry) => {
      const job = entry.job;
      if (filter === "due" && !(job.payStatus === "due" && totals(job).balance > 0)) return false;
      if (filter === "paid" && job.payStatus !== "paid") return false;
      if (filter === "estimate" && job.payStatus !== "estimate") return false;
      if (filter === "open" && (job.stage === "closed" || job.payStatus === "paid")) return false;
      if (filter === "review" && !dueIds.has(job.id)) return false;
      if (!needle) return true;
      const blob = `${job.clientName} ${job.clientAddress} ${job.id} ${job.clientPhone} ${(job.tags ?? []).join(" ")} ${job.notes} ${job.dryerBrand ?? ""} ${job.dryerModel ?? ""}`.toLowerCase();
      return blob.includes(needle) || (needle.replace(/\D/g, "").length >= 4 && job.clientPhone.replace(/\D/g, "").includes(needle.replace(/\D/g, "")));
    })
    .sort((a, b) => {
      if (sort === "service") return a.job.serviceDate < b.job.serviceDate ? 1 : -1;
      if (sort === "total") return totals(b.job).total - totals(a.job).total;
      if (sort === "name") return a.job.clientName.localeCompare(b.job.clientName);
      return a.savedAt < b.savedAt ? 1 : -1;
    });
  const shownTotal = items.reduce((sum, entry) => sum + totals(entry.job).total, 0);

  return (
    <section className="no-print fixed inset-0 z-40 overflow-y-auto bg-bg" aria-label={t(lang, "jobs")}>
      <div className="mx-auto max-w-3xl px-4 py-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold">
            {t(lang, "jobs")} <span className="font-mono text-sm font-semibold text-faint">{archive.length}</span>
          </h2>
          <button type="button" className="grid size-11 place-items-center rounded-lg border border-line" onClick={() => setOverlay(null)} aria-label={t(lang, "close")}>
            <X className="size-5" />
          </button>
        </div>
        {due.length > 0 && filter !== "review" ? (
          <button
            type="button"
            className="press mb-3 flex min-h-12 w-full items-center gap-2 rounded-xl border border-accent bg-accent-soft px-3 text-start text-sm font-semibold"
            onClick={() => setFilter("review")}
          >
            <BellRing className="size-4 shrink-0 text-accent" />
            <span className="flex-1">{L("{n} review asks are due", "{n} בקשות ביקורת ממתינות", { n: due.length })}</span>
            <span className="text-xs text-accent">{L("Show", "הצג")}</span>
          </button>
        ) : null}
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            ref={searchRef}
            type="search"
            aria-label={t(lang, "search")}
            className={cn(controlClass, "ps-10 pe-11")}
            placeholder={t(lang, "search")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery("");
              }
            }}
          />
          {query ? (
            <button type="button" className="absolute end-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-faint" aria-label={L("Clear search", "נקה חיפוש")} onClick={() => setQuery("")}>
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold"
            onClick={() => {
              void backupNow().then((done) => {
                if (done) toast.success(lang === "he" ? "הגיבוי נשמר" : "Backup saved");
              });
            }}
          >
            <Download className="size-4" />
            {t(lang, "backupExport")}
          </button>
          <label className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold focus-within:border-accent">
            <Upload className="size-4" />
            {t(lang, "backupImport")}
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file
                  .text()
                  .then((text) => {
                    const count = importBackup(text);
                    toast.success(`${t(lang, "backupDone")} · ${t(lang, "jobsImported", { count })}`);
                  })
                  .catch(() => toast.error(t(lang, "backupFail")));
              }}
            />
          </label>
        </div>
        <div className="mt-3 space-y-2">
          <Segment
            label={L("Filter", "סינון")}
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all" as const, label: L("All", "הכול") },
              { id: "open" as const, label: L("Open", "פתוחות") },
              { id: "due" as const, label: L("Owes", "חייבים") },
              { id: "paid" as const, label: L("Paid", "שולם") },
              { id: "estimate" as const, label: L("Estimates", "הצעות") },
              ...(due.length ? [{ id: "review" as const, label: L("Review due ({n})", "ביקורת ({n})", { n: due.length }) }] : []),
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segment
              label={L("Sort", "מיון")}
              value={sort}
              onChange={setSort}
              options={[
                { id: "saved" as const, label: L("Last saved", "נשמר לאחרונה") },
                { id: "service" as const, label: L("Service date", "תאריך שירות") },
                { id: "total" as const, label: L("Amount", "סכום") },
                { id: "name" as const, label: L("Name", "שם") },
              ]}
            />
            <p className="font-mono text-xs text-muted" aria-live="polite">
              {items.length} · {money(shownTotal)}
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          {archive.length > 0 ? (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-accent"
              onClick={() => download(`dvs-jobs-${new Date().toISOString().slice(0, 10)}.csv`, jobsCsv(items.map((entry) => entry.job)), "text/csv")}
            >
              {L("Export these to CSV", "ייצוא הרשימה ל-CSV")}
            </button>
          ) : null}
          {archive.length > 0 ? (
            <button type="button" className="min-h-11 text-sm font-semibold text-danger" onClick={() => setConfirm({ kind: "clear" })}>
              {t(lang, "clearAll")}
            </button>
          ) : null}
        </div>
        <div className="mt-4 space-y-2 pb-16">
          {archive.length === 0 ? <EmptyState title={t(lang, "emptyJobs")} body={L("Finish a visit and tap Save on the Send step. It shows up here.", "סיים ביקור והקש שמור בשלב השליחה. הוא יופיע כאן.")} /> : null}
          {archive.length > 0 && items.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title={t(lang, "emptySearch")}
              action={
                <button
                  type="button"
                  className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  {L("Clear search and filter", "נקה חיפוש וסינון")}
                </button>
              }
            />
          ) : null}
          {items.map((entry) => {
            const sum = totals(entry.job);
            const reviewDue = dueIds.has(entry.job.id);
            return (
              <article key={entry.job.id + entry.savedAt} className={cn("rounded-xl border bg-surface p-3", reviewDue ? "border-accent" : "border-line")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex items-center gap-1.5 truncate font-bold">
                      {entry.job.clientName || t(lang, "valued")}
                      {entry.job.completedAt ? <PartyPopper className="size-3.5 shrink-0 text-accent" aria-label={L("Completed", "הושלם")} /> : null}
                    </h3>
                    <p className="truncate text-sm text-muted">{entry.job.clientAddress || entry.job.id}</p>
                    <p className="font-mono text-xs text-faint">
                      {entry.job.id} · {new Date(entry.savedAt).toLocaleString(lang === "he" ? "he-IL" : "en-US")}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="font-mono font-bold text-accent">{money(sum.total)}</p>
                    <p className={cn("mt-0.5 text-[11px] font-bold uppercase", entry.job.payStatus === "paid" ? "text-ok" : entry.job.payStatus === "due" ? "text-danger" : "text-faint")}>
                      {t(lang, entry.job.payStatus)}
                    </p>
                  </div>
                </div>
                {(entry.job.tags ?? []).length ? <p className="mt-1 truncate text-xs text-accent">{entry.job.tags.map((tag) => `#${tag}`).join(" ")}</p> : null}
                <div className="mt-3 flex gap-2">
                  <button type="button" className="h-11 flex-1 rounded-lg bg-accent text-sm font-bold text-ink" onClick={() => setConfirm({ kind: "load", id: entry.job.id })}>
                    {t(lang, "load")}
                  </button>
                  <button
                    type="button"
                    className="h-11 rounded-lg border border-line px-3 text-sm font-semibold"
                    onClick={() => {
                      void copyText(buildReport(entry.job, entry.job.customerLang ?? useDvs.getState().reportLang, useDvs.getState().settings)).then((ok) => {
                        toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail"));
                      });
                    }}
                  >
                    {t(lang, "copy")}
                  </button>
                  <button
                    type="button"
                    className="grid size-11 place-items-center rounded-lg border border-line text-danger"
                    onClick={() => setConfirm({ kind: "delete", id: entry.job.id })}
                    aria-label={`${t(lang, "delete")}: ${entry.job.clientName || entry.job.id}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!entry.job.clientPhone.trim()}
                  className={cn("mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg border text-sm font-semibold disabled:opacity-40", reviewDue ? "border-accent bg-accent-soft text-accent" : "border-line")}
                  onClick={() => {
                    const state = useDvs.getState();
                    window.open(whatsappUrl(entry.job.clientPhone, buildFollowUp(entry.job, entry.job.customerLang ?? state.reportLang, state.settings)), "_blank", "noopener,noreferrer");
                    patchArchived(entry.job.id, { reviewAskedAt: new Date().toISOString(), reviewRemindAt: null });
                  }}
                >
                  {reviewDue ? <BellRing className="size-4" /> : <WhatsAppIcon className="size-4" />}
                  {reviewDue ? L("Send the review ask now", "שלח עכשיו את בקשת הביקורת") : t(lang, "followUpTitle")}
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {entry.job.payStatus !== "paid" ? (
                    <button
                      type="button"
                      className="h-11 rounded-lg border border-ok text-xs font-bold text-ok"
                      onClick={() => {
                        markArchivedPaid(entry.job.id);
                        toast.success(L("Marked paid", "סומן כשולם"));
                      }}
                    >
                      {L("Mark paid", "סמן שולם")}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button type="button" className="h-11 rounded-lg border border-line text-xs font-bold" onClick={() => duplicateJob(entry.job.id)}>
                    {L("New visit, same client", "ביקור חדש לאותו לקוח")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
