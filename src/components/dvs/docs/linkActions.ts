import { toast } from "sonner";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { buildShareLink } from "@/lib/dvs/sharelink";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { d } from "./strings";

/** The visit on screen as a certificate link, in the current message language. */
function currentLink() {
  const { job, settings, reportLang } = useDvs.getState();
  return buildShareLink(job, settings, reportLang);
}

/**
 * Copy the link for the visit on screen. Building the link is async
 * (compression), and Safari only lets a page write to the clipboard inside
 * the tap that asked for it, so the write starts right away with a promised
 * value where the browser supports that.
 */
export async function copyCertLink(lang: UiLang) {
  const link = currentLink();
  let ok = false;
  if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function") {
    try {
      const blob = link.then((url) => new Blob([url], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      ok = true;
    } catch {
      /* fall back to the plain text path below */
    }
  }
  if (!ok) ok = await copyText(await link);
  const length = (await link).length;
  if (ok) toast.success(tx(lang, "Certificate link copied ({n} characters)", "הקישור לתעודה הועתק ({n} תווים)", { n: length }));
  else toast.error(tx(lang, "Could not copy the link", "לא ניתן להעתיק את הקישור"));
}

/**
 * Open WhatsApp with the link for the client on screen. The window opens
 * synchronously (popup blockers only allow it during the tap) and is pointed
 * at WhatsApp once the link is ready.
 */
export async function sendCertLinkOnWhatsApp(lang: UiLang) {
  const popup = window.open("", "_blank");
  try {
    const { job, settings, reportLang } = useDvs.getState();
    const url = await currentLink();
    const text = d(reportLang, "linkMessage", { biz: settings.businessName.trim() || "Dryer Vent Services", url });
    const target = whatsappUrl(job.clientPhone, text);
    if (popup) popup.location.href = target;
    else window.location.href = target;
  } catch {
    popup?.close();
    toast.error(tx(lang, "Could not build the link", "לא ניתן לבנות את הקישור"));
  }
}
