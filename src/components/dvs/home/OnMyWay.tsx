import { MessageSquare, Navigation } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { buzz, useDvs } from "@/lib/dvs/store";
import { baseVars, fillTemplate } from "@/lib/dvs/templates";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment } from "@/lib/dvs/types";

const ETAS = [10, 15, 20, 30, 45, 60];

/** The text the client gets, with the ETA and the clock time they can expect you. */
export function onMyWayText(appt: Appointment, eta: number) {
  const { settings, templates } = useDvs.getState();
  const firstName = appt.clientName.trim().split(/\s+/)[0] || "there";
  const arrive = new Date(Date.now() + eta * 60_000).toLocaleTimeString(settings.uiLang === "he" ? "he-IL" : "en-US", { hour: "numeric", minute: "2-digit" });
  const body =
    templates.find((item) => item.id === "tpl-onway")?.body ??
    "Hi {name}, this is {tech} from {biz}. I'm on my way and should be there in about {eta} minutes.";
  return fillTemplate(body, { ...baseVars(settings), name: firstName, address: appt.clientAddress, time: arrive, eta: String(eta) });
}

/**
 * Housecall-style "On my way": pick an ETA, send it on WhatsApp or SMS, and the
 * appointment flips to en route so the board and the schedule both know.
 */
export function OnMyWay({ appt }: { appt: Appointment }) {
  const L = useTx();
  const upsert = useDvs((state) => state.upsert);
  const [eta, setEta] = useState(20);
  if (!appt.clientPhone.trim() || appt.status === "done" || appt.status === "cancelled" || appt.status === "noshow") return null;

  const send = (channel: "wa" | "sms") => {
    const text = onMyWayText(appt, eta);
    const url = channel === "wa" ? whatsappUrl(appt.clientPhone, text) : smsUrl(appt.clientPhone, text);
    window.open(url, channel === "wa" ? "_blank" : "_self", "noopener,noreferrer");
    if (appt.status !== "enroute") upsert("appointments", { ...appt, status: "enroute" });
    buzz();
    toast.success(L("Marked en route · ETA {n} min", "סומן בדרך · הגעה בעוד {n} דק׳", { n: eta }));
  };

  return (
    <div className="mt-3 rounded-lg border border-line bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Navigation className="size-4 text-accent" />
        <span className="text-sm font-bold">{appt.status === "enroute" ? L("On the way", "בדרך") : L("On my way", "אני בדרך")}</span>
        <span className="text-xs text-muted">{L("ETA", "זמן הגעה")}</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={L("ETA in minutes", "זמן הגעה בדקות")}>
          {ETAS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={eta === value}
              onClick={() => setEta(value)}
              className={cn(
                "h-9 min-w-10 rounded-md border px-2 font-mono text-xs font-bold",
                eta === value ? "border-accent bg-accent text-ink" : "border-line bg-surface text-muted",
              )}
            >
              {value}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => send("wa")} className="flex h-11 items-center justify-center gap-2 rounded-lg bg-ok text-sm font-bold text-white">
          {L("Send on WhatsApp", "שלח בוואטסאפ")}
        </button>
        <button type="button" onClick={() => send("sms")} className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface text-sm font-bold">
          <MessageSquare className="size-4" />
          {L("Send SMS", "שלח SMS")}
        </button>
      </div>
    </div>
  );
}
