import { ClipboardCopy, MessageSquare } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { moveLead } from "@/lib/dvs/leads";
import { copyText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Lead, Settings } from "@/lib/dvs/types";
import { Btn, Sheet, WhatsAppIcon, controlClass } from "../ui";
import { leadGreeting } from "./actions";
import { useLeadsUi } from "./state";

type Reply = { id: string; en: string; he: string; body: (lead: Lead, s: Settings) => string };

const first = (lead: Lead) => lead.name.trim().split(/\s+/)[0] || "there";
const me = (s: Settings) => `${s.techName || "the technician"} from ${s.businessName || "Dryer Vent Services"}`;

/** Customer-facing replies are English, like the rest of the outgoing text. */
const REPLIES: Reply[] = [
  { id: "greet", en: "First reply", he: "תגובה ראשונה", body: (lead, s) => leadGreeting(lead, s) },
  {
    id: "price",
    en: "About price",
    he: "לגבי מחיר",
    body: (lead, s) =>
      `Hi ${first(lead)}, it's ${me(s)}. The price depends on the length of the vent run and whether it exits on the roof. I always give you the exact price on site before I start, no surprises. Want me to pencil you in?`,
  },
  {
    id: "slots",
    en: "Offer times",
    he: "הצעת זמנים",
    body: (lead, s) => `Hi ${first(lead)}, it's ${me(s)}. I have openings tomorrow morning or Thursday afternoon. Which works better for you?`,
  },
  {
    id: "nudge",
    en: "Gentle nudge",
    he: "תזכורת עדינה",
    body: (lead, s) => `Hi ${first(lead)}, just checking in from ${s.businessName || "Dryer Vent Services"}. Still want to get that dryer vent taken care of? Happy to find a time that suits you.`,
  },
  {
    id: "quote",
    en: "After the quote",
    he: "אחרי הצעת מחיר",
    body: (lead, s) => `Hi ${first(lead)}, it's ${me(s)}. Any questions about the quote I sent? I can lock in the price if we book this month.`,
  },
  {
    id: "photo",
    en: "Ask for a photo",
    he: "בקשת תמונה",
    body: (lead) => `Hi ${first(lead)}, could you text me a photo of where the vent exits the house (and the back of the dryer if you can)? It helps me bring the right parts.`,
  },
  {
    id: "safety",
    en: "Safety why",
    he: "למה זה חשוב",
    body: (lead) =>
      `Hi ${first(lead)}, quick note: lint build-up is a leading cause of dryer fires, and a clogged vent also makes every load take longer. A cleaning usually pays for itself in energy. Want to book one?`,
  },
];

export function ReplySheet() {
  const lead = useLeadsUi((s) => s.replyFor);
  if (!lead) return null;
  return <ReplyBody key={lead.id} lead={lead} />;
}

function ReplyBody({ lead }: { lead: Lead }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const close = () => useLeadsUi.getState().setReplyFor(null);
  const suggested = lead.status === "quoted" ? "quote" : lead.status === "contacted" ? "slots" : "greet";
  const [pick, setPick] = useState(suggested);
  const [text, setText] = useState(() => REPLIES.find((r) => r.id === suggested)!.body(lead, settings));

  // A first message moves a brand-new lead to "contacted".
  const sent = () => {
    const fresh = useDvs.getState().leads.find((l) => l.id === lead.id);
    if (fresh && fresh.status === "new") useDvs.getState().upsert("leads", moveLead(fresh, "contacted"));
    close();
  };

  return (
    <Sheet open onClose={close} title={L("Reply to {n}", "תגובה ל{n}", { n: lead.name || lead.phone })} wide>
      <div className="space-y-3">
        <div className="scroll-x flex gap-1.5">
          {REPLIES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={pick === r.id}
              onClick={() => {
                setPick(r.id);
                setText(r.body(lead, settings));
              }}
              className={cn(
                "min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold",
                pick === r.id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
              )}
            >
              {lang === "he" ? r.he : r.en}
            </button>
          ))}
        </div>
        <textarea dir="ltr" className={cn(controlClass, "h-36 py-2 text-sm")} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="grid grid-cols-3 gap-2">
          <a className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-bold text-ink" href={whatsappUrl(lead.phone, text)} target="_blank" rel="noreferrer" onClick={sent}>
            <WhatsAppIcon className="size-4" />
            WhatsApp
          </a>
          <a className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold" href={smsUrl(lead.phone, text)} onClick={sent}>
            <MessageSquare className="size-4" />
            SMS
          </a>
          <Btn
            size="lg"
            onClick={async () => {
              const ok = await copyText(text);
              if (ok) toast.success(L("Copied", "הועתק"));
            }}
          >
            <ClipboardCopy className="size-4" />
            {L("Copy", "העתק")}
          </Btn>
        </div>
        <p className="text-xs text-faint">{L("Sending a reply moves a new lead to Contacted.", "שליחת תגובה מעבירה ליד חדש ל״נוצר קשר״.")}</p>
      </div>
    </Sheet>
  );
}
