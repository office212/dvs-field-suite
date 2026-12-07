import { todayISO } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { addDaysISO, holdsSlot } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import { openRoute } from "./state";

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Schedule", "יומן");
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const count = (date: string) => useDvs.getState().appointments.filter((a) => a.date === date && holdsSlot(a)).length;
  const hint = (n: number) => (n ? String(n) : undefined);
  return [
    {
      id: "route-today",
      group,
      title: L("Today's route map", "מפת המסלול של היום"),
      keywords: "map route drive directions waze google stops miles today מפה מסלול נסיעה",
      hint: hint(count(today)),
      run: () => openRoute(today),
    },
    {
      id: "route-tomorrow",
      group,
      title: L("Tomorrow's route map", "מפת המסלול של מחר"),
      keywords: "map route drive directions plan tomorrow מפה מסלול מחר",
      hint: hint(count(tomorrow)),
      run: () => openRoute(tomorrow),
    },
  ];
});
