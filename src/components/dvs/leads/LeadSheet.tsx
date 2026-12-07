import { CalendarPlus, FileSignature, MessageSquareText, Play, Trash2, TriangleAlert, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { formatISODate, todayISO } from "@/lib/dvs/calc";
import {
  LEAD_SOURCES,
  LEAD_STAGES,
  duplicateLead,
  followUpFor,
  heatOf,
  knownClientFor,
  leadScore,
  moveLead,
  phoneIndex,
  presetOf,
  type FollowUpPreset,
} from "@/lib/dvs/leads";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Lead } from "@/lib/dvs/types";
import { Btn, Field, NumberInput, Segment, Sheet, controlClass } from "../ui";
import { ConfirmSheet } from "./ConfirmSheet";
import { NEED_PICKS, sourceLabel, stageLabel } from "./labels";
import { useLeadActions } from "./actions";
import { useLeadsUi } from "./state";
import { prettyPhone } from "@/lib/dvs/scheduling";
import { kindFromText } from "@/lib/dvs/proposals";
import { startProposal } from "../proposals/state";

/**
 * Intake and edit in one sheet. New leads get the short phone-call form with
 * the name field focused; saved leads add status, note and the actions.
 */
export function LeadSheet() {
  const editing = useLeadsUi((s) => s.editing);
  const close = useLeadsUi((s) => s.close);
  if (!editing) return null;
  // Keyed so a fresh draft always starts from its own values.
  return <LeadForm key={editing.draft.id} initial={editing.draft} isNew={editing.isNew} onClose={close} />;
}

