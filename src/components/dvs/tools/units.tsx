import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { useTx } from "@/lib/dvs/tx";
import { convertUnit, UNIT_PAIRS, type UnitPair } from "@/lib/dvs/toolbox";
import { Segment } from "../ui";
import { Explain, Num, Result } from "./kit";

export function UnitsTool() {
  const L = useTx();
  const [pairId, setPairId] = useState<UnitPair>("ft-m");
  const [forward, setForward] = useState(true);
  const [value, setValue] = useState(10);
  const pair = UNIT_PAIRS.find((item) => item.id === pairId) ?? UNIT_PAIRS[0];
  const from = forward ? pair.a : pair.b;
  const to = forward ? pair.b : pair.a;
  const out = convertUnit(pair.id, value, forward);

  return (
    <div className="space-y-4">
      <Segment value={pairId} onChange={setPairId} options={UNIT_PAIRS.map((item) => ({ id: item.id, label: `${item.a} ↔ ${item.b}` }))} />
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        {/* Temperatures go below zero; nothing else here does. */}
        <Num label={L("Value", "ערך")} suffix={from} value={value} onChange={setValue} min={pair.id === "f-c" ? null : 0} />
        <button
          type="button"
          onClick={() => {
            setForward((f) => !f);
            setValue(out);
          }}
          className="grid size-12 place-items-center rounded-lg border border-line bg-surface-2 text-muted"
          aria-label={L("Swap direction", "החלף כיוון")}
        >
          <ArrowLeftRight className="size-5" />
        </button>
      </div>
      <Result label={`${from} → ${to}`} value={`${out.toLocaleString("en-US", { maximumFractionDigits: 3 })} ${to}`} />
      <Explain>
        {L(
          "1 ft = 0.3048 m · 1 in = 2.54 cm · °C = (°F − 32) × 5/9 · 1 US gal = 3.785 L · 1 psi = 6.895 kPa · 1 in. w.c. = 249 Pa.",
          "1 רגל = 0.3048 מ' · 1 אינץ' = 2.54 ס\"מ · °C = (°F − 32) × 5/9 · גלון אמריקאי = 3.785 ל' · 1 psi = 6.895 kPa · 1 אינץ' עמודת מים = 249 Pa.",
        )}
      </Explain>
    </div>
  );
}
