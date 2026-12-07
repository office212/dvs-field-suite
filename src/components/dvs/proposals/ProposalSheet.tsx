import { Check, CopyPlus, MessageSquare, PenLine, Play, Plus, Printer, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { formatISODate, money } from "@/lib/dvs/calc";
import { buildClients, displayName, matchesClient, type Client } from "@/lib/dvs/crm";
import {
  PROPOSAL_KINDS,
  copyOption,
  daysLeft,
  duplicateProposal,
  expiresOn,
  kindOf,
  markAccepted,
  markDeclined,
  markSent,
  optionTotals,
  proposalMessage,
  proposalValue,
  recommendedOption,
  reopen,
  withTemplate,
  type ProposalKind,
} from "@/lib/dvs/proposals";
import { copyText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Proposal, ReportLang } from "@/lib/dvs/types";
import { ConfirmSheet } from "../leads/ConfirmSheet";
import { Badge, Btn, Field, NumberInput, Segment, Sheet, WhatsAppIcon, controlClass } from "../ui";
import { kindBlurb, kindLabel, statusLabel, statusTone } from "./labels";
import { OptionEditor } from "./LineEditor";
import { SignSheet } from "./SignSheet";
import { useProposalsUi } from "./state";

const MSG_LANGS: { id: ReportLang; label: string }[] = [
  { id: "en", label: "EN" },
  { id: "es", label: "ES" },
  { id: "he", label: "עב" },
];

export function ProposalSheet() {
  const editing = useProposalsUi((s) => s.editing);
  const close = useProposalsUi((s) => s.close);
  if (!editing) return null;
  return <ProposalForm key={editing.draft.id} initial={editing.draft} isNew={editing.isNew} onClose={close} />;
}

type Confirm = null | "accept" | "decline" | "delete" | "template" | "job";

function ProposalForm({ initial, isNew: startedNew, onClose }: { initial: Proposal; isNew: boolean; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const locale = localeOf(lang);
  const stock = useDvs((s) => s.stock);
  const proposals = useDvs((s) => s.proposals);
  const leads = useDvs((s) => s.leads);
  const reportLang = useDvs((s) => s.reportLang);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);
  const edit = useProposalsUi((s) => s.edit);
  const print = useProposalsUi((s) => s.print);

  const [draft, setDraft] = useState<Proposal>(initial);
  const [isNew, setIsNew] = useState(startedNew);
  const [tab, setTab] = useState(() => (recommendedOption(initial) ?? initial.options[0])?.id ?? "");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [signing, setSigning] = useState(false);
  const [pendingKind, setPendingKind] = useState<ProposalKind | null>(null);
  const [msgLang, setMsgLang] = useState<ReportLang>(reportLang);
  const [pickId, setPickId] = useState<string>(initial.chosenOptionId ?? recommendedOption(initial)?.id ?? "");
  const set = (partial: Partial<Proposal>) => setDraft((d) => ({ ...d, ...partial }));

  const startJob = (id: string) => {
    useProposalsUi.getState().close();
    useDvs.getState().jobFromProposal(id);
    toast.success(L("Visit opened from the proposal", "נפתח ביקור מההצעה"));
  };

  const option = draft.options.find((item) => item.id === tab) ?? draft.options[0] ?? null;
  const decided = draft.status === "accepted" || draft.status === "declined";
  const valid = draft.clientName.trim().length > 0 || draft.clientPhone.replace(/\D/g, "").length >= 7;
  const left = daysLeft(draft);

  const clean = (p: Proposal): Proposal => ({
    ...p,
    clientName: p.clientName.trim(),
    clientPhone: p.clientPhone.trim(),
    clientAddress: p.clientAddress.trim(),
    title: p.title.trim() || initial.title,
    taxPct: Math.max(0, p.taxPct || 0),
    depositPct: Math.min(100, Math.max(0, p.depositPct || 0)),
    validDays: Math.max(1, Math.round(p.validDays) || 30),
  });

  const save = (p = draft, quiet = true) => {
    if (!valid) {
      toast.error(L("Add the client's name or phone first.", "צריך שם או טלפון של הלקוח."));
      return null;
    }
    const next = clean(p);
    upsert("proposals", next);
    setDraft(next);
    setIsNew(false);
    if (!quiet) toast.success(isNew ? L("Proposal saved", "ההצעה נשמרה") : L("Saved", "נשמר"));
    return next;
  };

  /** Sending moves a lead the proposal came from to "quoted" with the recommended price. */
  const afterSend = (sent: Proposal) => {
    const lead = sent.leadId ? leads.find((item) => item.id === sent.leadId) : undefined;
    if (lead && (lead.status === "new" || lead.status === "contacted")) {
      upsert("leads", { ...lead, status: "quoted", value: lead.value || Math.round(proposalValue(sent)) });
    }
  };

  const send = (how: "whatsapp" | "sms" | "copy") => {
    const saved = save();
    if (!saved) return;
    const text = proposalMessage(saved, settings, msgLang);
    const sent = markSent(saved);
    if (how === "copy") {
      void copyText(text).then((ok) => {
        if (!ok) {
          toast.error(L("Could not copy", "ההעתקה נכשלה"));
          return;
        }
        upsert("proposals", sent);
        setDraft(sent);
        afterSend(sent);
        toast.success(L("Copied. Marked as sent.", "הועתק. סומן כנשלח."));
      });
      return;
    }
    if (!saved.clientPhone.trim()) {
      toast.error(L("No phone number on this proposal.", "אין מספר טלפון בהצעה."));
      return;
    }
    window.open(how === "whatsapp" ? whatsappUrl(saved.clientPhone, text) : smsUrl(saved.clientPhone, text), "_blank", "noopener");
    upsert("proposals", sent);
    setDraft(sent);
    afterSend(sent);
    toast.success(L("Marked as sent", "סומן כנשלח"));
  };

  /** New drafts switch templates freely; saved ones ask before their lines get replaced. */
  const pickTemplate = (kind: ProposalKind) => {
    if (kindOf(draft.kind) === kind && isNew) return;
    if (!isNew) {
      setPendingKind(kind);
      setConfirm("template");
      return;
    }
    applyTemplate(kind);
  };

  const applyTemplate = (kind: ProposalKind) => {
    const next = withTemplate(draft, kind, stock);
    setDraft(next);
    setTab((recommendedOption(next) ?? next.options[0])?.id ?? "");
  };

  const addOption = () => {
    const base = option ?? draft.options[0];
    const fresh = base ? copyOption(base, L("Option {n}", "אפשרות {n}", { n: draft.options.length + 1 })) : null;
    if (!fresh) return;
    set({ options: [...draft.options, fresh] });
    setTab(fresh.id);
  };

  const footer = (
    <div className="flex gap-2 pb-3">
      <Btn className="flex-1" onClick={onClose}>
        {L("Close", "סגור")}
      </Btn>
      <Btn
        className="flex-[2]"
        tone="accent"
        onClick={() => {
          if (save(draft, false)) onClose();
        }}
      >
        {isNew ? L("Save proposal", "שמור הצעה") : L("Save", "שמור")}
      </Btn>
    </div>
  );

  const title = isNew ? L("New proposal", "הצעת עבודה חדשה") : `${draft.number} · ${draft.clientName || L("Proposal", "הצעה")}`;

  return (
    <>
      <Sheet open onClose={onClose} title={title} footer={footer} wide>
        <div className="space-y-5">
          {!isNew ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={statusTone(draft.status)}>{statusLabel(lang, draft.status)}</Badge>
              <span dir="ltr" className="font-mono text-xs text-muted">
                {draft.number}
              </span>
              {!decided ? (
                <span className={cn("text-xs", left < 0 ? "font-bold text-danger" : left <= 7 ? "font-bold text-warn" : "text-muted")}>
                  {left < 0
                    ? L("expired {date}", "פג תוקף {date}", { date: formatISODate(expiresOn(draft), locale) })
                    : L("valid until {date}", "בתוקף עד {date}", { date: formatISODate(expiresOn(draft), locale) })}
                </span>
              ) : null}
              {draft.jobId ? <Badge tone="ok">{L("Job {id}", "עבודה {id}", { id: draft.jobId })}</Badge> : null}
            </div>
          ) : null}

          <div>
            <span className="mb-1.5 block text-sm font-medium text-muted">{L("Type of work", "סוג העבודה")}</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PROPOSAL_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={kindOf(draft.kind) === kind}
                  title={kindBlurb(lang, kind)}
                  onClick={() => pickTemplate(kind)}
                  className={cn(
                    "min-h-11 min-w-0 rounded-lg border px-2.5 py-2 text-start text-sm font-semibold leading-tight transition-colors",
                    kindOf(draft.kind) === kind ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg hover:border-accent",
                  )}
                >
                  {kindLabel(lang, kind)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-faint">{kindBlurb(lang, draft.kind)}</p>
          </div>

          {isNew ? <ClientPicker onPick={(client) => set(fromClient(client, L("Client", "לקוח")))} /> : null}

          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label={L("Client name", "שם הלקוח")}>
              <input className={controlClass} value={draft.clientName} onChange={(event) => set({ clientName: event.target.value })} />
            </Field>
            <Field label={L("Phone", "טלפון")}>
              <input
                dir="ltr"
                type="tel"
                inputMode="tel"
                className={cn(controlClass, "font-mono")}
                value={draft.clientPhone}
                onChange={(event) => set({ clientPhone: event.target.value })}
              />
            </Field>
          </div>
          <Field label={L("Address", "כתובת")}>
            <input className={controlClass} value={draft.clientAddress} onChange={(event) => set({ clientAddress: event.target.value })} />
          </Field>
          <Field label={L("Proposal title", "כותרת ההצעה")}>
            <input className={controlClass} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
          </Field>

          <section className="min-w-0 space-y-3 rounded-xl border border-line p-3">
            <div className="scroll-x -mx-1 flex gap-1.5 px-1" role="tablist" aria-label={L("Options", "אפשרויות")}>
              {draft.options.map((item) => {
                const t = optionTotals(item, draft.taxPct, draft.depositPct);
                const on = option?.id === item.id;
                const chosen = draft.chosenOptionId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "min-h-12 shrink-0 rounded-lg border px-3 py-1.5 text-start transition-colors",
                      on ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
                    )}
                  >
                    <span className="flex items-center gap-1 text-sm font-bold">
                      {chosen ? <Check className="size-3.5 text-ok" /> : null}
                      {item.name || L("Option", "אפשרות")}
                    </span>
                    <span dir="ltr" className="block font-mono text-xs text-muted">
                      {money(t.total)}
                    </span>
                  </button>
                );
              })}
              {draft.options.length < 4 ? (
                <button
                  type="button"
                  onClick={addOption}
                  aria-label={L("Add option", "הוסף אפשרות")}
                  className="grid min-h-12 shrink-0 place-items-center rounded-lg border border-dashed border-line px-3 text-muted hover:text-fg"
                >
                  <Plus className="size-4" />
                </button>
              ) : null}
            </div>
            {option ? (
              <OptionEditor
                key={option.id}
                option={option}
                taxPct={draft.taxPct}
                depositPct={draft.depositPct}
                canRemove={draft.options.length > 1}
                onChange={(next) => set({ options: draft.options.map((item) => (item.id === next.id ? next : item)) })}
                onDuplicate={() => {
                  const copy = copyOption(option, `${option.name} (2)`);
                  set({ options: [...draft.options, copy] });
                  setTab(copy.id);
                }}
                onRemove={() => {
                  const rest = draft.options.filter((item) => item.id !== option.id);
                  set({ options: rest, chosenOptionId: draft.chosenOptionId === option.id ? null : draft.chosenOptionId });
                  setTab(rest[0]?.id ?? "");
                }}
              />
            ) : (
              <Btn className="w-full" onClick={() => applyTemplate("custom")}>
                <Plus className="size-4" />
                {L("Add an option", "הוסף אפשרות")}
              </Btn>
            )}
          </section>

          <div className="grid grid-cols-3 gap-3">
            <Field label={L("Tax %", "מס %")}>
              <NumberInput value={draft.taxPct} step={0.125} onChange={(taxPct) => set({ taxPct: Math.max(0, taxPct) })} />
            </Field>
            <Field label={L("Deposit %", "מקדמה %")}>
              <NumberInput value={draft.depositPct} step={5} onChange={(depositPct) => set({ depositPct: Math.min(100, Math.max(0, depositPct)) })} />
            </Field>
            <Field label={L("Valid days", "ימי תוקף")}>
              <NumberInput value={draft.validDays} step={1} onChange={(validDays) => set({ validDays: Math.max(1, Math.round(validDays) || 1) })} />
            </Field>
          </div>

          <Field label={L("Notes on the proposal", "הערות להצעה")}>
            <textarea
              className={cn(controlClass, "h-20 py-2")}
              value={draft.note}
              placeholder={L("Permit, access, what's not included…", "היתר, גישה, מה לא כלול…")}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>

          <section className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold">{L("Send to the client", "שליחה ללקוח")}</p>
              <Segment label={L("Message language", "שפת ההודעה")} value={msgLang} options={MSG_LANGS} onChange={setMsgLang} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Btn onClick={() => send("whatsapp")}>
                <WhatsAppIcon className="size-4" />
                <span className="truncate">WhatsApp</span>
              </Btn>
              <Btn onClick={() => send("sms")}>
                <MessageSquare className="size-4" />
                SMS
              </Btn>
              <Btn onClick={() => send("copy")}>
                <CopyPlus className="size-4" />
                {L("Copy", "העתק")}
              </Btn>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-3">
            {draft.status !== "accepted" ? (
              <Btn
                tone="outline"
                onClick={() => {
                  setPickId(draft.chosenOptionId ?? option?.id ?? recommendedOption(draft)?.id ?? "");
                  setConfirm("accept");
                }}
                disabled={draft.options.length === 0}
              >
                <Check className="size-4" />
                {L("Client said yes", "הלקוח אישר")}
              </Btn>
            ) : null}
            {draft.status !== "accepted" && draft.options.length > 0 ? (
              <Btn
                tone="accent"
                onClick={() => {
                  if (save()) setSigning(true);
                }}
              >
                <PenLine className="size-4" />
                {L("Sign on this phone", "חתימה בטלפון")}
              </Btn>
            ) : null}
            {draft.status !== "accepted" ? null : (
              <Btn
                tone="accent"
                onClick={() => {
                  if (save()) setConfirm("job");
                }}
              >
                <Play className="size-4" />
                {L("Start job", "התחל עבודה")}
              </Btn>
            )}
            {draft.status !== "declined" && draft.status !== "accepted" ? (
              <Btn onClick={() => setConfirm("decline")}>
                <X className="size-4" />
                {L("Client said no", "הלקוח סירב")}
              </Btn>
            ) : (
              <Btn
                onClick={() => {
                  // A reopened proposal is no longer signed.
                  const saved = save({ ...reopen(draft), signature: null, signedName: "" });
                  if (saved) toast(L("Proposal reopened", "ההצעה נפתחה מחדש"));
                }}
              >
                <RotateCcw className="size-4" />
                {L("Reopen", "פתח מחדש")}
              </Btn>
            )}
            <Btn
              onClick={() => {
                const saved = save();
                if (saved) print(saved.id);
              }}
            >
              <Printer className="size-4" />
              {L("Print / PDF", "הדפסה / PDF")}
            </Btn>
            {!isNew ? (
              <Btn
                onClick={() => {
                  const saved = save();
                  if (!saved) return;
                  const copy = duplicateProposal(saved, useDvs.getState().proposals);
                  upsert("proposals", copy);
                  toast.success(L("Copied as {n}", "שוכפל כ-{n}", { n: copy.number }));
                  edit(copy, false);
                }}
              >
                <CopyPlus className="size-4" />
                {L("Duplicate", "שכפל")}
              </Btn>
            ) : null}
            {!isNew ? (
              <Btn tone="ghost" onClick={() => setConfirm("delete")}>
                <Trash2 className="size-4" />
                {L("Delete", "מחק")}
              </Btn>
            ) : null}
          </section>
        </div>
      </Sheet>

      {signing ? (
        <SignSheet
          open
          proposal={draft}
          lang={msgLang}
          onClose={() => setSigning(false)}
          onSigned={(signed) => {
            const saved = save(signed);
            if (saved) {
              const picked = saved.options.find((item) => item.id === saved.chosenOptionId);
              toast.success(L("Signed and accepted: {name}", "נחתם והתקבל: {name}", { name: picked?.name ?? "" }), {
                action: { label: L("Start job", "התחל עבודה"), onClick: () => startJob(saved.id) },
              });
            }
          }}
        />
      ) : null}

      <ConfirmSheet
        open={confirm === "accept"}
        onClose={() => setConfirm(null)}
        title={L("Which option did they pick?", "איזו אפשרות הלקוח בחר?")}
        body={L("The proposal moves to accepted. You can open the job from it right after.", "ההצעה תסומן כהתקבלה, ומיד אחר כך אפשר לפתוח ממנה עבודה.")}
        confirmLabel={L("Mark accepted", "סמן כהתקבלה")}
        onConfirm={() => {
          const id = draft.options.some((item) => item.id === pickId) ? pickId : (draft.options[0]?.id ?? "");
          const saved = save(markAccepted(draft, id));
          if (saved) {
            const picked = saved.options.find((item) => item.id === id);
            toast.success(L("Accepted: {name}", "התקבלה: {name}", { name: picked?.name ?? "" }), {
              action: { label: L("Start job", "התחל עבודה"), onClick: () => startJob(saved.id) },
            });
          }
        }}
      >
        <div className="mt-3 space-y-1.5" role="radiogroup">
          {draft.options.map((item) => {
            const t = optionTotals(item, draft.taxPct, draft.depositPct);
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={pickId === item.id}
                onClick={() => setPickId(item.id)}
                className={cn(
                  "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-start",
                  pickId === item.id ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
                )}
              >
                <span className="min-w-0 truncate font-semibold">{item.name || L("Option", "אפשרות")}</span>
                <span dir="ltr" className="shrink-0 font-mono text-sm font-bold">
                  {money(t.total)}
                </span>
              </button>
            );
          })}
        </div>
      </ConfirmSheet>
      <ConfirmSheet
        open={confirm === "decline"}
        onClose={() => setConfirm(null)}
        title={L("Mark as declined?", "לסמן כנדחתה?")}
        body={L("It stays in the list for the win rate. You can reopen it later.", "ההצעה נשארת ברשימה לחישוב אחוז הסגירה. אפשר לפתוח אותה מחדש אחר כך.")}
        confirmLabel={L("Declined", "נדחתה")}
        danger
        onConfirm={() => {
          if (save(markDeclined(draft))) toast(L("Marked as declined", "סומנה כנדחתה"));
        }}
      />
      <ConfirmSheet
        open={confirm === "delete"}
        onClose={() => setConfirm(null)}
        title={L("Delete this proposal?", "למחוק את ההצעה?")}
        body={L("This can't be undone. To keep the win rate honest, mark it declined instead.", "אי אפשר לשחזר. כדי לשמור על אחוז סגירה נכון, עדיף לסמן כנדחתה.")}
        confirmLabel={L("Delete", "מחק")}
        danger
        onConfirm={() => {
          removeFrom("proposals", draft.id);
          toast(L("Proposal deleted", "ההצעה נמחקה"));
          onClose();
        }}
      />
      <ConfirmSheet
        open={confirm === "template"}
        onClose={() => {
          setConfirm(null);
          setPendingKind(null);
        }}
        title={L("Replace the options?", "להחליף את האפשרויות?")}
        body={L(
          "The options and their lines get replaced with the {kind} template. Client, terms and notes stay.",
          "האפשרויות והשורות יוחלפו בתבנית {kind}. פרטי הלקוח, התנאים וההערות נשארים.",
          { kind: pendingKind ? kindLabel(lang, pendingKind) : "" },
        )}
        confirmLabel={L("Replace", "החלף")}
        onConfirm={() => {
          if (pendingKind) applyTemplate(pendingKind);
        }}
      />
      <ConfirmSheet
        open={confirm === "job"}
        onClose={() => setConfirm(null)}
        title={draft.jobId ? L("Open another visit?", "לפתוח ביקור נוסף?") : L("Start the job?", "להתחיל את העבודה?")}
        body={
          draft.jobId
            ? L(
                "Job {id} was already opened from this proposal. The visit on screen gets replaced by a new one, so save it first if you still need it.",
                "כבר נפתחה עבודה {id} מההצעה הזו. הביקור שעל המסך יוחלף בביקור חדש, אז כדאי לשמור אותו קודם אם צריך.",
                { id: draft.jobId },
              )
            : L(
                "A new visit opens with the client and the accepted option's lines priced in. It replaces the visit on screen, so save that first if you still need it.",
                "ייפתח ביקור חדש עם פרטי הלקוח והשורות של האפשרות שנבחרה, כולל מחירים. הוא מחליף את הביקור שעל המסך, אז כדאי לשמור אותו קודם אם צריך.",
              )
        }
        confirmLabel={L("Start job", "התחל עבודה")}
        onConfirm={() => startJob(draft.id)}
      />
    </>
  );
}

