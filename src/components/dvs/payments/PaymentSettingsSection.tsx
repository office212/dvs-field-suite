import { Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { money } from "@/lib/dvs/calc";
import {
  cardFeePct,
  cardTotal,
  cashAppUrl,
  cleanHandles,
  paymentMethodsFor,
  paymentRequestText,
  paypalUrl,
  type PayChannel,
  venmoUrl,
} from "@/lib/dvs/payments";
import { copyText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { ReportLang, Settings } from "@/lib/dvs/types";
import { Badge, Btn, controlClass, NumberInput, Section, Segment } from "../ui";
import { PayOptionsBlock } from "./PayOptionsBlock";

type FieldKey = "payLink" | "payZelle" | "payVenmo" | "payCashApp" | "payPaypal" | "payCheckTo";

const FIELD_CHANNEL: Record<FieldKey, PayChannel> = {
  payLink: "card",
  payZelle: "zelle",
  payVenmo: "venmo",
  payCashApp: "cashapp",
  payPaypal: "paypal",
  payCheckTo: "check",
};

const PREVIEW_AMOUNT = 189;

/**
 * Self-contained "Getting paid" block for Settings: the handles, a hint for
 * each, a test button per method and a preview of what the client sees.
 */
export function PaymentSettingsSection() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const [previewLang, setPreviewLang] = useState<ReportLang>("en");
  const clean = cleanHandles(settings);
  const configured = paymentMethodsFor(settings).length;

  const fields: { key: FieldKey; label: string; placeholder: string; help: string; inputMode?: "email" | "url" | "text" }[] = [
    {
      key: "payLink",
      label: L("Card payment link", "קישור לתשלום בכרטיס"),
      placeholder: "https://buy.stripe.com/…",
      help: L("A Stripe, Square or PayPal payment page. Use a link that lets the client type the amount.", "דף תשלום של Stripe, Square או PayPal. עדיף קישור שבו הלקוח מקליד את הסכום."),
      inputMode: "url",
    },
    {
      key: "payZelle",
      label: "Zelle",
      placeholder: L("Email or mobile number", "אימייל או מספר נייד"),
      help: L("The email or phone your bank has on Zelle. There is no Zelle link, so clients copy it.", "האימייל או הטלפון שרשומים ב-Zelle בבנק. ל-Zelle אין קישור, הלקוח מעתיק את הפרטים."),
      inputMode: "email",
    },
    {
      key: "payVenmo",
      label: "Venmo",
      placeholder: "@Dryer-Vent-Services",
      help: L("Your Venmo username. The link opens Venmo with the amount and job number filled in.", "שם המשתמש ב-Venmo. הקישור פותח את Venmo עם הסכום ומספר העבודה."),
    },
    {
      key: "payCashApp",
      label: "Cash App",
      placeholder: "$DryerVentNY",
      help: L("Your $cashtag. The link opens Cash App with the amount.", "ה-$cashtag שלך. הקישור פותח את Cash App עם הסכום."),
    },
    {
      key: "payPaypal",
      label: "PayPal.Me",
      placeholder: "paypal.me/yourname",
      help: L("Your PayPal.Me name. The link opens PayPal with the amount in USD.", "השם ב-PayPal.Me. הקישור פותח את PayPal עם הסכום בדולרים."),
    },
    {
      key: "payCheckTo",
      label: L("Checks payable to", "צ׳קים לפקודת"),
      placeholder: "Dryer Vent Services LLC",
      help: L("The exact payee name for checks.", "שם המוטב המדויק לצ׳קים."),
    },
  ];

  const shownAs = (key: FieldKey) => {
    const v = clean[FIELD_CHANNEL[key]];
    if (!v) return "";
    if (key === "payVenmo") return `@${v}`;
    if (key === "payCashApp") return `$${v}`;
    if (key === "payPaypal") return `paypal.me/${v}`;
    return v;
  };

  const test = async (key: FieldKey) => {
    const memo = L("Test from DVS Field Suite", "בדיקה מ-DVS Field Suite");
    let url = "";
    if (key === "payLink") url = clean.card;
    if (key === "payVenmo") url = venmoUrl(clean.venmo, 1, memo);
    if (key === "payCashApp") url = cashAppUrl(clean.cashapp, 1);
    if (key === "payPaypal") url = paypalUrl(clean.paypal, 1);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      if (key !== "payLink") toast.message(L("Opened with $1. Check the name, don't send it.", "נפתח עם 1$. בדקו שהשם נכון, בלי לשלוח."));
      return;
    }
    const value = shownAs(key);
    const ok = await copyText(value);
    toast[ok ? "success" : "error"](ok ? L("Copied: {v}", "הועתק: {v}", { v: value }) : L("Could not copy", "ההעתקה נכשלה"));
  };

  const fee = cardFeePct(settings);
  const sample = cardTotal(100, fee);

  return (
    <Section
      title={L("Getting paid", "קבלת תשלומים")}
      action={<Badge tone={configured ? "ok" : "warn"}>{configured ? L("{n} on", "{n} פעילים", { n: configured }) : L("None set", "לא הוגדר")}</Badge>}
    >
      <p className="mb-4 text-sm text-muted">
        {L(
          "Clients see only what you fill in here. No card numbers pass through the app: links open your own payment pages.",
          "הלקוח רואה רק את מה שממלאים כאן. מספרי כרטיס לא עוברים דרך האפליקציה: הקישורים פותחים את דפי התשלום שלך.",
        )}
      </p>
      <div className="space-y-4">
        {fields.map((f) => {
          const raw = (settings[f.key] as string) ?? "";
          const ok = shownAs(f.key);
          const bad = raw.trim() !== "" && !ok;
          return (
            <div key={f.key}>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm font-medium text-muted">
                  <label htmlFor={`dvs-pay-${f.key}`}>{f.label}</label>
                  {bad ? <Badge tone="danger">{L("Check this", "לבדוק")}</Badge> : ok ? <Badge tone="ok">{L("Ready", "מוכן")}</Badge> : null}
                </div>
                <div className="flex gap-2">
                  <input
                    id={`dvs-pay-${f.key}`}
                    dir="ltr"
                    type={f.inputMode === "url" ? "url" : "text"}
                    inputMode={f.inputMode === "email" ? "email" : f.inputMode === "url" ? "url" : "text"}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={controlClass + " min-w-0 flex-1"}
                    placeholder={f.placeholder}
                    value={raw}
                    onChange={(event) => patchSettings({ [f.key]: event.target.value } as Partial<Settings>)}
                  />
                  {f.key !== "payCheckTo" ? (
                    <Btn size="lg" className="shrink-0 px-3" disabled={!ok} onClick={() => void test(f.key)} title={L("Test", "בדיקה")}>
                      {f.key === "payZelle" ? <Copy className="size-4" /> : <ExternalLink className="size-4" />}
                      <span className="hidden sm:inline">{L("Test", "בדיקה")}</span>
                    </Btn>
                  ) : null}
                </div>
              </div>
              <p className={"mt-1 text-xs " + (bad ? "text-danger" : "text-faint")}>
                {bad ? badHint(f.key, L) : ok && f.key !== "payCheckTo" && f.key !== "payLink" ? L("Clients see {v}", "הלקוח יראה {v}", { v: ok }) : f.help}
              </p>
            </div>
          );
        })}

        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Card fee %", "עמלת כרטיס %")}</span>
          <NumberInput
            value={settings.cardFeePct}
            step={0.1}
            ariaLabel={L("Card fee %", "עמלת כרטיס %")}
            onChange={(value) => patchSettings({ cardFeePct: Math.min(10, Math.max(0, value)) })}
          />
          <p className="mt-1 text-xs text-faint">
            {fee > 0
              ? L("A $100 bill shows as {t} by card. The card total is always shown up front, as NY rules require.", "חשבון של 100$ יוצג כ-{t} בכרטיס. הסכום בכרטיס תמיד מוצג מראש, כנדרש בניו יורק.", {
                  t: money(sample.total),
                })
              : L("0 means no surcharge. Many techs add 3% to cover processing.", "0 אומר בלי תוספת. הרבה טכנאים מוסיפים 3% לכיסוי העמלה.")}
          </p>
        </div>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">{L("What the client sees", "מה הלקוח רואה")}</p>
          <Segment
            value={previewLang}
            onChange={setPreviewLang}
            label={L("Preview language", "שפת התצוגה")}
            options={[
              { id: "en", label: "EN" },
              { id: "es", label: "ES" },
              { id: "he", label: "עב" },
            ]}
          />
        </div>
        {configured ? (
          <div className="space-y-3">
            <PayOptionsBlock amount={PREVIEW_AMOUNT} jobId="DVS-1001" lang={previewLang} />
            <pre
              dir={previewLang === "he" ? "rtl" : "ltr"}
              className="max-h-64 overflow-auto rounded-lg border border-line bg-bg p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-fg"
            >
              {paymentRequestText({ lang: previewLang, settings, clientName: "Maria", jobId: "DVS-1001", amount: PREVIEW_AMOUNT })}
            </pre>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-line p-3 text-sm text-muted">
            {L("Add at least one method above to see the preview.", "הוסיפו לפחות אמצעי תשלום אחד כדי לראות תצוגה מקדימה.")}
          </p>
        )}
      </div>
    </Section>
  );
}

function badHint(key: FieldKey, L: ReturnType<typeof useTx>) {
  switch (key) {
    case "payLink":
      return L("Needs to be a full https:// link to your payment page.", "צריך קישור מלא שמתחיל ב-https:// לדף התשלום.");
    case "payZelle":
      return L("Use an email address or a 10-digit US phone number.", "יש להזין אימייל או מספר טלפון אמריקאי בן 10 ספרות.");
    case "payVenmo":
      return L("5 to 30 letters, numbers, - or _, without spaces.", "5 עד 30 אותיות, ספרות, - או _, בלי רווחים.");
    case "payCashApp":
      return L("Letters, numbers or _, up to 20, with at least one letter.", "אותיות, ספרות או _, עד 20, עם אות אחת לפחות.");
    case "payPaypal":
      return L("Letters and numbers only, up to 20.", "אותיות וספרות בלבד, עד 20.");
    default:
      return "";
  }
}
