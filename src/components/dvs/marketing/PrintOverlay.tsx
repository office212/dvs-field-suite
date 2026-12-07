import { Printer, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/dvs/backstack";
import { useTx } from "@/lib/dvs/tx";
import { Btn } from "../ui";

/**
 * Full-screen print preview: controls on the side, the paper on the right.
 * Only #print-doc prints (body[data-printing="doc"] rules in styles.css).
 * Back, Escape and the close button all close it.
 */
export function PrintOverlay({
  title,
  icon,
  controls,
  children,
  onClose,
}: {
  title: string;
  icon?: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
  onClose: () => void;
}) {
  const L = useTx();
  useBackLayer(true, onClose);
  useEffect(() => {
    document.body.dataset.printing = "doc";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete document.body.dataset.printing;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="doc-print-reset fixed inset-0 z-50 flex flex-col bg-bg text-fg">
      <header className="no-print flex items-center gap-3 border-b border-line bg-surface px-4 py-2">
        {icon ? <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent [&>svg]:size-4">{icon}</span> : null}
        <h2 className="min-w-0 flex-1 truncate text-base font-extrabold">{title}</h2>
        <button type="button" onClick={onClose} aria-label={L("Close", "סגור")} className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg">
          <X className="size-5" />
        </button>
      </header>
      <div className="doc-print-reset flex-1 overflow-y-auto">
        <div className="doc-print-reset mx-auto grid max-w-6xl grid-cols-1 gap-4 p-3 sm:p-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
          <aside className="no-print min-w-0 space-y-4 rounded-xl border border-line bg-surface p-4 lg:sticky lg:top-4">
            {controls}
            <Btn tone="accent" size="lg" className="w-full" onClick={() => window.print()}>
              <Printer className="size-4" />
              {L("Print / Save PDF", "הדפסה / שמירה כ-PDF")}
            </Btn>
          </aside>
          <div id="print-doc" className="doc-print-reset min-w-0">
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
