import { Copy, Pause, Play, Printer, RefreshCw, Search, Trash2, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { addMonthsISO, formatISODate, money, todayISO } from "@/lib/dvs/calc";
import { buildClients, displayName, matchesClient, type Client } from "@/lib/dvs/crm";
import { PLAN_STATUSES, PLAN_TIERS, TIER_COVERS, nextVisit, perVisit, planSummary, renewalMessage, renewed, unitPrice, withTier } from "@/lib/dvs/plans";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { ServicePlan } from "@/lib/dvs/types";
import { ConfirmSheet } from "../leads/ConfirmSheet";
import { Btn, Field, NumberInput, Segment, Sheet, Toggle, WhatsAppIcon, controlClass } from "../ui";
import { statusLabel, tierLabel } from "./labels";
import { printPlanCard } from "./print";
import { usePlansUi } from "./state";

export function PlanSheet() {
  const editing = usePlansUi((s) => s.editing);
  const close = usePlansUi((s) => s.close);
  if (!editing) return null;
  return <PlanForm key={editing.draft.id} initial={editing.draft} isNew={editing.isNew} onClose={close} />;
}

function PlanForm({ initial, isNew, onClose }: { initial: ServicePlan; isNew: boolean; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const locale = localeOf(lang);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);

  const [draft, setDraft] = useState<ServicePlan>(initial);
  const [confirm, setConfirm] = useState<null | "cancel" | "delete">(null);
  const set = (partial: Partial<ServicePlan>) => setDraft((d) => ({ ...d, ...partial }));

  const landlord = draft.tier === "landlord";
  const next = nextVisit(draft);

  const valid = draft.clientName.trim().length > 0 || draft.clientPhone.replace(/\D/g, "").length >= 7;
  const datesBad = draft.renewDate <= draft.startDate;

  const save = (plan = draft) => {
    if (!valid) {
      toast.error(L("Add the client's name or phone first.", "צריך שם או טלפון של הלקוח."));
      return false;
    }
    if (plan.renewDate <= plan.startDate) {
      toast.error(L("The renewal date has to be after the start.", "תאריך החידוש חייב להיות אחרי ההתחלה."));
      return false;
    }
    upsert("plans", {
      ...plan,
      clientName: plan.clientName.trim(),
      clientPhone: plan.clientPhone.trim(),
      clientAddress: plan.clientAddress.trim(),
      visitsPerYear: Math.min(12, Math.max(1, Math.round(plan.visitsPerYear) || 1)),
      units: Math.max(1, Math.round(plan.units) || 1),
      price: Math.max(0, plan.price),
    });
    return true;
  };

  /** Status / renewal buttons save straight away, like the row buttons do. */
  const apply = (plan: ServicePlan, message: string) => {
    if (save(plan)) {
      setDraft(plan);
      toast.success(message);
    }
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
            toast.success(isNew ? L("Plan created", "התוכנית נוצרה") : L("Plan updated", "התוכנית עודכנה"));
            onClose();
          }
        }}
      >
        {isNew ? L("Create plan", "צור תוכנית") : L("Save", "שמור")}
      </Btn>
    </div>
  );

  return (
    <>
      <Sheet open onClose={onClose} title={isNew ? L("New maintenance plan", "תוכנית תחזוקה חדשה") : draft.clientName || L("Plan", "תוכנית")} footer={footer} wide>
        <div className="space-y-4">
          {isNew ? <ClientPicker onPick={(client) => set(fromClient(client, L("Client", "לקוח")))} /> : null}

          <div>
            <span className="mb-1.5 block text-sm font-medium text-muted">{L("Tier", "מסלול")}</span>
            <Segment
              label={L("Tier", "מסלול")}
              value={draft.tier}
              options={PLAN_TIERS.map((id) => ({ id, label: tierLabel(lang, id) }))}
              onChange={(tier) => setDraft((d) => withTier(d, tier))}
            />
            <p className="mt-1.5 text-xs text-faint">{lang === "he" ? TIER_COVERS[draft.tier].he : TIER_COVERS[draft.tier].en}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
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
          <Field label={landlord ? L("Building address", "כתובת הבניין") : L("Address", "כתובת")}>
            <input className={controlClass} value={draft.clientAddress} onChange={(event) => set({ clientAddress: event.target.value })} />
          </Field>

          {landlord ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={L("Units", "דירות")}>
                <NumberInput
                  value={draft.units}
                  step={1}
                  onChange={(value) => {
                    const units = Math.max(1, Math.round(value) || 1);
                    set({ units, price: Math.round(units * unitPrice(draft) * 100) / 100 });
                  }}
                />
              </Field>
              <Field label={L("Price per unit / year", "מחיר לדירה לשנה")}>
                <NumberInput
                  value={unitPrice(draft)}
                  step={5}
                  onChange={(value) => set({ price: Math.round(Math.max(0, value) * draft.units * 100) / 100 })}
                />
              </Field>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Field label={L("Price / year", "מחיר לשנה")}>
              <NumberInput value={draft.price} step={10} onChange={(value) => set({ price: Math.max(0, value) })} />
            </Field>
            <Field label={L("Visits / year", "ביקורים בשנה")}>
              <NumberInput value={draft.visitsPerYear} step={1} onChange={(value) => set({ visitsPerYear: Math.min(12, Math.max(1, Math.round(value) || 1)) })} />
            </Field>
          </div>
          <p className="-mt-2 text-xs text-muted">
            <span dir="ltr">{money(draft.price / 12)}</span> {L("a month", "לחודש")} · <span dir="ltr">{money(perVisit(draft))}</span> {L("per visit", "לביקור")}
            {next ? <> · {L("next visit {date}", "ביקור הבא {date}", { date: formatISODate(next, locale) })}</> : null}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <Field label={L("Start", "התחלה")}>
              <input
                dir="ltr"
                type="date"
                className={controlClass}
                value={draft.startDate}
                onChange={(event) => {
                  const startDate = event.target.value || todayISO();
                  set({ startDate, renewDate: addMonthsISO(startDate, 12) });
                }}
              />
            </Field>
            <Field label={L("Renews", "חידוש")}>
              <input
                dir="ltr"
                type="date"
                className={controlClass}
                value={draft.renewDate}
                onChange={(event) => set({ renewDate: event.target.value || addMonthsISO(draft.startDate, 12) })}
              />
            </Field>
          </div>
          {datesBad ? <p className="-mt-2 text-xs text-danger">{L("Renewal must come after the start date.", "החידוש חייב להיות אחרי תאריך ההתחלה.")}</p> : null}

          <Toggle
            on={draft.autoRenew}
            onChange={(autoRenew) => set({ autoRenew })}
            label={L("Auto-renew", "חידוש אוטומטי")}
            hint={L("Visits keep being scheduled past the renewal date", "הביקורים ממשיכים להיקבע אחרי תאריך החידוש")}
          />

          {!isNew ? (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-muted">{L("Status", "סטטוס")}</span>
              <Segment
                label={L("Status", "סטטוס")}
                value={draft.status}
                options={PLAN_STATUSES.map((id) => ({ id, label: statusLabel(lang, id) }))}
                onChange={(status) => set({ status, cancelledAt: status === "cancelled" ? (draft.cancelledAt ?? new Date().toISOString()) : undefined })}
              />
            </div>
          ) : null}

          <Field label={L("Note", "הערה")}>
            <textarea
              className={cn(controlClass, "h-20 py-2")}
              value={draft.note}
              placeholder={L("Access, super's number, which units…", "גישה, טלפון של האחראי, אילו דירות…")}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
        </div>

        {!isNew ? (
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-3">
            <Btn
              onClick={() =>
                apply(renewed(draft), L("Renewed until {date}", "חודש עד {date}", { date: formatISODate(addMonthsISO(draft.renewDate, 12), locale) }))
              }
            >
              <RefreshCw className="size-4" />
              {L("Renew", "חדש")}
            </Btn>
            {draft.status === "active" ? (
              <Btn onClick={() => apply({ ...draft, status: "paused" }, L("Plan paused", "התוכנית הושהתה"))}>
                <Pause className="size-4" />
                {L("Pause", "השהה")}
              </Btn>
            ) : (
              <Btn onClick={() => apply({ ...draft, status: "active", cancelledAt: undefined }, L("Plan active again", "התוכנית פעילה שוב"))}>
                <Play className="size-4" />
                {L("Resume", "הפעל")}
              </Btn>
            )}
            {draft.clientPhone ? (
              <a
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold"
                href={whatsappUrl(draft.clientPhone, renewalMessage(draft, settings))}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  const next = { ...draft, remindedAt: new Date().toISOString() };
                  setDraft(next);
                  save(next);
                }}
              >
                <WhatsAppIcon className="size-4" />
                {L("Renewal text", "הודעת חידוש")}
              </a>
            ) : null}
            <Btn
              onClick={() =>
                void copyText(planSummary(draft, settings)).then((ok) =>
                  ok ? toast.success(L("Plan summary copied", "סיכום התוכנית הועתק")) : toast.error(L("Could not copy", "ההעתקה נכשלה")),
                )
              }
            >
              <Copy className="size-4" />
              {L("Copy summary", "העתק סיכום")}
            </Btn>
            <Btn onClick={() => printPlanCard(draft, settings)}>
              <Printer className="size-4" />
              {L("Plan card", "כרטיס מנוי")}
            </Btn>
            {draft.status !== "cancelled" ? (
              <Btn tone="ghost" onClick={() => setConfirm("cancel")}>
                <XCircle className="size-4" />
                {L("Cancel plan", "בטל תוכנית")}
              </Btn>
            ) : null}
            <Btn tone="ghost" onClick={() => setConfirm("delete")}>
              <Trash2 className="size-4" />
              {L("Delete", "מחק")}
            </Btn>
          </div>
        ) : null}
      </Sheet>

      <ConfirmSheet
        open={confirm === "cancel"}
        onClose={() => setConfirm(null)}
        title={L("Cancel this plan?", "לבטל את התוכנית?")}
        body={L(
          "It stops counting toward recurring revenue and no more visits get scheduled. Booked appointments stay on the calendar.",
          "התוכנית תפסיק להיספר בהכנסה החוזרת ולא ייקבעו עוד ביקורים. תורים שכבר נקבעו נשארים ביומן.",
        )}
        confirmLabel={L("Cancel plan", "בטל תוכנית")}
        danger
        onConfirm={() => apply({ ...draft, status: "cancelled", autoRenew: false, cancelledAt: new Date().toISOString() }, L("Plan cancelled", "התוכנית בוטלה"))}
      />
      <ConfirmSheet
        open={confirm === "delete"}
        onClose={() => setConfirm(null)}
        title={L("Delete this plan?", "למחוק את התוכנית?")}
        body={L(
          "Deleting removes it from the history too. To keep the churn count honest, cancel instead.",
          "מחיקה מוחקת גם מההיסטוריה. כדי לשמור על נתוני נטישה נכונים, עדיף לבטל.",
        )}
        confirmLabel={L("Delete", "מחק")}
        danger
        onConfirm={() => {
          removeFrom("plans", draft.id);
          onClose();
        }}
      />
    </>
  );
}

function fromClient(client: Client, fallback: string): Partial<ServicePlan> {
  return {
    clientName: displayName(client, fallback),
    clientPhone: client.phones[0] ?? "",
    clientAddress: client.addresses[0] ?? "",
  };
}

/** Search past clients and copy their details into the plan. */
function ClientPicker({ onPick }: { onPick: (client: Client) => void }) {
  const L = useTx();
  const archive = useDvs((s) => s.archive);
  const notes = useDvs((s) => s.clientNotes);
  const months = useDvs((s) => s.settings.reminderMonths);
  const lang = useDvs((s) => s.settings.uiLang);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  const clients = useMemo(() => buildClients(latestJobs(archive), notes, months), [archive, notes, months]);
  const matches = useMemo(() => {
    if (!query.trim()) return [];
    return clients.filter((client) => matchesClient(client, query)).slice(0, 5);
  }, [clients, query]);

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
                  <span className="block truncate font-semibold">{displayName(client, lang === "he" ? "לקוח" : "Client")}</span>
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