function LeadForm({ initial, isNew, onClose }: { initial: Lead; isNew: boolean; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const archive = useDvs((s) => s.archive);
  const leads = useDvs((s) => s.leads);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);
  const actions = useLeadActions();

  const [draft, setDraft] = useState<Lead>(initial);
  const [lostOpen, setLostOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const set = (partial: Partial<Lead>) => setDraft((d) => ({ ...d, ...partial }));

  const index = useMemo(() => phoneIndex(latestJobs(archive)), [archive]);
  const known = knownClientFor(draft.phone, index);
  const twin = duplicateLead(draft.phone, leads, draft.id);
  const today = todayISO();
  const preset = presetOf(draft.followUpOn, today);

  const presets: { id: FollowUpPreset; label: string }[] = [
    { id: "today", label: L("Today", "היום") },
    { id: "tomorrow", label: L("Tomorrow", "מחר") },
    { id: "3d", label: L("3 days", "3 ימים") },
    { id: "week", label: L("Next week", "שבוע הבא") },
    { id: "none", label: L("None", "בלי") },
  ];

  const valid = draft.name.trim().length > 0 || draft.phone.replace(/\D/g, "").length >= 7;

  const save = () => {
    if (!valid) {
      toast.error(L("Add a name or a phone first.", "צריך שם או טלפון."));
      return null;
    }
    const clean: Lead = { ...draft, name: draft.name.trim(), phone: draft.phone.trim(), address: draft.address.trim(), need: draft.need.trim() };
    upsert("leads", clean);
    return clean;
  };

  const addNeed = (text: string) => {
    const current = draft.need.trim();
    if (current.toLowerCase().includes(text.toLowerCase())) return;
    set({ need: current ? `${current}; ${text}` : text });
  };

  const footer = (
    <div className="flex gap-2 pb-3">
      <Btn className="flex-1" onClick={onClose}>
        {L("Cancel", "ביטול")}
      </Btn>
      <Btn
        className="flex-[2]"
        tone="accent"
        onClick={() => {
          if (save()) {
            toast.success(isNew ? L("Lead saved", "הליד נשמר") : L("Lead updated", "הליד עודכן"));
            onClose();
          }
        }}
      >
        {isNew ? L("Save lead", "שמור ליד") : L("Save", "שמור")}
      </Btn>
    </div>
  );

  return (
    <>
      <Sheet open onClose={onClose} title={isNew ? L("New lead", "ליד חדש") : draft.name || L("Lead", "ליד")} footer={footer}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (save()) onClose();
          }}
        >
          <Field label={L("Name", "שם")}>
            <input
              autoFocus={isNew}
              className={controlClass}
              value={draft.name}
              autoComplete="off"
              enterKeyHint="next"
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field label={L("Phone", "טלפון")}>
            <input
              dir="ltr"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              className={cn(controlClass, "font-mono")}
              value={draft.phone}
              onBlur={() => set({ phone: prettyPhone(draft.phone) })}
              onChange={(event) => set({ phone: event.target.value })}
            />
          </Field>

          {known ? (
            <div className="flex gap-2 rounded-lg border border-warn bg-warn-soft px-3 py-2 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
              <p>
                <span className="font-bold">{L("Existing client", "לקוח קיים")}: </span>
                {known.name || L("no name", "ללא שם")} ·{" "}
                {L("{n} visits, last {date}", "{n} ביקורים, אחרון {date}", { n: known.visits, date: formatISODate(known.lastDate, locale) })}
                {known.address ? <span className="block text-muted">{known.address}</span> : null}
                <span className="mt-1 flex flex-wrap gap-1.5">
                  {known.address && known.address !== draft.address ? (
                    <button type="button" className="min-h-9 rounded-md bg-surface px-2 text-xs font-bold text-fg" onClick={() => set({ address: known.address })}>
                      {L("Use this address", "השתמש בכתובת")}
                    </button>
                  ) : null}
                  {known.name && !draft.name.trim() ? (
                    <button type="button" className="min-h-9 rounded-md bg-surface px-2 text-xs font-bold text-fg" onClick={() => set({ name: known.name })}>
                      {L("Use the name", "השתמש בשם")}
                    </button>
                  ) : null}
                  {draft.source !== "repeat" ? (
                    <button type="button" className="min-h-9 rounded-md bg-surface px-2 text-xs font-bold text-fg" onClick={() => set({ source: "repeat" })}>
                      {L("Mark as repeat client", "סמן כלקוח חוזר")}
                    </button>
                  ) : null}
                </span>
              </p>
            </div>
          ) : null}
          {twin ? (
            <div className="flex gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-muted" />
              <p>
                {L("Already an open lead: {name} ({stage})", "כבר קיים ליד פתוח: {name} ({stage})", {
                  name: twin.name || twin.phone,
                  stage: stageLabel(lang, twin.status),
                })}
                <button type="button" className="ms-2 min-h-9 font-bold text-accent" onClick={() => useLeadsUi.getState().edit(twin, false)}>
                  {L("Open it", "פתח")}
                </button>
              </p>
            </div>
          ) : null}

          <Field label={L("Address", "כתובת")}>
            <input className={controlClass} value={draft.address} autoComplete="off" onChange={(event) => set({ address: event.target.value })} />
          </Field>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-muted">{L("Source", "מקור")}</span>
            <Segment
              label={L("Source", "מקור")}
              value={draft.source}
              options={LEAD_SOURCES.map((id) => ({ id, label: sourceLabel(lang, id) }))}
              onChange={(source) => set({ source })}
            />
          </div>

          <Field label={draft.source === "referral" ? L("Referred by", "הומלץ על ידי") : L("Source detail (optional)", "פרט מקור (לא חובה)")}>
            <input
              className={controlClass}
              value={draft.sourceDetail ?? ""}
              placeholder={draft.source === "referral" ? L("Neighbour, past client…", "שכן, לקוח קודם…") : L("Which ad, which listing…", "איזו מודעה, איזה דף…")}
              onChange={(event) => set({ sourceDetail: event.target.value || undefined })}
            />
          </Field>

          <Field label={L("What they need", "מה צריך")}>
            <textarea className={cn(controlClass, "h-20 py-2")} value={draft.need} onChange={(event) => set({ need: event.target.value })} />
          </Field>
          <div className="-mt-2 flex flex-wrap gap-1.5">
            {NEED_PICKS.map((pick) => (
              <button
                key={pick.en}
                type="button"
                className="min-h-11 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold text-muted hover:text-fg"
                onClick={() => addNeed(pick.en)}
              >
                + {lang === "he" ? pick.he : pick.en}
              </button>
            ))}
          </div>

          <Field label={L("Estimated value ($)", "ערך משוער ($)")}>
            <NumberInput value={draft.value} step={10} onChange={(value) => set({ value: Math.max(0, value) })} />
          </Field>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-muted">{L("Follow up", "מעקב")}</span>
            <Segment<FollowUpPreset | "custom">
              label={L("Follow up", "מעקב")}
              value={preset ?? "custom"}
              options={presets}
              onChange={(id) => {
                if (id !== "custom") set({ followUpOn: followUpFor(id, today) });
              }}
            />
            <input
              dir="ltr"
              type="date"
              aria-label={L("Follow-up date", "תאריך מעקב")}
              className={cn(controlClass, "mt-2")}
              value={draft.followUpOn ?? ""}
              onChange={(event) => set({ followUpOn: event.target.value || null })}
            />
          </div>

          {!isNew ? (
            <>
              <div>
                <span className="mb-1.5 block text-sm font-medium text-muted">{L("Stage", "שלב")}</span>
                <Segment
                  label={L("Stage", "שלב")}
                  value={draft.status}
                  options={LEAD_STAGES.map((id) => ({ id, label: stageLabel(lang, id) }))}
                  onChange={(status) => setDraft((d) => moveLead(d, status))}
                />
              </div>
              <Field label={L("Note", "הערה")}>
                <textarea className={cn(controlClass, "h-24 py-2")} value={draft.note} onChange={(event) => set({ note: event.target.value })} />
              </Field>
            </>
          ) : null}
          {/* Lets Enter on a phone keyboard submit the form. */}
          <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
        </form>

        {!isNew ? (
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <p className="col-span-2 text-xs text-muted">
              {(() => {
                const score = leadScore(draft, Boolean(known), today);
                if (!score) return null;
                const heat = heatOf(score);
                return L("Lead score {n}/100 · {h}", "ציון ליד {n}/100 · {h}", {
                  n: score,
                  h: heat === "hot" ? L("hot", "חם") : heat === "warm" ? L("warm", "פושר") : L("cold", "קר"),
                });
              })()}
            </p>
            {draft.phone ? (
              <Btn
                className="col-span-2"
                onClick={() => {
                  const saved = save();
                  if (saved) useLeadsUi.getState().setReplyFor(saved);
                }}
              >
                <MessageSquareText className="size-4" />
                {L("Quick reply", "תגובה מהירה")}
              </Btn>
            ) : null}
            <Btn
              onClick={() => {
                const saved = save();
                if (saved) actions.book(saved);
              }}
            >
              <CalendarPlus className="size-4" />
              {L("Book", "קבע תור")}
            </Btn>
            <Btn
              onClick={() => {
                const saved = save();
                if (saved) actions.askStart(saved);
              }}
            >
              <Play className="size-4" />
              {L("Start visit", "התחל ביקור")}
            </Btn>
            <Btn
              className="col-span-2"
              onClick={() => {
                const saved = save();
                if (!saved) return;
                onClose();
                startProposal(kindFromText(saved.need), {
                  clientName: saved.name,
                  clientPhone: saved.phone,
                  clientAddress: saved.address,
                  note: saved.need,
                  leadId: saved.id,
                });
              }}
            >
              <FileSignature className="size-4" />
              {L("Write a proposal", "כתוב הצעת עבודה")}
            </Btn>
            {draft.status !== "lost" ? (
              <Btn tone="ghost" onClick={() => setLostOpen(true)}>
                <XCircle className="size-4" />
                {L("Mark lost", "סמן כאבוד")}
              </Btn>
            ) : (
              <span />
            )}
            <Btn tone="ghost" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="size-4" />
              {L("Delete", "מחק")}
            </Btn>
          </div>
        ) : null}
      </Sheet>

      <LostSheet
        open={lostOpen}
        onClose={() => setLostOpen(false)}
        onConfirm={(reason) => {
          const lost = moveLead({ ...draft }, "lost", reason);
          upsert("leads", lost);
          toast(L("Marked as lost", "סומן כאבוד"));
          onClose();
        }}
      />
      <ConfirmSheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={L("Delete this lead?", "למחוק את הליד?")}
        body={L("It leaves the pipeline and the stats. This can't be undone.", "הליד יימחק מהצינור ומהנתונים. אי אפשר לבטל.")}
        confirmLabel={L("Delete", "מחק")}
        danger
        onConfirm={() => {
          removeFrom("leads", draft.id);
          onClose();
        }}
      />
    </>
  );
}