function fromClient(client: Client, fallback: string): Partial<Proposal> {
  return {
    clientName: displayName(client, fallback),
    clientPhone: client.phones[0] ?? "",
    clientAddress: client.addresses[0] ?? "",
  };
}

/** Search past clients and copy their details into the proposal. */
function ClientPicker({ onPick }: { onPick: (client: Client) => void }) {
  const L = useTx();
  const archive = useDvs((s) => s.archive);
  const notes = useDvs((s) => s.clientNotes);
  const months = useDvs((s) => s.settings.reminderMonths);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  const clients = useMemo(() => buildClients(latestJobs(archive), notes, months), [archive, notes, months]);
  const matches = useMemo(() => (query.trim() ? clients.filter((client) => matchesClient(client, query)).slice(0, 5) : []), [clients, query]);

  if (clients.length === 0) return null;
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-3">
      <label className="relative block">
        <span className="mb-1.5 block text-sm font-medium text-muted">{L("From an existing client", "מלקוח קיים")}</span>
        <Search className="pointer-events-none absolute start-3 bottom-4 size-4 text-faint" />
        <input
          type="search"
          className={cn(controlClass, "ps-9")}
          value={query}
          placeholder={L("Name, phone or address", "שם, טלפון או כתובת")}
          onChange={(event) => {
            setQuery(event.target.value);
            setPicked(null);
          }}
        />
      </label>
      {matches.length && !picked ? (
        <ul className="mt-2 space-y-1">
          {matches.map((client) => (
            <li key={client.key}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-3"
                onClick={() => {
                  onPick(client);
                  setPicked(client.key);
                  setQuery(displayName(client, ""));
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{displayName(client, L("Client", "לקוח"))}</span>
                  <span className="block truncate text-xs text-muted">{client.addresses[0] ?? ""}</span>
                </span>
                <span className="shrink-0 text-xs text-faint">{L("{n} visits", "{n} ביקורים", { n: client.visitCount })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
