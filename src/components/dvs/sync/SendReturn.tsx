import { Send } from "lucide-react";
import { useMemo, useState } from "react";
import { todayISO } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { buildReturnPack, estimatePackSize, formatBytes, mediaCount, useCrew, type DateRange } from "@/lib/dvs/sync";
import { useTx } from "@/lib/dvs/tx";
import { Btn, Toggle } from "../ui";
import { CountRow, RangePicker, sendPack } from "./common";

export function SendReturn({ onDone }: { onDone: () => void }) {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const appointments = useDvs((state) => state.appointments);
  const expenses = useDvs((state) => state.expenses);
  const stock = useDvs((state) => state.stock);
  const leads = useDvs((state) => state.leads);
  const historyIds = useCrew((state) => state.historyIds);

  const [range, setRange] = useState<DateRange>(() => ({ from: todayISO(), to: todayISO() }));
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);

  // Both variants, so the photo switch can show what it costs.
  const { lean, full } = useMemo(
    () => ({ lean: buildReturnPack({ range, photos: false }), full: buildReturnPack({ range, photos: true }) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, archive, appointments, expenses, stock, leads, historyIds],
  );
  const pack = photos ? full : lean;
  const leanSize = estimatePackSize(lean).compressed;
  const fullSize = estimatePackSize(full).compressed;
  const media = mediaCount(full.jobs, full.expenses);
  const stockUsed = pack.stockUsed.reduce((sum, item) => sum + item.qty, 0);
  const empty = !pack.jobs.length && !pack.expenses.length && !pack.leads.length && !pack.appointments.length;

  async function send() {
    setBusy(true);
    const ok = await sendPack(pack);
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {L(
          "What you did in the field goes back to the office: saved jobs, appointment updates, expenses, parts used and new leads.",
          "מה שעשיתם בשטח חוזר למשרד: עבודות שנשמרו, עדכוני תורים, הוצאות, חלקים שנוצלו ולידים חדשים.",
        )}
      </p>
      <RangePicker value={range} onChange={setRange} />

      <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
        <Toggle
          on={photos}
          onChange={setPhotos}
          label={L("Include photos and receipts", "לצרף תמונות וקבלות")}
          hint={
            media
              ? L("{n} photos · about {full} instead of {lean}", "{n} תמונות · בערך {full} במקום {lean}", {
                  n: media,
                  full: formatBytes(fullSize),
                  lean: formatBytes(leanSize),
                })
              : L("No photos in these jobs.", "אין תמונות בעבודות האלה.")
          }
        />
      </div>

      <div className="divide-y divide-line rounded-xl border border-line px-3 py-1">
        <CountRow label={L("Saved jobs", "עבודות שמורות")} value={pack.jobs.length} />
        <CountRow label={L("Appointments", "תורים")} value={pack.appointments.length} hint={L("Status and which job closed each one", "סטטוס ואיזו עבודה סגרה כל תור")} />
        <CountRow label={L("Expenses", "הוצאות")} value={pack.expenses.length} />
        <CountRow label={L("Parts used", "חלקים שנוצלו")} value={stockUsed} />
        <CountRow label={L("New leads", "לידים חדשים")} value={pack.leads.length} />
        <CountRow label={L("File size, about", "גודל הקובץ, בערך")} value={formatBytes(photos ? fullSize : leanSize)} />
      </div>

      <div className="sticky bottom-0 -mx-4 border-t border-line bg-surface px-4 pt-3 pb-1">
        <Btn tone="accent" size="lg" className="w-full" disabled={busy || empty} onClick={() => void send()}>
          <Send className="size-4" />
          {busy ? L("Packing…", "אורז…") : empty ? L("Nothing to send for these days", "אין מה לשלוח בימים האלה") : L("Send return pack", "שליחת חבילת חזרה")}
        </Btn>
      </div>
    </div>
  );
}
