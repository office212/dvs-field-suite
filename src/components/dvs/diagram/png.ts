import { context2d, loadImage, makeCanvas } from "@/lib/dvs/canvas";
import { renderDiagramSvg, type RenderOptions } from "@/lib/dvs/diagram";
import type { VentDiagram } from "@/lib/dvs/types";

/** Rasterize the sketch to a PNG data URL (2x by default) for sharing or attaching. */
export async function diagramPngDataUrl(diagram: VentDiagram, opts: Omit<RenderOptions, "interactive" | "selectedId"> & { scale?: number }) {
  const { svg, width, height } = renderDiagramSvg(diagram, { ...opts, interactive: false, selectedId: null, idPrefix: "png" });
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const scale = opts.scale ?? 2;
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = context2d(canvas);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/png");
}

async function dataUrlFile(dataUrl: string, name: string) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name, { type: "image/png" });
}

function downloadDataUrl(dataUrl: string, name: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Share the picture where the system share sheet takes files; download it everywhere else. */
export async function shareDiagramPng(dataUrl: string, name: string, title: string): Promise<"shared" | "downloaded" | "aborted"> {
  try {
    const file = await dataUrlFile(dataUrl, name);
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return "shared";
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "aborted";
  }
  downloadDataUrl(dataUrl, name);
  return "downloaded";
}

export { downloadDataUrl };
