import { toast } from "sonner";
import { formatUsPhone, money, roundedDiscount, totals } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { buildReport, explainPriceText } from "@/lib/dvs/report";
import { copyText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import { lastPricedVisit, plainText, reviewsDue } from "./logic";
import { samePriceAs } from "./intake";

/** Palette commands for the visit flow (⌘K). */
registerCommands((lang) => {
  const L = (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);
  const s = useDvs.getState();
  const group = L("Visit", "ביקור");
  const done = (ok: boolean) => toast[ok ? "success" : "error"](ok ? L("Copied", "הועתק") : L("Copy failed", "ההעתקה נכשלה"));
  const out = [
    {
      id: "visit-copy-plain",
      group,
      title: L("Copy the report as plain text", "העתק את הדו״ח כטקסט פשוט"),
      keywords: "copy plain text report email no bold העתק טקסט דוח",
      run: () => {
        const st = useDvs.getState();
        void copyText(plainText(buildReport(st.job, st.reportLang, st.settings))).then(done);
      },
    },
    {
      id: "visit-explain-price",
      group,
      title: L("Copy the price explanation", "העתק את הסבר המחיר"),
      keywords: "explain price breakdown why customer הסבר מחיר פירוט",
      run: () => {
        const st = useDvs.getState();
        void copyText(explainPriceText(st.job, st.job.customerLang ?? st.reportLang)).then(done);
      },
    },
    {
      id: "visit-round-5",
      group,
      title: L("Round the total down to $5", "עגל את הסכום ל-5$"),
      keywords: "round total price discount עגל סכום",
      run: () => {
        const st = useDvs.getState();
        const next = roundedDiscount(st.job, 5);
        if (next === null) return void toast(L("Already a round number", "כבר מספר עגול"));
        st.patch({ discountMode: "usd", discount: next });
        toast.success(L("Total is now {total}", "הסכום כעת {total}", { total: money(totals(useDvs.getState().job).total) }));
      },
    },
    {
      id: "visit-format-phone",
      group,
      title: L("Tidy the client's phone number", "סדר את מספר הטלפון של הלקוח"),
      keywords: "phone format number טלפון",
      run: () => {
        const st = useDvs.getState();
        st.patch({ clientPhone: formatUsPhone(st.job.clientPhone) });
      },
    },
  ];
  const last = lastPricedVisit(s.job, s.archive);
  if (last) {
    out.push({
      id: "visit-same-price",
      group,
      title: L("Same price as last time ({total})", "אותו מחיר כמו בפעם הקודמת ({total})", { total: money(last.total) }),
      keywords: "same price last time repeat אותו מחיר",
      run: () => useDvs.getState().patch(samePriceAs(last.job)),
    });
  }
  const due = reviewsDue(s.archive);
  if (due.length) {
    out.push({
      id: "visit-reviews-due",
      group,
      title: L("Review asks due ({n})", "בקשות ביקורת ממתינות ({n})", { n: due.length }),
      keywords: "review ask reminder google ביקורת תזכורת",
      run: () => useDvs.getState().setOverlay("jobs"),
    });
  }
  return out;
});
