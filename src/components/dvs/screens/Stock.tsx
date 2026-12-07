import { Boxes, Check, ClipboardList, Copy, Download, ExternalLink, MapPin, Minus, PackageCheck, Pencil, Plus, Search, Share2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { daysBetweenISO, money, todayISO, uid } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { catalogAll } from "@/lib/dvs/content";
import { download, toCsv } from "@/lib/dvs/exporters";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { buzz, useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import type { StockItem } from "@/lib/dvs/types";
import { Badge, Btn, controlClass, EmptyState, Field, NumberInput, PageTitle, Section, Segment, Sheet, StatCard, Toggle } from "../ui";

/* ------------------------------------------------------------------ */
/* Screen-level UI state the command palette can reach                 */
/* ------------------------------------------------------------------ */

type Editing = null | "new" | string;

type StockUi = { editing: Editing; focusShopping: boolean; counting: boolean };
const useStockUi = create<StockUi & { set: (p: Partial<StockUi>) => void }>((set) => ({
  editing: null,
  focusShopping: false,
  counting: false,
  set: (p) => set(p),
}));

registerCommands((lang) => {
  const group = tx(lang, "Stock", "מלאי");
  return [
    {
      id: "stock-shopping",
      group,
      title: tx(lang, "Stock: shopping list", "מלאי: רשימת קניות"),
      keywords: "stock inventory reorder buy low shopping list מלאי קניות",
      run: () => {
        useStockUi.getState().set({ focusShopping: true });
        useDvs.getState().setScreen("stock");
      },
    },
    {
      id: "stock-count",
      group,
      title: tx(lang, "Stock: quick count", "מלאי: ספירה מהירה"),
      keywords: "stock count inventory audit van ספירה",
      run: () => {
        useStockUi.getState().set({ counting: true });
        useDvs.getState().setScreen("stock");
      },
    },
    {
      id: "stock-add",
      group,
      title: tx(lang, "Add stock item", "הוסף פריט מלאי"),
      keywords: "stock inventory new part item מלאי פריט",
      run: () => {
        useStockUi.getState().set({ editing: "new" });
        useDvs.getState().setScreen("stock");
      },
    },
  ];
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const isLow = (item: StockItem) => item.qty <= item.min;

/** Restock target: the item's own par level, else twice its minimum. */
const parOf = (item: StockItem) => (item.par && item.par > item.min ? item.par : item.min * 2);

/** Bring a low item back up to its par level. */
const reorderQty = (item: StockItem) => Math.max(0, Math.ceil(parOf(item) - item.qty));

type Usage = { jobs: number; perWeek: number; daysLeft: number | null };

/** How fast linked items get used: jobs with the linked line over the last 90 days. */
function usageMap(stock: StockItem[], jobs: { serviceDate: string; catalogOn: string[]; payStatus: string }[], today: string) {
  const since = 90;
  const out = new Map<string, Usage>();
  for (const item of stock) {
    if (!item.catalogId) continue;
    const used = jobs.filter((job) => job.payStatus !== "estimate" && job.catalogOn.includes(item.catalogId!) && daysBetweenISO(job.serviceDate, today) <= since && job.serviceDate <= today).length;
    const perDay = used / since;
    out.set(item.id, { jobs: used, perWeek: Math.round(perDay * 7 * 10) / 10, daysLeft: perDay > 0 ? Math.floor(item.qty / perDay) : null });
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function shoppingText(items: StockItem[], businessName: string) {
  const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const lines = items.map((item) => {
    const qty = reorderQty(item);
    const sku = item.sku ? ` (${item.sku})` : "";
    const where = item.supplier ? ` @ ${item.supplier}` : "";
    const cost = item.unitCost > 0 ? ` ~ ${money(qty * item.unitCost)}` : "";
    return `- ${qty} × ${item.name}${sku}${where}${cost}${item.url ? `\n  ${item.url}` : ""}`;
  });
  const total = items.reduce((sum, item) => sum + reorderQty(item) * item.unitCost, 0);
  return [`${businessName || "DVS"} shopping list, ${date}`, ...lines, total > 0 ? `Estimated: ${money(total)}` : ""]
    .filter(Boolean)
    .join("\n");
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export function StockScreen() {
  const L = useTx();
  const stock = useDvs((state) => state.stock);
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const adjustStock = useDvs((state) => state.adjustStock);
  const editing = useStockUi((state) => state.editing);
  const focusShopping = useStockUi((state) => state.focusShopping);
  const setUi = useStockUi((state) => state.set);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "linked" | "soon">("all");
  const counting = useStockUi((state) => state.counting);
  const archive = useDvs((state) => state.archive);
  const upsert = useDvs((state) => state.upsert);
  const today = todayISO();
  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const usage = useMemo(() => usageMap(stock, jobs, today), [stock, jobs, today]);
  const lang = settings.uiLang;
  // catalogAll() follows settings (price book), so depend on them.
  const catalog = useMemo(() => catalogAll(), [settings]);
  const catalogName = (id: string | null) => {
    if (!id) return null;
    const item = catalog.find((line) => line.id === id);
    return item ? item.name[lang] : null;
  };

  const needle = query.trim().toLowerCase();
  const sorted = [...stock].sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name));
  const runsOutSoon = (item: StockItem) => {
    const left = usage.get(item.id)?.daysLeft;
    return left !== null && left !== undefined && left <= 14;
  };
  const visible = sorted
    .filter((item) => filter === "all" || (filter === "low" ? isLow(item) : filter === "linked" ? Boolean(item.catalogId) : runsOutSoon(item)))
    .filter((item) => !needle || `${item.name} ${item.sku} ${item.supplier ?? ""} ${item.location ?? ""} ${catalogName(item.catalogId) ?? ""}`.toLowerCase().includes(needle));
  const soonCount = stock.filter(runsOutSoon).length;
  // Average parts cost a job draws from the van, over linked items used in the last 90 days.
  const billable90 = jobs.filter((job) => job.payStatus !== "estimate" && daysBetweenISO(job.serviceDate, today) <= 90 && job.serviceDate <= today).length;
  const partsPerJob = billable90 ? stock.reduce((sum, item) => sum + (usage.get(item.id)?.jobs ?? 0) * item.unitCost, 0) / billable90 : 0;
  const bySupplier = useMemo(() => {
    const groups = new Map<string, StockItem[]>();
    for (const item of shopping) {
      const key = item.supplier?.trim() || "";
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].sort(([a], [b]) => (a ? a.localeCompare(b) : 1) - (b ? 0 : 1));
  }, [shopping]);

  const bought = (item: StockItem) => {
    const qty = reorderQty(item);
    adjustStock(item.id, qty);
    buzz(10);
    toast.success(L("+{n} {name} in stock", "+{n} {name} במלאי", { n: qty, name: item.name }), {
      action: { label: L("Undo", "בטל"), onClick: () => adjustStock(item.id, -qty) },
    });
  };
  const boughtAll = () => {
    const snapshot = shopping.map((item) => ({ id: item.id, qty: reorderQty(item) }));
    for (const row of snapshot) adjustStock(row.id, row.qty);
    toast.success(L("Restocked {n} items", "הושלמו {n} פריטים", { n: snapshot.length }), {
      action: { label: L("Undo", "בטל"), onClick: () => snapshot.forEach((row) => adjustStock(row.id, -row.qty)) },
    });
  };
  const low = sorted.filter(isLow);
  const shopping = low.filter((item) => reorderQty(item) > 0);
  const value = stock.reduce((sum, item) => sum + item.qty * item.unitCost, 0);
  const reorderCost = shopping.reduce((sum, item) => sum + reorderQty(item) * item.unitCost, 0);

  useEffect(() => {
    if (!focusShopping) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("stock-shopping")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setUi({ focusShopping: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusShopping, setUi]);

  function exportCsv() {
    const header = ["Name", "SKU", "Qty", "Min", "Unit cost", "Value", "Low", "Reorder qty", "Linked catalog line"];
    const rows = sorted.map((item) => [
      item.name,
      item.sku,
      item.qty,
      item.min,
      item.unitCost.toFixed(2),
      (item.qty * item.unitCost).toFixed(2),
      isLow(item) ? "yes" : "",
      isLow(item) ? reorderQty(item) : "",
      item.catalogId ? (catalog.find((line) => line.id === item.catalogId)?.name.en ?? item.catalogId) : "",
    ]);
    download(`dvs-stock-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(header, rows), "text/csv");
  }

  const editingItem = editing && editing !== "new" ? (stock.find((item) => item.id === editing) ?? null) : null;

  return (
    <>
      <PageTitle
        title={L("Stock", "מלאי")}
        sub={L("Parts in the van", "חלקים ברכב")}
        action={
          <Btn tone="accent" onClick={() => setUi({ editing: "new" })}>
            <Plus className="size-4" />
            {L("Add item", "הוסף פריט")}
          </Btn>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={L("Inventory value", "שווי מלאי")} value={money(value)} tone="accent" />
        <StatCard label={L("Items", "פריטים")} value={stock.length} hint={L("{n} units", "{n} יחידות", { n: round2(stock.reduce((s, i) => s + i.qty, 0)) })} />
        <StatCard
          label={L("Low", "חסר")}
          value={low.length}
          tone={low.length ? "danger" : "ok"}
          hint={low.length ? L("Tap for the shopping list", "הקישו לרשימת הקניות") : L("All stocked", "הכול במלאי")}
          onClick={low.length ? () => setUi({ focusShopping: true }) : undefined}
        />
        <StatCard
          label={L("To restock", "עלות השלמה")}
          value={money(reorderCost)}
          hint={partsPerJob > 0 ? L("parts ≈ {a} per job", "חלקים ≈ {a} לעבודה", { a: money(partsPerJob) }) : L("up to par level", "עד רמת היעד")}
        />
      </div>

      <div className="rounded-xl border border-line bg-surface px-4 py-2">
        <Toggle
          on={settings.autoStock}
          onChange={(autoStock) => patchSettings({ autoStock })}
          label={L("Use stock automatically", "הורדה אוטומטית מהמלאי")}
          hint={L(
            "When a job is saved, take one of each item linked to a line on that job.",
            "כששומרים עבודה, יורדת יחידה מכל פריט שמקושר לשורה בעבודה.",
          )}
        />
      </div>

      {stock.length === 0 ? (
        <EmptyState
          icon={<Boxes className="size-8" />}
          title={L("No stock yet", "אין עדיין מלאי")}
          body={L("Add the parts you carry so you know when to reorder.", "הוסיפו את החלקים שאתם נושאים כדי לדעת מתי להזמין.")}
          action={
            <Btn tone="accent" onClick={() => setUi({ editing: "new" })}>
              <Plus className="size-4" />
              {L("Add item", "הוסף פריט")}
            </Btn>
          }
        />
      ) : (
        <Section
          title={L("Items", "פריטים")}
          action={
            <Btn size="sm" tone="outline" onClick={() => setUi({ counting: true })}>
              <ClipboardList className="size-3.5" />
              {L("Quick count", "ספירה מהירה")}
            </Btn>
          }
        >
          <div className="mb-3 overflow-x-auto">
            <Segment<"all" | "low" | "linked" | "soon">
              label={L("Show", "הצג")}
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: L("All {n}", "הכול {n}", { n: stock.length }) },
                { id: "low", label: L("Low {n}", "חסר {n}", { n: low.length }) },
                { id: "soon", label: L("Runs out soon {n}", "ייגמר בקרוב {n}", { n: soonCount }) },
                { id: "linked", label: L("Auto-used", "בהורדה אוטומטית") },
              ]}
            />
          </div>
          {stock.length > 6 ? (
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                className={cn(controlClass, "ps-10")}
                placeholder={L("Search name or SKU", "חיפוש לפי שם או מק\"ט")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          ) : null}
          {visible.length === 0 ? <p className="py-4 text-center text-sm text-muted">{L("Nothing matches.", "אין התאמות.")}</p> : null}
          <ul className="space-y-2">
            {visible.map((item) => {
              const lowNow = isLow(item);
              const linked = catalogName(item.catalogId);
              const use = usage.get(item.id);
              return (
                <li
                  key={item.id}
                  className={cn("rounded-lg border px-3 py-2.5", lowNow ? "border-danger bg-danger-soft" : "border-line bg-surface-2")}
                >
                  <div className="flex items-center gap-3">
                    <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setUi({ editing: item.id })}>
                      <span className="flex items-center gap-2">
                        <span className="truncate font-bold">{item.name}</span>
                        {lowNow ? <Badge tone="danger">{L("Low", "חסר")}</Badge> : null}
                      </span>
                      <span dir="ltr" className="block truncate text-start font-mono text-xs text-muted">
                        {[item.sku, `${money(item.unitCost)} ea`, `= ${money(item.qty * item.unitCost)}`].filter(Boolean).join(" · ")}
                      </span>
                      {linked ? (
                        <span className="block truncate text-xs text-faint">
                          {L("Used by", "בשימוש ב")}: {linked}
                          {use && use.jobs > 0 ? ` · ${L("{n}/week", "{n} בשבוע", { n: use.perWeek })}` : ""}
                          {use?.daysLeft !== null && use?.daysLeft !== undefined ? (
                            <span className={cn(use.daysLeft <= 14 && "font-bold text-warn")}> · {L("~{n} days left", "~{n} ימים", { n: use.daysLeft })}</span>
                          ) : null}
                        </span>
                      ) : null}
                      {item.location || item.supplier ? (
                        <span className="flex items-center gap-1 truncate text-xs text-faint">
                          {item.location ? (
                            <>
                              <MapPin className="size-3 shrink-0" />
                              {item.location}
                            </>
                          ) : null}
                          {item.location && item.supplier ? " · " : ""}
                          {item.supplier ?? ""}
                        </span>
                      ) : null}
                    </button>
                    <div dir="ltr" className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="grid size-11 place-items-center rounded-lg border border-line bg-surface text-fg disabled:opacity-30"
                        disabled={item.qty <= 0}
                        onClick={() => {
                          adjustStock(item.id, -1);
                          buzz(8);
                        }}
                        aria-label={L("One less", "אחד פחות")}
                      >
                        <Minus className="size-4" />
                      </button>
                      <span className="w-14 text-center">
                        <span className={cn("block font-mono text-lg leading-none font-extrabold", lowNow ? "text-danger" : "")}>{item.qty}</span>
                        <span className="block text-[10px] text-faint">min {item.min}</span>
                      </span>
                      <button
                        type="button"
                        className="grid size-11 place-items-center rounded-lg border border-line bg-surface text-fg"
                        onClick={() => {
                          adjustStock(item.id, 1);
                          buzz(8);
                        }}
                        aria-label={L("One more", "אחד יותר")}
                      >
                        <Plus className="size-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <div id="stock-shopping" className="scroll-mt-4">
        <Section
          title={L("Shopping list", "רשימת קניות")}
          action={
            stock.length > 0 ? (
              <Btn tone="ghost" onClick={exportCsv}>
                <Download className="size-4" />
                CSV
              </Btn>
            ) : null
          }
        >
          {shopping.length === 0 ? (
            <p className="text-sm text-muted">{L("Nothing is below its minimum. Nice.", "שום פריט לא מתחת למינימום.")}</p>
          ) : (
            <>
              <ul className="divide-y divide-line">
                {shopping.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{item.name}</span>
                      <span className="block text-xs text-faint">
                        {L("Have {q}, min {m}", "יש {q}, מינימום {m}", { q: item.qty, m: item.min })}
                      </span>
                    </span>
                    <span dir="ltr" className="shrink-0 text-end font-mono">
                      <span className="block font-bold">+{reorderQty(item)}</span>
                      {item.unitCost > 0 ? <span className="block text-xs text-muted">{money(reorderQty(item) * item.unitCost)}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn
                  onClick={() => {
                    void copyText(shoppingText(shopping, settings.businessName)).then((ok) =>
                      ok ? toast.success(L("Copied", "הועתק")) : toast.error(L("Couldn't copy", "ההעתקה נכשלה")),
                    );
                  }}
                >
                  <Copy className="size-4" />
                  {L("Copy list", "העתק רשימה")}
                </Btn>
                <Btn onClick={() => window.open(whatsappUrl("", shoppingText(shopping, settings.businessName)), "_blank", "noopener,noreferrer")}>
                  <Share2 className="size-4" />
                  WhatsApp
                </Btn>
              </div>
            </>
          )}
        </Section>
      </div>

      <StockEditor
        key={editing ?? "closed"}
        open={editing !== null}
        item={editingItem}
        onClose={() => setUi({ editing: null })}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Add / edit sheet                                                    */
/* ------------------------------------------------------------------ */

function StockEditor({ open, item, onClose }: { open: boolean; item: StockItem | null; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const upsert = useDvs((state) => state.upsert);
  const removeFrom = useDvs((state) => state.removeFrom);
  const [draft, setDraft] = useState<StockItem>(
    () => item ?? { id: uid("st"), name: "", sku: "", qty: 0, min: 1, unitCost: 0, catalogId: null },
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const catalog = catalogAll();
  const set = (partial: Partial<StockItem>) => setDraft((current) => ({ ...current, ...partial }));
  const canSave = draft.name.trim().length > 0;

  function save() {
    if (!canSave) return;
    upsert("stock", { ...draft, name: draft.name.trim(), sku: draft.sku.trim(), qty: round2(draft.qty), min: round2(draft.min), unitCost: round2(draft.unitCost) });
    toast.success(item ? L("Item updated", "הפריט עודכן") : L("Item added", "הפריט נוסף"));
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item ? L("Edit item", "עריכת פריט") : L("New stock item", "פריט מלאי חדש")}
      footer={
        <div className="flex gap-2 pb-3">
          {item ? (
            <Btn
              tone="danger"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                removeFrom("stock", item.id);
                toast.success(L("Item deleted", "הפריט נמחק"));
                onClose();
              }}
            >
              <Trash2 className="size-4" />
              {confirmDelete ? L("Tap again to delete", "הקישו שוב למחיקה") : L("Delete", "מחק")}
            </Btn>
          ) : null}
          <Btn tone="accent" className="flex-1" disabled={!canSave} onClick={save}>
            {item ? <Pencil className="size-4" /> : <Plus className="size-4" />}
            {L("Save", "שמור")}
          </Btn>
        </div>
      }
    >
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Field label={L("Name", "שם")}>
          <input className={controlClass} value={draft.name} autoFocus={!item} onChange={(event) => set({ name: event.target.value })} />
        </Field>
        <Field label={L("SKU / part number", "מק\"ט")}>
          <input dir="ltr" className={cn(controlClass, "font-mono")} value={draft.sku} onChange={(event) => set({ sku: event.target.value })} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={L("On hand", "במלאי")}>
            <NumberInput value={draft.qty} onChange={(n) => set({ qty: Math.max(0, n) })} />
          </Field>
          <Field label={L("Minimum", "מינימום")}>
            <NumberInput value={draft.min} onChange={(n) => set({ min: Math.max(0, n) })} />
          </Field>
          <Field label={L("Unit cost $", "עלות ליחידה $")}>
            <NumberInput value={draft.unitCost} onChange={(n) => set({ unitCost: Math.max(0, n) })} />
          </Field>
        </div>
        <Field label={L("Linked price-book line", "שורת מחירון מקושרת")}>
          <select className={controlClass} value={draft.catalogId ?? ""} onChange={(event) => set({ catalogId: event.target.value || null })}>
            <option value="">{L("None", "ללא")}</option>
            {catalog.map((line) => (
              <option key={line.id} value={line.id}>
                {line.name[lang]}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-faint">
          {L(
            "Use one each time a job with this line is saved (when automatic stock is on).",
            "יורדת יחידה בכל פעם שנשמרת עבודה עם השורה הזו (כשההורדה האוטומטית פעילה).",
          )}
        </p>
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
