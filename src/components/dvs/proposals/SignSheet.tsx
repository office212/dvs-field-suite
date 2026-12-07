import { PenLine } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { money } from "@/lib/dvs/calc";
import { markAccepted, optionTotals, recommendedOption } from "@/lib/dvs/proposals";
import { useTx } from "@/lib/dvs/tx";
import type { Proposal, ReportLang } from "@/lib/dvs/types";
import { SignaturePad } from "../SignaturePad";
import { Btn, controlClass, Sheet } from "../ui";

/** What the client agrees to, in the language the proposal goes out in. */
const AGREE: Record<ReportLang, string> = {
  en: "I accept this option at the price shown and authorize the work. The deposit books the date; the balance is due when the work is done.",
  es: "Acepto esta opción al precio indicado y autorizo el trabajo. El depósito reserva la fecha; el saldo se paga al terminar el trabajo.",
  he: "אני מאשר/ת את האפשרות הזו במחיר המוצג ומאשר/ת את ביצוע העבודה. המקדמה משריינת את המועד; היתרה משולמת בסיום העבודה.",
};

/**
 * Accept and sign on the tech's phone: the client picks an option, types
 * their name and signs with a finger. The signature prints on the proposal.
 */
export function SignSheet({
  open,
  proposal,
  lang,
  onClose,
  onSigned,
}: {
  open: boolean;
  proposal: Proposal;
  lang: ReportLang;
  onClose: () => void;
  onSigned: (signed: Proposal) => void;
}) {
  const L = useTx();
  const [pick, setPick] = useState(proposal.chosenOptionId ?? recommendedOption(proposal)?.id ?? proposal.options[0]?.id ?? "");
  const [name, setName] = useState(proposal.signedName ?? proposal.clientName);
  const [signature, setSignature] = useState<string | null>(null);
  const ready = Boolean(pick && name.trim() && signature);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={L("Accept and sign", "אישור וחתימה")}
      footer={
        <div className="pb-3">
          <Btn
            tone="accent"
            size="lg"
            className="w-full"
            disabled={!ready}
            onClick={() => {
              onSigned({ ...markAccepted(proposal, pick), signature, signedName: name.trim() });
              onClose();
            }}
          >
            <PenLine className="size-4" />
            {L("Accept and sign", "אישור וחתימה")}
          </Btn>
        </div>
      }
    >
      <div className="space-y-4">
        <div role="radiogroup" aria-label={L("Option", "אפשרות")} className="space-y-2">
          {proposal.options.map((option, index) => {
            const totals = optionTotals(option, proposal.taxPct, proposal.depositPct);
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={pick === option.id}
                onClick={() => setPick(option.id)}
                className={cn(
                  "flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-2 text-start",
                  pick === option.id ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-xs text-muted">
                    {L("Option", "אפשרות")} {index + 1}
                  </span>
                  <span className="block font-bold">{option.name}</span>
                </span>
                <span className="shrink-0 text-end font-mono" dir="ltr">
                  <span className="block font-extrabold">{money(totals.total)}</span>
                  {totals.deposit > 0 ? (
                    <span className="block text-xs text-muted">
                      {L("Deposit {amount}", "מקדמה {amount}", { amount: money(totals.deposit) })}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <p dir={lang === "he" ? "rtl" : "ltr"} lang={lang} className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
          {AGREE[lang]}
        </p>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Client's name", "שם הלקוח")}</span>
          <input className={controlClass} dir="auto" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("Signature", "חתימה")}</p>
          <SignaturePad value={signature} onChange={setSignature} />
        </div>
      </div>
    </Sheet>
  );
}
