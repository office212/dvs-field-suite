import { Users } from "lucide-react";
import { useDvs } from "@/lib/dvs/store";
import { useCrew, type SyncRole } from "@/lib/dvs/sync";
import { useTx } from "@/lib/dvs/tx";
import { Btn, Section, Segment } from "../ui";
import { kindLabel, stampLabel } from "./labels";
import { openSync } from "./state";

/** Settings block: which phone this is, and the way into Crew sync. */
export function CrewSection() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const role = useCrew((state) => state.role);
  const setRole = useCrew((state) => state.setRole);
  const last = useCrew((state) => state.log[0]);

  return (
    <Section title={L("Crew", "צוות")}>
      <div className="grid gap-3">
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("This phone belongs to", "הטלפון הזה שייך ל")}</p>
          <Segment<SyncRole>
            label={L("Role", "תפקיד")}
            value={role}
            onChange={setRole}
            options={[
              { id: "owner", label: L("Owner", "בעלים") },
              { id: "helper", label: L("Helper", "עוזר") },
            ]}
          />
          <p className="mt-1.5 text-xs text-faint">
            {role === "owner"
              ? L(
                  "You send the helper a day pack each evening and open their return pack when they're done.",
                  "אתם שולחים לעוזר חבילת יום בערב ופותחים את חבילת החזרה שלו בסוף היום.",
                )
              : L(
                  "Open the day pack from the owner in the morning, and send a return pack when the day is done.",
                  "פותחים בבוקר את חבילת היום מהבעלים, ושולחים חבילת חזרה בסוף היום.",
                )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <span className="min-w-0 text-sm text-muted">
            {last
              ? L("Last: {what}, {when}", "אחרון: {what}, {when}", {
                  what: `${last.direction === "sent" ? L("sent", "נשלחה") : L("applied", "מוזגה")} ${kindLabel(lang, last.kind).toLowerCase()}`,
                  when: stampLabel(lang, last.at),
                })
              : L("No packs yet. Nothing leaves the phone unless you share it.", "עוד אין חבילות. שום דבר לא יוצא מהטלפון אלא אם תשתפו.")}
          </span>
          <Btn tone="accent" onClick={() => openSync()}>
            <Users className="size-4" />
            {L("Crew sync", "סנכרון צוות")}
          </Btn>
        </div>
      </div>
    </Section>
  );
}
