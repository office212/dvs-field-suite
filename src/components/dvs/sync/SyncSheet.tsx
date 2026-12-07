import { ArrowLeft, ArrowRight, Download, FolderOpen, Inbox, Send, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";
import { previewPack, readPackFile, SyncError, useCrew, validatePack, type SyncLogEntry } from "@/lib/dvs/sync";
import { tx, useTx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { Btn, Sheet } from "../ui";
import { errorText, groupLabel, kindLabel, stampLabel } from "./labels";
import { Preview } from "./Preview";
import { SendDay } from "./SendDay";
import { SendReturn } from "./SendReturn";
import { useSyncUi } from "./state";

export { openSync } from "./state";

/** Read, validate and diff a pack file, then show the preview. */
export async function openPackFile(file: File) {
  const lang = useDvs.getState().settings.uiLang;
  try {
    const raw = await readPackFile(file);
    const valid = validatePack(raw);
    useSyncUi.getState().showPreview(previewPack(valid));
  } catch (error) {
    toast.error(errorText(lang, error instanceof SyncError ? error.code : "unknown"));
  }
}

/**
 * The Crew sync sheet. Safe to mount in several places: only the first
 * mounted copy renders, so Settings and the app shell can both include it.
 */
export function SyncSheet() {
  const hostId = useId();
  const hosts = useSyncUi((state) => state.hosts);
  useEffect(() => {
    useSyncUi.setState((state) => ({ hosts: [...state.hosts, hostId] }));
    return () => useSyncUi.setState((state) => ({ hosts: state.hosts.filter((id) => id !== hostId) }));
  }, [hostId]);
  if (hosts[0] !== hostId) return null;
  return <SyncSheetBody />;
}

function SyncSheetBody() {
  const L = useTx();
  const open = useSyncUi((state) => state.open);
  const view = useSyncUi((state) => state.view);
  const preview = useSyncUi((state) => state.preview);
  const nonce = useSyncUi((state) => state.nonce);
  const setView = useSyncUi((state) => state.setView);
  const close = useSyncUi((state) => state.close);
  const lang = useDvs((state) => state.settings.uiLang);
  const [dragging, setDragging] = useState(false);

  const title =
    view === "day"
      ? L("Send day pack", "שליחת חבילת יום")
      : view === "return"
        ? L("Send return pack", "שליחת חבילת חזרה")
        : view === "preview"
          ? L("Review the pack", "בדיקת החבילה")
          : L("Crew sync", "סנכרון צוות");

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void openPackFile(file);
  }

  const Back = lang === "he" ? ArrowRight : ArrowLeft;
  const home = () => useSyncUi.setState({ view: "home", preview: null });

  return (
    <Sheet open={open} onClose={close} title={title} wide>
      <div
        className="relative min-w-0"
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setDragging(false);
        }}
        onDrop={onDrop}
      >
        {view !== "home" ? (
          <button type="button" onClick={home} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-muted hover:text-fg">
            <Back className="size-4" />
            {L("Crew sync", "סנכרון צוות")}
          </button>
        ) : null}
        {view === "day" ? (
          <SendDay key={`day-${nonce}`} onDone={() => setView("home")} />
        ) : view === "return" ? (
          <SendReturn key={`return-${nonce}`} onDone={() => setView("home")} />
        ) : view === "preview" && preview ? (
          <Preview key={preview.pack.id + nonce} preview={preview} onDone={home} />
        ) : (
          <Home />
        )}
        {dragging ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-accent-soft/90">
            <p className="flex items-center gap-2 text-sm font-bold text-accent">
              <Inbox className="size-5" />
              {L("Drop the pack to open it", "שחררו את החבילה כדי לפתוח")}
            </p>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function Home() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const role = useCrew((state) => state.role);
  const log = useCrew((state) => state.log);
  const clearLog = useCrew((state) => state.clearLog);
  const pickFile = useSyncUi((state) => state.pickFile);
  const setView = useSyncUi((state) => state.setView);
  const input = useRef<HTMLInputElement>(null);
  // Clearing the log is a two-tap: the first tap arms it for 4 seconds.
  const [armClear, setArmClear] = useState(false);
  useEffect(() => {
    if (!armClear) return;
    const id = setTimeout(() => setArmClear(false), 4000);
    return () => clearTimeout(id);
  }, [armClear]);

  useEffect(() => {
    if (!pickFile) return;
    useSyncUi.setState({ pickFile: false });
    input.current?.click();
  }, [pickFile]);

  const tiles = [
    {
      id: "day" as const,
      icon: <Send className="size-6" />,
      title: L("Send day pack", "שליחת חבילת יום"),
      body: L("Owner to helper: the day's visits, client notes, prices and templates.", "מהבעלים לעוזר: ביקורי היום, הערות על לקוחות, מחירון ותבניות."),
    },
    {
      id: "return" as const,
      icon: <Upload className="size-6" />,
      title: L("Send return pack", "שליחת חבילת חזרה"),
      body: L("Helper to owner: saved jobs, updates, expenses, parts used and leads.", "מהעוזר לבעלים: עבודות שנשמרו, עדכונים, הוצאות, חלקים ולידים."),
    },
  ];
  // Put the tile this phone usually sends first.
  if (role === "helper") tiles.reverse();

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        {tiles.map((tile, i) => (
          <button
            key={tile.id}
            type="button"
            onClick={() => setView(tile.id)}
            className={cn(
              "press flex min-h-28 flex-col items-start gap-2 rounded-xl border p-4 text-start transition-colors",
              i === 0 ? "border-accent bg-accent-soft" : "border-line bg-surface-2 hover:border-accent",
            )}
          >
            <span className={cn(i === 0 ? "text-accent" : "text-muted")}>{tile.icon}</span>
            <span className="text-base font-extrabold">{tile.title}</span>
            <span className="text-xs text-muted">{tile.body}</span>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-dashed border-line px-4 py-4 text-center">
        <p className="text-sm font-bold">{L("Got a pack?", "קיבלתם חבילה?")}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
          {L(
            "Open the .dvspack file you were sent. You'll see exactly what changes before anything is merged.",
            "פתחו את קובץ ה-.dvspack שקיבלתם. תראו בדיוק מה ישתנה לפני שמשהו ימוזג.",
          )}
          <span className="hidden sm:inline"> {L("You can also drop it here.", "אפשר גם לגרור אותו לכאן.")}</span>
        </p>
        <Btn className="mt-3" onClick={() => input.current?.click()}>
          <FolderOpen className="size-4" />
          {L("Open a pack", "פתיחת חבילה")}
        </Btn>
        <input
          ref={input}
          type="file"
          accept=".dvspack,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void openPackFile(file);
          }}
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold tracking-widest text-muted uppercase">{L("Sync log", "יומן סנכרון")}</h3>
          {log.length ? (
            <button
              type="button"
              className={cn("min-h-9 rounded-md px-2 text-xs font-bold", armClear ? "bg-danger-soft text-danger" : "text-muted hover:text-fg")}
              onClick={() => {
                if (!armClear) return setArmClear(true);
                setArmClear(false);
                clearLog();
              }}
            >
              {armClear ? L("Tap again to clear", "הקישו שוב לניקוי") : L("Clear", "ניקוי")}
            </button>
          ) : null}
        </div>
        {log.length ? (
          <ul className="grid gap-1.5">
            {log.map((entry) => (
              <LogRow key={entry.id} entry={entry} lang={lang} />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg bg-surface-2 px-3 py-3 text-sm text-muted">{L("No packs sent or opened yet.", "עוד לא נשלחו או נפתחו חבילות.")}</p>
        )}
      </div>
    </div>
  );
}

function LogRow({ entry, lang }: { entry: SyncLogEntry; lang: UiLang }) {
  const sent = entry.direction === "sent";
  const counts = Object.entries(entry.counts)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${safeGroup(lang, key)} ${n}`)
    .join(" · ");
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-lg bg-surface-2 px-3 py-2">
      <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full", sent ? "bg-accent-soft text-accent" : "bg-ok-soft text-ok")}>
        {sent ? <Send className="size-3.5" /> : <Download className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">
          {sent ? tx(lang, "Sent", "נשלחה") : tx(lang, "Applied", "מוזגה")} · {kindLabel(lang, entry.kind)}
          {!sent && entry.peer ? ` · ${entry.peer}` : ""}
        </span>
        <span className="block truncate text-xs text-muted">
          {stampLabel(lang, entry.at)}
          {counts ? ` · ${counts}` : ""}
        </span>
      </span>
    </li>
  );
}

function safeGroup(lang: UiLang, key: string) {
  try {
    return groupLabel(lang, key as Parameters<typeof groupLabel>[1]);
  } catch {
    return key;
  }
}
