import { useId, useMemo, type MouseEvent } from "react";
import { cn } from "@/lib/cn";
import { renderDiagramSvg } from "@/lib/dvs/diagram";
import type { ReportLang, VentDiagram } from "@/lib/dvs/types";

/**
 * The vent-run sketch as SVG. Read-only by default (certificate, previews);
 * pass onSelect to make pieces tappable.
 */
export function DiagramView({
  diagram,
  lang,
  limitFt,
  selectedId,
  onSelect,
  caption = true,
  className,
  label,
}: {
  diagram: VentDiagram;
  lang: ReportLang;
  limitFt?: number;
  selectedId?: string | null;
  onSelect?: (pieceId: string | null) => void;
  caption?: boolean;
  className?: string;
  label?: string;
}) {
  const rawId = useId();
  const idPrefix = `vd${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const { svg } = useMemo(
    () => renderDiagramSvg(diagram, { lang, limitFt, selectedId, interactive: Boolean(onSelect), caption, idPrefix }),
    [diagram, lang, limitFt, selectedId, onSelect, caption, idPrefix],
  );

  function onClick(event: MouseEvent<HTMLDivElement>) {
    if (!onSelect) return;
    const target = (event.target as Element).closest("[data-piece]");
    onSelect(target ? target.getAttribute("data-piece") : null);
  }

  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      dir="ltr"
      onClick={onSelect ? onClick : undefined}
      className={cn(
        "diagram-view overflow-hidden bg-[#FBFCFE] [&>svg]:mx-auto [&>svg]:block [&>svg]:h-auto [&>svg]:max-w-full",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
