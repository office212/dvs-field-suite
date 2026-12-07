import { ClipboardPaste, Link2 } from "lucide-react";
import { registerCommands } from "@/lib/dvs/commands";
import { tx, useTx } from "@/lib/dvs/tx";
import { Btn } from "../ui";
import { LinkSheet } from "./LinkSheet";
import { PasteSheet } from "./PasteSheet";
import { openBooking } from "./state";

registerCommands((lang) => {
  const group = tx(lang, "Leads", "לידים");
  return [
    {
      id: "booking-link",
      group,
      title: tx(lang, "Booking link", "קישור להזמנת ביקור"),
      keywords: "booking link book online request visit schedule share qr customer self serve הזמנה קישור תור לקוח",
      run: () => openBooking("link"),
    },
    {
      id: "booking-paste",
      group,
      title: tx(lang, "Paste booking request", "הדבקת בקשת הזמנה"),
      keywords: "paste booking request whatsapp sms message import lead DVS-REQ הדבקה בקשה הודעה",
      run: () => openBooking("paste"),
    },
  ];
});

/** Both booking sheets. Mounted by the Leads and Schedule screens. */
export function BookingSheets() {
  return (
    <>
      <LinkSheet />
      <PasteSheet />
    </>
  );
}

/** Header buttons: the link, and (on Leads) pasting a request back in. */
export function BookingButtons({ paste = true }: { paste?: boolean }) {
  const L = useTx();
  return (
    <>
      <Btn onClick={() => openBooking("link")} title={L("Booking link", "קישור להזמנת ביקור")}>
        <Link2 className="size-4" />
        <span className="hidden sm:inline">{L("Booking link", "קישור הזמנה")}</span>
      </Btn>
      {paste ? (
        <Btn onClick={() => openBooking("paste")} title={L("Paste a booking request", "הדבקת בקשת הזמנה")}>
          <ClipboardPaste className="size-4" />
          <span className="hidden sm:inline">{L("Paste request", "הדבק בקשה")}</span>
        </Btn>
      ) : null}
    </>
  );
}
