import { Ban, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { isOptedOut } from "@/lib/dvs/campaigns";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { Btn, EmptyState, Sheet, controlClass } from "../ui";
import { useMarketingUi } from "./state";
import { useAudience } from "./useAudience";

/**
 * Do-not-contact list. Stored as clientNotes.doNotContact, the same flag the
 * Clients screen uses, so an opt-out sticks everywhere.
 */
export function OptOutSheet() {
  const open = useMarketingUi((s) => s.optOuts);
  const setOpen = useMarketingUi((s) => s.setOptOuts);
  if (!open) return null;
  return <OptOutBody onClose={() => setOpen(false)} />;
}

function OptOutBody({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const notes = useDvs((s) => s.clientNotes);
  const setClientNote = useDvs((s) => s.setClientNote);
  const audience = useAudience();
  const [query, setQuery] = useState("");

  const byKey = useMemo(() => new Map(audience.all.map((p) => [p.key, p])), [audience.all]);
  const listed = notes.filter((n) => n.doNotContact);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const digits = q.replace(/\D/g, "");
    return audience.all
      .filter((p) => !isOptedOut(p, audience.optOuts))
      .filter((p) => p.name.toLowerCase().includes(q) || (digits.length >= 3 && p.phone.replace(/\D/g, "").includes(digits)))
      .slice(0, 8);
  }, [query, audience]);

  const setFlag = (key: string, name: string, on: boolean) => {
    setClientNote(key, { doNotContact: on });
    toast.success(
      on
        ? L("{name} opted out", "{name} הוסר מהדיוור", { name })
        : L("{name} can get messages again", "{name} יכול לקבל הודעות שוב", { name }),
      { action: { label: L("Undo", "בטל"), onClick: () => setClientNote(key, { doNotContact: !on }) } },
    );
  };

  return (
    <Sheet open onClose={onClose} title={L("Opt-out list", "רשימת הסרה")}>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {L(
            "People here are left out of every campaign. Add anyone who asks you to stop.",
            "מי שברשימה לא ייכלל באף קמפיין. הוסף כל מי שביקש להפסיק.",
          )}
        </p>
        <label className="relative block">
          <span className="sr-only">{L("Find a person", "חיפוש")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={cn(controlClass, "ps-9")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L("Name or phone to opt out", "שם או טלפון להסרה")}
          />
        </label>
        {matches.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {matches.map((p) => (
              <li key={p.key} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.name || p.phone}</span>
                  <span className="block truncate text-xs text-muted" dir="ltr">
                    {p.phone}
                  </span>
                </span>
                <Btn size="sm" tone="danger" onClick={() => setFlag(p.key, p.name || p.phone, true)}>
                  <Ban className="size-3.5" />
                  {L("Opt out", "הסר")}
                </Btn>
              </li>
            ))}
          </ul>
        ) : null}

        {listed.length === 0 ? (
          <EmptyState title={L("Nobody has opted out", "אף אחד לא ביקש הסרה")} />
        ) : (
          <ul className="divide-y divide-line">
            {listed.map((n) => {
              const person = byKey.get(n.key);
              const label = person?.name || person?.phone || n.key.replace(/^[pan]:/, "");
              return (
                <li key={n.key} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{label}</span>
                    {person?.phone ? (
                      <span className="block truncate text-xs text-muted" dir="ltr">
                        {person.phone}
                      </span>
                    ) : null}
                  </span>
                  <Btn size="sm" onClick={() => setFlag(n.key, label, false)}>
                    <Undo2 className="size-3.5" />
                    {L("Allow again", "החזר")}
                  </Btn>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