const LOST_REASONS: { en: string; he: string }[] = [
  { en: "Price", he: "מחיר" },
  { en: "Went with someone else", he: "הלך למישהו אחר" },
  { en: "No answer", he: "לא עונה" },
  { en: "Not needed after all", he: "בסוף לא צריך" },
  { en: "Outside service area", he: "מחוץ לאזור שירות" },
];

export function LostSheet({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const [reason, setReason] = useState("");
  return (
    <ConfirmSheet
      open={open}
      onClose={() => {
        setReason("");
        onClose();
      }}
      title={L("Mark as lost", "סמן כאבוד")}
      body={L("Why didn't it happen? Optional, it goes into the note.", "למה זה לא יצא? לא חובה, נכנס להערה.")}
      confirmLabel={L("Mark lost", "סמן כאבוד")}
      danger
      onConfirm={() => {
        onConfirm(reason);
        setReason("");
      }}
    >
      <div className="mt-3 flex flex-wrap gap-1.5">
        {LOST_REASONS.map((r) => (
          <button
            key={r.en}
            type="button"
            aria-pressed={reason === r.en}
            onClick={() => setReason(r.en)}
            className={cn(
              "min-h-11 rounded-lg border px-3 text-sm font-semibold",
              reason === r.en ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
            )}
          >
            {lang === "he" ? r.he : r.en}
          </button>
        ))}
      </div>
      <input
        className={cn(controlClass, "mt-3")}
        placeholder={L("Or type a reason", "או כתוב סיבה")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </ConfirmSheet>
  );
}
