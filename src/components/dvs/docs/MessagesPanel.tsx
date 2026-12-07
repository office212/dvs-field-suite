import { AlertTriangle, Check, Copy, MessageSquare, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { copyText, smsSegments, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { fillTemplate, jobVars, TEMPLATE_KEY_HELP, TEMPLATE_KEYS, TEMPLATE_LIBRARY, templateIssues, type LibraryTemplate } from "@/lib/dvs/templates";
import { useTx } from "@/lib/dvs/tx";
import type { Job, ReportLang } from "@/lib/dvs/types";
import { WhatsAppIcon } from "../ui";

type Group = "all" | LibraryTemplate["group"] | "mine";

/**
 * Message library: ready-made texts in the document language, previewed with
 * the chosen job's real values, one tap to copy, send, or keep as your own.
 */
export function MessagesPanel({ job, lang }: { job: Job; lang: ReportLang }) {
  const L = useTx();
  const uiLang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const upsert = useDvs((state) => state.upsert);
  const [group, setGroup] = useState<Group>("all");
  const [query, setQuery] = useState("");
  const vars: Record<string, string> = useMemo(() => ({ time: "10:00 AM", ...jobVars(job, settings) }), [job, settings]);

  const groups: { id: Group; label: string }[] = [
    { id: "all", label: L("All", "הכול") },
    { id: "booking", label: L("Booking", "תיאום") },
    { id: "money", label: L("Money", "כסף") },
    { id: "after", label: L("After the visit", "אחרי הביקור") },
    { id: "growth", label: L("Growth", "צמיחה") },
    { id: "mine", label: L("My templates", "התבניות שלי") },
  ];

  const items =
    group === "mine"
      ? templates.map((item) => ({ id: item.id, title: item.name, body: item.body, mine: true }))
      : TEMPLATE_LIBRARY.filter((item) => group === "all" || item.group === group).map((item) => ({
          id: item.id,
          title: uiLang === "he" ? item.name.he : item.name.en,
          body: item.body[lang],
          mine: templates.some((tpl) => tpl.id === `${item.id}-${lang}`),
        }));

  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((item) => `${item.title} ${item.body}`.toLowerCase().includes(q)) : items;

  return (
    <div className="space-y-4">
      <label className="relative block">
        <span className="sr-only">{L("Search messages", "חיפוש הודעות")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden="true" />
        <input
          type="search"
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={L("Search messages", "חיפוש הודעות")}
          className="h-11 w-full rounded-lg border border-line bg-surface ps-9 pe-3 text-sm"
        />
      </label>
      <div className="scroll-x -mx-1 flex gap-1 px-1">
        {groups.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={group === item.id}
            onClick={() => setGroup(item.id)}
            className={cn(
              "min-h-10 shrink-0 rounded-full border px-3 text-sm font-semibold whitespace-nowrap",
              group === item.id ? "border-navy bg-navy text-white" : "border-line bg-surface text-muted",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.length === 0 ? <li className="text-sm text-muted">{L("No messages match.", "אין הודעות מתאימות.")}</li> : null}
        {shown.map((item) => {
          const text = fillTemplate(item.body, vars);
          const issues = templateIssues(item.body, vars);
          const segments = smsSegments(text);
          return (
            <li key={item.id} className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">{item.title || L("Untitled", "ללא שם")}</p>
                <span className="shrink-0 font-mono text-[11px] text-faint">
                  {[...text].length} · {L("{n} SMS", "{n} SMS", { n: segments })}
                </span>
              </div>
              <p dir="auto" className="mt-2 flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm whitespace-pre-line">
                {text}
              </p>
              {issues.unknown.length || issues.empty.length ? (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-warn">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {issues.unknown.length ? L("Unknown: {list}", "לא מוכר: {list}", { list: issues.unknown.map((k) => `{${k}}`).join(" ") }) : null}
                    {issues.unknown.length && issues.empty.length ? " · " : null}
                    {issues.empty.length
                      ? L("Empty for this job: {list}", "ריק בעבודה הזו: {list}", { list: issues.empty.map((k) => `{${k}}`).join(" ") })
                      : null}
                  </span>
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (await copyText(text)) toast.success(L("Message copied", "ההודעה הועתקה"));
                    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold"
                >
                  <Copy className="size-4" aria-hidden="true" />
                  {L("Copy", "העתק")}
                </button>
                <a
                  href={whatsappUrl(job.clientPhone, text)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold"
                >
                  <WhatsAppIcon className="size-4" />
                  WhatsApp
                </a>
                <a
                  href={smsUrl(job.clientPhone, text)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold"
                >
                  <MessageSquare className="size-4" aria-hidden="true" />
                  SMS
                </a>
                {!item.mine ? (
                  <button
                    type="button"
                    onClick={() => {
                      const lib = TEMPLATE_LIBRARY.find((entry) => entry.id === item.id);
                      if (!lib) return;
                      const suffix = lang === "en" ? "" : ` (${lang.toUpperCase()})`;
                      upsert("templates", { id: `${lib.id}-${lang}`, name: `${lib.name.en}${suffix}`, body: lib.body[lang] });
                      toast.success(L("Added to your message templates", "נוסף לתבניות ההודעה שלך"));
                    }}
                    className="ms-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-bold text-accent"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {L("Keep", "שמור")}
                  </button>
                ) : group !== "mine" ? (
                  <span className="ms-auto inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-ok">
                    <Check className="size-4" aria-hidden="true" />
                    {L("In your templates", "בתבניות שלך")}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <details className="rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer text-sm font-bold">{L("Placeholders you can use", "משתנים שאפשר להשתמש בהם")}</summary>
        <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
          {TEMPLATE_KEYS.map((key) => (
            <div key={key} className="flex items-baseline gap-2">
              <dt className="font-mono text-xs text-accent" dir="ltr">{`{${key}}`}</dt>
              <dd className="min-w-0 truncate text-muted">
                {uiLang === "he" ? TEMPLATE_KEY_HELP[key].he : TEMPLATE_KEY_HELP[key].en}
                {vars[key] ? <span className="text-faint"> · {vars[key]}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
