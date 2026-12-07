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
  const low = sorted.filter(isLow);
  const shopping = low.filter((item) => reorderQty(item) > 0);
  const value = stock.reduce((sum, item) => sum + item.qty * item.unitCost, 0);
  const reorderCost = shopping.reduce((sum, item) => sum + reorderQty(item) * item.unitCost, 0);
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

  useEffect(() => {
    if (!focusShopping) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("stock-shopping")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setUi({ focusShopping: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusShopping, setUi]);

  function exportCsv() {
    const header = ["Name", "SKU", "Qty", "Min", "Par", "Unit cost", "Value", "Low", "Reorder qty", "Linked catalog line", "Supplier", "Link", "Location", "Uses per week", "Last counted"];
    const rows = sorted.map((item) => [
      item.name,
      item.sku,
      item.qty,
      item.min,
      parOf(item),
      item.unitCost.toFixed(2),
      (item.qty * item.unitCost).toFixed(2),
      isLow(item) ? "yes" : "",
      isLow(item) ? reorderQty(item) : "",
      item.catalogId ? (catalog.find((line) => line.id === item.catalogId)?.name.en ?? item.catalogId) : "",
      item.supplier ?? "",
      item.url ?? "",
      item.location ?? "",
      usage.get(item.id)?.perWeek ?? "",
      item.countedAt?.slice(0, 10) ?? "",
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
                        </span>
                      ) : null}
                      {use && use.jobs > 0 ? (
                        <span className="block truncate text-xs text-muted">
                          {L("{n} a week", "{n} בשבוע", { n: use.perWeek })}
                          {use.daysLeft !== null ? (
                            <span className={cn(use.daysLeft <= 14 && "font-bold text-warn")}> · {L("~{n} days left", "~{n} ימים נשארו", { n: use.daysLeft })}</span>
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
              {bySupplier.map(([supplier, items]) => (
                <div key={supplier || "none"} className="mb-2">
                  {bySupplier.length > 1 || supplier ? (
                    <p className="mt-1 text-[11px] font-bold tracking-widest text-faint uppercase">{supplier || L("No supplier", "ללא ספק")}</p>
                  ) : null}
                  <ul className="divide-y divide-line">
                    {items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.name}</span>
                          <span className="block text-xs text-faint">
                            {L("Have {q}, min {m}, par {p}", "יש {q}, מינימום {m}, יעד {p}", { q: item.qty, m: item.min, p: parOf(item) })}
                          </span>
                        </span>
                        <span dir="ltr" className="shrink-0 text-end font-mono">
                          <span className="block font-bold">+{reorderQty(item)}</span>
                          {item.unitCost > 0 ? <span className="block text-xs text-muted">{money(reorderQty(item) * item.unitCost)}</span> : null}
                        </span>
                        {item.url ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="press grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface-2"
                            title={L("Open supplier page", "פתח את דף הספק")}
                          >
                            <ExternalLink className="size-4" />
                            <span className="sr-only">{L("Open supplier page", "פתח את דף הספק")}</span>
                          </a>
                        ) : null}
                        <Btn size="sm" onClick={() => bought(item)} title={L("Bought: add to stock", "נקנה: הוסף למלאי")}>
                          <Check className="size-3.5" />
                          {L("Got it", "נקנה")}
                        </Btn>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn tone="accent" onClick={boughtAll}>
                  <PackageCheck className="size-4" />
                  {L("Bought all", "נקנה הכול")}
                </Btn>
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

      <QuickCount open={counting} onClose={() => setUi({ counting: false })} />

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
  const stockAll = useDvs((state) => state.stock);
  const priceBook = useDvs((state) => state.settings.priceBook);
  const dupe = stockAll.find((other) => other.id !== draft.id && other.name.trim().toLowerCase() === draft.name.trim().toLowerCase() && draft.name.trim());
  const linkedLine = draft.catalogId ? catalog.find((line) => line.id === draft.catalogId) : null;
  const linkedPrice = linkedLine ? (priceBook[linkedLine.id] ?? linkedLine.price) : null;
  const badUrl = Boolean(draft.url?.trim()) && !/^https?:\/\//i.test(draft.url!.trim());

  function save() {
    if (!canSave) return;
    const url = draft.url?.trim() ? (badUrl ? `https://${draft.url.trim()}` : draft.url.trim()) : undefined;
    upsert("stock", { ...draft, url, supplier: draft.supplier?.trim() || undefined, location: draft.location?.trim() || undefined, name: draft.name.trim(), sku: draft.sku.trim(), qty: round2(draft.qty), min: round2(draft.min), unitCost: round2(draft.unitCost) });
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
        {dupe ? <p className="-mt-2 text-xs text-warn">{L("You already have an item called \"{n}\".", "כבר יש פריט בשם \"{n}\".", { n: dupe.name })}</p> : null}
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
        <Field label={L("Restock up to (par)", "להשלים עד (יעד)")}>
          <NumberInput value={draft.par ?? draft.min * 2} onChange={(n) => set({ par: Math.max(0, n) })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("Supplier", "ספק")}>
            <input className={controlClass} value={draft.supplier ?? ""} list="dvs-suppliers" onChange={(event) => set({ supplier: event.target.value })} placeholder="Home Depot, Grainger…" />
            <datalist id="dvs-suppliers">
              {[...new Set(stockAll.map((s) => s.supplier?.trim()).filter(Boolean))].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
          <Field label={L("Bin / shelf", "תא / מדף")}>
            <input className={controlClass} value={draft.location ?? ""} onChange={(event) => set({ location: event.target.value })} placeholder={L("Left drawer 2", "מגירה שמאלית 2")} />
          </Field>
        </div>
        <Field label={L("Reorder link", "קישור להזמנה")}>
          <input dir="ltr" type="url" inputMode="url" className={controlClass} value={draft.url ?? ""} onChange={(event) => set({ url: event.target.value })} placeholder="https://" />
        </Field>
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
        {linkedPrice !== null && draft.unitCost > 0 ? (
          <p className={cn("text-xs font-semibold", linkedPrice > draft.unitCost ? "text-ok" : "text-danger")}>
            {L("Sells for {p} · margin {m} ({pct}%)", "נמכר ב-{p} · רווח {m} ({pct}%)", {
              p: money(linkedPrice),
              m: money(linkedPrice - draft.unitCost),
              pct: linkedPrice > 0 ? Math.round(((linkedPrice - draft.unitCost) / linkedPrice) * 100) : 0,
            })}
          </p>
        ) : null}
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

/* ------------------------------------------------------------------ */
/* Quick count: walk the van, one item at a time, no barcodes          */
/* ------------------------------------------------------------------ */

function QuickCount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  return (
    <Sheet open={open} onClose={onClose} title={L("Quick count", "ספירה מהירה")}>
      {open ? <QuickCountBody onClose={onClose} /> : null}
    </Sheet>
  );
}

function QuickCountBody({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const stock = useDvs((state) => state.stock);
  const upsert = useDvs((state) => state.upsert);
  // Walk in bin order so the count follows the van, then by name.
  const items = useMemo(
    () => [...stock].sort((a, b) => (a.location ?? "~").localeCompare(b.location ?? "~") || a.name.localeCompare(b.name)),
    // Freeze the order for the walk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(items.map((item) => [item.id, item.qty])));
  const [index, setIndex] = useState(0);
  const item = items[index];
  const changed = items.filter((it) => (counts[it.id] ?? it.qty) !== it.qty);
  const variance = changed.reduce((sum, it) => sum + ((counts[it.id] ?? it.qty) - it.qty) * it.unitCost, 0);

  const apply = () => {
    const now = new Date().toISOString();
    const before = items.map((it) => stock.find((s) => s.id === it.id) ?? it);
    for (const it of items) {
      const current = useDvs.getState().stock.find((s) => s.id === it.id);
      if (current) upsert("stock", { ...current, qty: Math.max(0, counts[it.id] ?? current.qty), countedAt: now });
    }
    toast.success(L("Count saved · {n} changed", "הספירה נשמרה · {n} שונו", { n: changed.length }), {
      action: { label: L("Undo", "בטל"), onClick: () => before.forEach((it) => useDvs.getState().upsert("stock", it)) },
    });
    onClose();
  };

  if (!item) return <EmptyState title={L("No stock to count", "אין מלאי לספור")} />;
  const value = counts[item.id] ?? item.qty;
  const set = (n: number) => setCounts((c) => ({ ...c, [item.id]: Math.max(0, Math.round(n * 100) / 100) }));
  const last = index >= items.length - 1;

  return (
    <div className="space-y-4">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={index + 1}>
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${((index + 1) / items.length) * 100}%` }} />
      </div>
      <p className="text-xs text-faint">{L("Item {i} of {n}", "פריט {i} מתוך {n}", { i: index + 1, n: items.length })}</p>
      <div className="text-center">
        <p className="text-lg font-extrabold">{item.name}</p>
        <p className="text-xs text-muted">
          {[item.location, item.sku].filter(Boolean).join(" · ") || "\u00a0"}
        </p>
        <p className="mt-1 text-xs text-faint">{L("System says {n}", "במערכת: {n}", { n: item.qty })}</p>
      </div>
      <div dir="ltr" className="flex items-center justify-center gap-3">
        <button type="button" className="press grid size-14 place-items-center rounded-xl border border-line bg-surface-2" aria-label={L("One less", "אחד פחות")} onClick={() => set(value - 1)}>
          <Minus className="size-6" />
        </button>
        <NumberInput className="h-16 w-28 text-center text-3xl font-extrabold" value={value} ariaLabel={L("Counted", "נספר")} onChange={set} />
        <button type="button" className="press grid size-14 place-items-center rounded-xl border border-line bg-surface-2" aria-label={L("One more", "אחד יותר")} onClick={() => set(value + 1)}>
          <Plus className="size-6" />
        </button>
      </div>
      {value !== item.qty ? (
        <p className={cn("text-center text-sm font-bold", value < item.qty ? "text-danger" : "text-ok")}>
          {value > item.qty ? "+" : "−"}
          {Math.abs(value - item.qty)} {L("vs system", "מול המערכת")}
        </p>
      ) : (
        <p className="text-center text-sm text-faint">{L("Matches", "תואם")}</p>
      )}
      <div className="flex gap-2">
        <Btn className="flex-1" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          {L("Back", "הקודם")}
        </Btn>
        {last ? (
          <Btn tone="accent" className="flex-[2]" onClick={apply}>
            <Check className="size-4" />
            {L("Save count", "שמור ספירה")}
          </Btn>
        ) : (
          <Btn tone="accent" className="flex-[2]" onClick={() => setIndex(index + 1)}>
            {L("Next", "הבא")}
          </Btn>
        )}
      </div>
      {changed.length ? (
        <p className="text-center text-xs text-muted">
          {L("{n} changed so far · {v} in value", "{n} שונו עד כה · {v} בשווי", { n: changed.length, v: `${variance >= 0 ? "+" : "−"}${money(Math.abs(variance))}` })}
          {!last ? (
            <>
              {" · "}
              <button type="button" className="font-bold text-accent" onClick={apply}>
                {L("Save now", "שמור עכשיו")}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
