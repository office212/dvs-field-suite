import { Boxes, Copy, Hammer, Package, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { money } from "@/lib/dvs/calc";
import { blankLine, lineFromStock, lineTotal, optionTotals } from "@/lib/dvs/proposals";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { ProposalLine, ProposalOption, StockItem } from "@/lib/dvs/types";
import { Btn, NumberInput, Sheet, controlClass } from "../ui";
import { lineKindLabel } from "./labels";

const KINDS: ProposalLine["kind"][] = ["part", "labor", "other"];

/** One option: name, summary, its lines and what it adds up to. */
export function OptionEditor({
  option,
  taxPct,
  depositPct,
  canRemove,
  onChange,
  onDuplicate,
  onRemove,
}: {
  option: ProposalOption;
  taxPct: number;
  depositPct: number;
  canRemove: boolean;
  onChange: (option: ProposalOption) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const L = useTx();
  const [picking, setPicking] = useState(false);
  const totals = optionTotals(option, taxPct, depositPct);
  const setLine = (id: string, partial: Partial<ProposalLine>) =>
    onChange({ ...option, lines: option.lines.map((line) => (line.id === id ? { ...line, ...partial } : line)) });
  const add = (line: ProposalLine) => onChange({ ...option, lines: [...option.lines, line] });

  return (
    <div className="space-y-3">
      <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-muted">{L("Option name", "שם האפשרות")}</span>
          <input className={cn(controlClass, "h-11")} value={option.name} onChange={(event) => onChange({ ...option, name: event.target.value })} />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-muted">{L("What the client gets", "מה הלקוח מקבל")}</span>
          <textarea
            rows={2}
            className={cn(controlClass, "h-auto min-h-11 py-2 text-sm")}
            value={option.summary}
            onChange={(event) => onChange({ ...option, summary: event.target.value })}
          />
        </label>
      </div>

      <ul className="space-y-2">
        {option.lines.map((line) => (
          <li key={line.id}>
            <LineRow
              line={line}
              onChange={(partial) => setLine(line.id, partial)}
              onRemove={() => onChange({ ...option, lines: option.lines.filter((item) => item.id !== line.id) })}
            />
          </li>
        ))}
        {option.lines.length === 0 ? <li className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-muted">{L("No lines yet", "אין שורות עדיין")}</li> : null}
      </ul>

      <div className="grid grid-cols-3 gap-2">
        <Btn size="sm" onClick={() => setPicking(true)}>
          <Boxes className="size-4" />
          {L("From stock", "מהמלאי")}
        </Btn>
        <Btn size="sm" onClick={() => add(blankLine("labor"))}>
          <Hammer className="size-4" />
          {L("Labor", "עבודה")}
        </Btn>
        <Btn size="sm" onClick={() => add(blankLine("other"))}>
          <Plus className="size-4" />
          {L("Other", "אחר")}
        </Btn>
      </div>

      <dl className="space-y-1 rounded-lg bg-surface-2 p-3 text-sm">
        <Row label={L("Parts", "חלקים")} value={money(totals.parts)} />
        <Row label={L("Labor ({h} h)", "עבודה ({h} שעות)", { h: totals.hours })} value={money(totals.labor)} />
        {totals.other ? <Row label={L("Other", "אחר")} value={money(totals.other)} /> : null}
        {totals.tax ? <Row label={L("Tax {p}%", "מס {p}%", { p: taxPct })} value={money(totals.tax)} /> : null}
        <Row label={L("Total", "סה״כ")} value={money(totals.total)} strong />
        {totals.deposit ? <Row label={L("Deposit {p}%", "מקדמה {p}%", { p: depositPct })} value={money(totals.deposit)} /> : null}
      </dl>

      <div className="flex flex-wrap gap-2">
        <Btn size="sm" tone="ghost" onClick={onDuplicate}>
          <Copy className="size-4" />
          {L("Copy option", "שכפל אפשרות")}
        </Btn>
        {canRemove ? (
          <Btn size="sm" tone="ghost" onClick={onRemove}>
            <Trash2 className="size-4" />
            {L("Remove option", "הסר אפשרות")}
          </Btn>
        ) : null}
      </div>

      <StockPicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(item) => {
          add(item ? lineFromStock(item) : blankLine("part"));
          setPicking(false);
        }}
      />
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", strong && "border-t border-line pt-1.5 text-base font-extrabold")}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd dir="ltr" className="font-mono">
        {value}
      </dd>
    </div>
  );
}

function LineRow({ line, onChange, onRemove }: { line: ProposalLine; onChange: (partial: Partial<ProposalLine>) => void; onRemove: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const stocked = useDvs((s) => (line.stockId ? s.stock.find((item) => item.id === line.stockId) : undefined));
  const small = "h-10 text-sm";
  return (
    <div className="rounded-lg border border-line bg-bg p-2">
      <div className="flex min-w-0 items-center gap-2">
        <input
          className={cn(controlClass, small, "min-w-0 flex-1")}
          value={line.text}
          placeholder={L("Description", "תיאור")}
          aria-label={L("Description", "תיאור")}
          onChange={(event) => onChange({ text: event.target.value })}
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label={L("Remove line", "הסר שורה")}
          className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:text-danger"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,4.5rem)_minmax(0,6rem)] items-center gap-2 sm:grid-cols-[minmax(0,8rem)_minmax(0,5rem)_minmax(0,7rem)_minmax(0,1fr)]">
        <select
          className={cn(controlClass, small, "min-w-0 px-2")}
          value={line.kind}
          aria-label={L("Type", "סוג")}
          onChange={(event) => onChange({ kind: event.target.value as ProposalLine["kind"] })}
        >
          {KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {lineKindLabel(lang, kind)}
            </option>
          ))}
        </select>
        <NumberInput className={cn(small, "min-w-0 px-2")} ariaLabel={line.kind === "labor" ? L("Hours", "שעות") : L("Qty", "כמות")} value={line.qty} step={line.kind === "labor" ? 0.25 : 1} onChange={(qty) => onChange({ qty: Math.max(0, qty) })} />
        <NumberInput className={cn(small, "min-w-0 px-2")} ariaLabel={line.kind === "labor" ? L("Rate", "תעריף") : L("Price", "מחיר")} value={line.unitPrice} step={1} onChange={(unitPrice) => onChange({ unitPrice: Math.max(0, unitPrice) })} />
        <p className="col-span-3 flex items-center justify-between gap-2 text-xs text-muted sm:col-span-1 sm:justify-end">
          {stocked ? (
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <Package className="size-3.5 shrink-0" />
              <span className="truncate">{L("{n} in van", "{n} ברכב", { n: stocked.qty })}</span>
            </span>
          ) : (
            <span />
          )}
          <span dir="ltr" className="font-mono text-sm font-bold text-fg">
            {money(lineTotal(line))}
          </span>
        </p>
      </div>
    </div>
  );
}

function StockPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (item: StockItem | null) => void }) {
  const L = useTx();
  const stock = useDvs((s) => s.stock);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stock.filter((item) => !q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q));
  }, [stock, query]);

  if (!open) return null;
  // Portaled so it stacks above the proposal sheet it is opened from.
  return createPortal(
    <Sheet open onClose={onClose} title={L("Add a part", "הוספת חלק")}>
      <label className="relative block">
        <span className="sr-only">{L("Search stock", "חיפוש במלאי")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input type="search" className={cn(controlClass, "ps-9")} value={query} placeholder={L("Name or SKU", "שם או מק״ט")} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <ul className="mt-3 divide-y divide-line">
        {shown.map((item) => (
          <li key={item.id}>
            <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-start hover:text-accent" onClick={() => onPick(item)}>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{item.name}</span>
                <span className="block text-xs text-muted">
                  <span dir="ltr">{item.sku}</span> · {L("{n} in van", "{n} ברכב", { n: item.qty })}
                </span>
              </span>
              <span dir="ltr" className="shrink-0 font-mono text-xs text-faint">
                {L("cost", "עלות")} {money(item.unitCost)}
              </span>
            </button>
          </li>
        ))}
        {shown.length === 0 ? <li className="py-4 text-center text-sm text-muted">{L("Nothing in stock matches", "אין במלאי פריט כזה")}</li> : null}
      </ul>
      <Btn className="mt-3 w-full" onClick={() => onPick(null)}>
        <Plus className="size-4" />
        {L("Part not in stock", "חלק שלא במלאי")}
      </Btn>
      <p className="mt-2 text-xs text-faint">{L("Price starts at cost with a markup. Change it on the line.", "המחיר מתחיל מהעלות עם תוספת. אפשר לשנות בשורה.")}</p>
    </Sheet>,
    document.body,
  );
}
