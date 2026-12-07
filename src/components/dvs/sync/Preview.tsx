import { AlertTriangle, Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { flushStorage } from "@/lib/dvs/idb";
import { useDvs } from "@/lib/dvs/store";
import { applyPack, defaultChoices, type ChangeItem, type DiffGroup, type MergeChoices, type PackPreview } from "@/lib/dvs/sync";
import { useTx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { Badge, Btn, Segment } from "../ui";
import { fieldLabel, groupLabel, kindLabel, rangeLabel, stampLabel, valueLabel } from "./labels";

const LIST_LIMIT = 40;

export function Preview({ preview, onDone }: { preview: PackPreview; onDone: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const [choices, setChoices] = useState<MergeChoices>(() => defaultChoices(preview));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { pack } = preview;

  const groups = preview.groups.filter((g) => g.added.length + g.changed.length + g.conflicts.length + g.skipped.length > 0);
  const quiet = preview.groups.filter((g) => !groups.includes(g));
  const picked = groups.filter((g) => choices.groups[g.key] && g.added.length + g.changed.length + g.conflicts.length > 0);
  const sameCount = preview.groups.reduce((sum, g) => sum + g.unchanged, 0);

  function setGroup(key: DiffGroup["key"], on: boolean) {
    setChoices((c) => ({ ...c, groups: { ...c.groups, [key]: on } }));
  }

  function apply() {
    try {
      const result = applyPack(pack, choices);
      void flushStorage();
      const parts = Object.entries(result.groups).map(([key, n]) => `${groupLabel(lang, key as DiffGroup["key"])} ${n}`);
      toast.success(
        L("Pack applied: {added} new, {changed} updated", "החבילה מוזגה: {added} חדשים, {changed} עודכנו", { added: result.added, changed: result.changed }),
        { description: parts.join(" · ") || undefined },
      );
      onDone();
    } catch {
      toast.error(L("Could not apply the pack. Nothing was changed.", "לא ניתן למזג את החבילה. שום דבר לא השתנה."));
    }
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-line bg-surface-2 px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{kindLabel(lang, pack.kind)}</Badge>
          <span className="text-sm font-bold">{pack.from || L("Unnamed sender", "שולח ללא שם")}</span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {rangeLabel(lang, pack.range)} · {L("made", "נוצרה")} {stampLabel(lang, pack.createdAt)}
        </p>
      </div>

      {preview.appliedAt ? (
        <Note tone="warn">
          {L(
            "You already applied this pack on {when}. Applying again won't duplicate anything, but stock would be taken off twice, so that part is off.",
            "החבילה הזו כבר מוזגה ב-{when}. מיזוג חוזר לא ישכפל כלום, אבל המלאי היה יורד פעמיים, לכן החלק הזה כבוי.",
            { when: stampLabel(lang, preview.appliedAt) },
          )}
        </Note>
      ) : null}
      {preview.dropped ? (
        <Note tone="warn">
          {L("{n} items in the file were damaged or invalid and were left out.", "{n} פריטים בקובץ היו פגומים או לא תקינים והושמטו.", { n: preview.dropped })}
        </Note>
      ) : null}

      {groups.length ? (
        <ul className="grid gap-2">
          {groups.map((g) => {
            const actionable = g.added.length + g.changed.length + g.conflicts.length > 0;
            const on = Boolean(choices.groups[g.key]) && actionable;
            const expanded = openKey === g.key;
            return (
              <li key={g.key} className={cn("rounded-xl border", on ? "border-accent" : "border-line")}>
                <div className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-accent"
                    checked={on}
                    disabled={!actionable}
                    aria-label={groupLabel(lang, g.key)}
                    onChange={(event) => setGroup(g.key, event.target.checked)}
                  />
                  <button
                    type="button"
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-start"
                    aria-expanded={expanded}
                    onClick={() => setOpenKey(expanded ? null : g.key)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{groupLabel(lang, g.key)}</span>
                      <span className="mt-0.5 flex flex-wrap gap-1">
                        {g.added.length ? <Badge tone="ok">{L("{n} new", "{n} חדשים", { n: g.added.length })}</Badge> : null}
                        {g.changed.length ? <Badge tone="accent">{L("{n} changed", "{n} שינויים", { n: g.changed.length })}</Badge> : null}
                        {g.conflicts.length ? <Badge tone="danger">{L("{n} conflicts", "{n} התנגשויות", { n: g.conflicts.length })}</Badge> : null}
                        {g.skipped.length ? <Badge>{L("{n} skipped", "{n} מדולגים", { n: g.skipped.length })}</Badge> : null}
                      </span>
                    </span>
                    <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", expanded && "rotate-180")} />
                  </button>
                </div>
                {expanded ? (
                  <div className="grid gap-3 border-t border-line px-3 py-3">
                    {g.conflicts.length ? (
                      <div className="grid gap-2">
                        <p className="text-xs font-bold tracking-wide text-danger uppercase">{L("Saved on both phones", "נשמר בשני הטלפונים")}</p>
                        {g.conflicts.map((c) => (
                          <div key={c.jobId} className="rounded-lg bg-surface-2 p-2">
                            <p className="truncate text-sm font-semibold">{c.label}</p>
                            <p className="text-xs text-muted">
                              {L("Here", "כאן")}: {stampLabel(lang, c.localSavedAt)} · {L("In pack", "בחבילה")}: {stampLabel(lang, c.incomingSavedAt)}
                            </p>
                            <div className="mt-2">
                              <Segment
                                value={choices.conflicts[c.jobId] ?? "newest"}
                                onChange={(choice) => setChoices((s) => ({ ...s, conflicts: { ...s.conflicts, [c.jobId]: choice } }))}
                                options={[
                                  {
                                    id: "newest",
                                    label: c.incomingNewer ? L("Keep newest (pack)", "לשמור את החדש (מהחבילה)") : L("Keep newest (yours)", "לשמור את החדש (שלכם)"),
                                  },
                                  { id: "both", label: L("Keep both", "לשמור את שניהם") },
                                ]}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <ItemList lang={lang} title={L("New", "חדש")} items={g.added} />
                    <ItemList lang={lang} title={L("Changes", "שינויים")} items={g.changed} />
                    <ItemList
                      lang={lang}
                      title={g.key === "stock" ? L("Not in your stock list", "לא ברשימת המלאי שלכם") : L("Not applied, yours is newer", "לא ימוזג, אצלכם עדכני יותר")}
                      items={g.skipped}
                      muted
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <Note tone="ok">{L("You already have everything in this pack.", "כל מה שבחבילה כבר נמצא אצלכם.")}</Note>
      )}

      {sameCount || quiet.length ? (
        <p className="text-xs text-faint">
          {L("{n} items are already the same on this phone.", "{n} פריטים כבר זהים בטלפון הזה.", { n: sameCount })}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-4 grid gap-2 border-t border-line bg-surface px-4 pt-3 pb-1">
        <Btn tone="accent" size="lg" className="w-full" disabled={!picked.length} onClick={apply}>
          <Check className="size-4" />
          {L("Apply {n} groups", "מיזוג {n} קבוצות", { n: picked.length })}
        </Btn>
        <p className="text-center text-[11px] text-faint">
          {L("Merging adds and updates. It never deletes a job, expense, lead or appointment.", "המיזוג מוסיף ומעדכן. הוא אף פעם לא מוחק עבודה, הוצאה, ליד או תור.")}
        </p>
      </div>
    </div>
  );
}

function ItemList({ lang, title, items, muted }: { lang: UiLang; title: string; items: ChangeItem[]; muted?: boolean }) {
  if (!items.length) return null;
  const shown = items.slice(0, LIST_LIMIT);
  return (
    <div>
      <p className="mb-1 text-xs font-bold tracking-wide text-muted uppercase">{title}</p>
      <ul className={cn("grid gap-1", muted && "opacity-70")}>
        {shown.map((item, i) => (
          <li key={`${item.key}-${i}`} className="min-w-0 rounded-lg bg-surface-2 px-2 py-1.5 text-sm">
            <p className="truncate font-semibold">{item.name ? (lang === "he" ? item.name.he || item.name.en : item.name.en) : item.label}</p>
            {item.sub ? <p className="truncate text-xs text-muted">{item.sub}</p> : null}
            {item.renamedTo ? (
              <p className="text-xs text-warn">
                {lang === "he" ? "המספר תפוס כאן, יישמר בתור " : "That number is taken here, saved as "}
                <span dir="ltr" className="font-mono">{item.renamedTo}</span>
              </p>
            ) : null}
            {item.changes?.length ? (
              <ul className="mt-0.5 grid gap-0.5">
                {item.changes.map((change) => (
                  <li key={change.field} className="text-xs break-words text-muted">
                    <span className="font-semibold text-fg">{fieldLabel(lang, change.field)}:</span>{" "}
                    {change.from ? (
                      <>
                        <span className="line-through">{clip(valueLabel(lang, change.field, change.from))}</span>
                        {" → "}
                      </>
                    ) : null}
                    <span>{clip(valueLabel(lang, change.field, change.to))}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {items.length > shown.length ? (
        <p className="mt-1 text-xs text-faint">{lang === "he" ? `ועוד ${items.length - shown.length}` : `and ${items.length - shown.length} more`}</p>
      ) : null}
    </div>
  );
}

const clip = (s: string) => (s.length > 120 ? `${s.slice(0, 117)}…` : s);

function Note({ tone, children }: { tone: "warn" | "ok"; children: React.ReactNode }) {
  return (
    <div className={cn("flex gap-2 rounded-xl px-3 py-2 text-sm", tone === "warn" ? "bg-warn-soft text-fg" : "bg-ok-soft text-fg")}>
      {tone === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" /> : <Check className="mt-0.5 size-4 shrink-0 text-ok" />}
      <span>{children}</span>
    </div>
  );
}
