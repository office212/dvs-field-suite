import { registerCommands } from "@/lib/dvs/commands";
import { tx, useTx } from "@/lib/dvs/tx";
import { Btn, Sheet } from "../ui";
import { PaymentSettingsSection } from "./PaymentSettingsSection";
import { RequestPaymentSheet } from "./RequestPaymentSheet";
import { openPaymentRequest, openPaymentSettings, usePaymentSheets } from "./state";

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Payments", "תשלומים");
  return [
    {
      id: "pay-request",
      group,
      title: L("Request payment for this visit", "בקשת תשלום על הביקור הזה"),
      keywords: "pay collect invoice venmo zelle cash app paypal card qr deposit לגבות תשלום מקדמה",
      run: () => openPaymentRequest(),
    },
    {
      id: "pay-settings",
      group,
      title: L("Payment settings", "הגדרות תשלום"),
      keywords: "zelle venmo cash app paypal stripe square card fee check setup אמצעי תשלום",
      run: () => openPaymentSettings(),
    },
  ];
});

/** Mount once (next to the command palette). Renders nothing while closed. */
export function PaymentSheets() {
  return (
    <>
      <RequestPaymentSheet />
      <PaymentSettingsSheet />
    </>
  );
}

function PaymentSettingsSheet() {
  const L = useTx();
  const open = usePaymentSheets((state) => state.settingsOpen);
  const close = usePaymentSheets((state) => state.closeSettings);
  if (!open) return null;
  return (
    <Sheet
      open
      wide
      onClose={close}
      title={L("Payment settings", "הגדרות תשלום")}
      footer={
        <div className="pb-3">
          <Btn tone="accent" size="lg" className="w-full" onClick={close}>
            {L("Done", "סיום")}
          </Btn>
        </div>
      }
    >
      <PaymentSettingsSection />
    </Sheet>
  );
}
