import { Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { referralText } from "@/lib/dvs/campaigns";
import { copyText, shareText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { ReportLang } from "@/lib/dvs/types";
import { QrCode } from "../extras";
import { Btn, Field, Segment, Sheet, controlClass } from "../ui";
import { MESSAGE_LANGS } from "./labels";
import { useMarketingUi } from "./state";

type Target = "site" | "review";

/** A shareable referral card: short text plus a QR to the site or review page. */
export function ReferralCard() {
  const open = useMarketingUi((s) => s.referral);
  const setOpen = useMarketingUi((s) => s.setReferral);
  if (!open) return null;
  return <ReferralBody onClose={() => setOpen(false)} />;
}

function ReferralBody({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const uiLang = settings.uiLang;
  const [lang, setLang] = useState<ReportLang>(uiLang === "he" ? "he" : "en");
  const [offer, setOffer] = useState(uiLang === "he" ? "15$ הנחה" : "$15 off");
  const [target, setTarget] = useState<Target>(settings.site ? "site" : "review");

  const link = target === "site" ? settings.site.trim() : settings.reviewLink.trim();
  const text = referralText({ ...settings, site: link, reviewLink: link }, lang, offer.trim());
  const biz = settings.businessName || "Dryer Vent Services";

  const copy = async () => {
    const ok = await copyText(text);
    if (ok) toast.success(L("Copied", "הועתק"));
    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
  };
  const share = async () => {
    const res = await shareText(biz, text);
    if (res === "copied") toast.success(L("Copied to share", "הועתק לשיתוף"));
    else if (res === "failed") toast.error(L("Could not share", "השיתוף נכשל"));
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={L("Referral card", "כרטיס הפניה")}
      footer={
        <div className="flex justify-end gap-2 pb-3">
          <Btn onClick={() => void copy()}>
            <Copy className="size-4" />
            {L("Copy text", "העתק טקסט")}
          </Btn>
          <Btn tone="accent" onClick={() => void share()}>
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface-2 p-4" dir={lang === "he" ? "rtl" : "ltr"}>
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-tight font-extrabold">{biz}</p>
            <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted">{text.split("\n").slice(1).join("\n")}</p>
          </div>
          {link ? <QrCode text={link} size={112} className="shrink-0 rounded-md" /> : null}
        </div>
        {!link ? (
          <p className="text-sm text-warn">
            {L("Add your website or review link in Settings to get a QR code.", "הוסף אתר או קישור לביקורות בהגדרות כדי לקבל קוד QR.")}
          </p>
        ) : null}
        <Segment
          label={L("QR points to", "ה-QR מוביל ל")}
          value={target}
          onChange={setTarget}
          options={[
            { id: "site", label: L("Website", "אתר") },
            { id: "review", label: L("Review page", "דף ביקורות") },
          ]}
        />
        <Field label={L("Offer", "הטבה")}>
          <input className={controlClass} value={offer} onChange={(e) => setOffer(e.target.value)} />
        </Field>
        <Segment label={L("Language", "שפה")} value={lang} options={MESSAGE_LANGS} onChange={setLang} />
        <p className="text-xs text-faint">
          {L(
            "Show the QR on your phone at the door, or share the text after a good visit.",
            "הצג את ה-QR בטלפון בסוף הביקור, או שתף את הטקסט אחרי ביקור טוב.",
          )}
        </p>
      </div>
    </Sheet>
  );
}
