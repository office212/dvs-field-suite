import { context2d, makeCanvas } from "@/lib/dvs/canvas";
import { REEL_FPS, REEL_H, REEL_W } from "@/lib/dvs/reel";

/**
 * Real-time capture of the reel with MediaRecorder. MP4 (H.264) first: Safari
 * and current Chrome record it and every social app takes it. WebM is the
 * fallback for older Chrome and Firefox.
 */
const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01F",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export function pickMime(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return null;
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

export function canRecord() {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") return false;
  const probe = document.createElement("canvas");
  return typeof probe.captureStream === "function" && pickMime() !== null;
}

export function extensionFor(mime: string) {
  return mime.startsWith("video/mp4") ? "mp4" : "webm";
}

export type RecordResult = { blob: Blob; mime: string };

/**
 * Play the animation once in real time on a hidden full-size canvas and
 * record it. `draw` paints the frame for t seconds. Resolves null if aborted.
 */
export async function recordReel(
  draw: (ctx: CanvasRenderingContext2D, t: number) => void,
  duration: number,
  onProgress: (p: number) => void,
  signal: AbortSignal,
): Promise<RecordResult | null> {
  const mime = pickMime();
  if (!mime) throw new Error("recording not supported");
  const canvas = makeCanvas(REEL_W, REEL_H);
  // Some engines only feed frames from canvases that are in the document.
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", left: "-10000px", top: "0", width: "108px", height: "192px", opacity: "0", pointerEvents: "none" });
  document.body.appendChild(canvas);
  const ctx = context2d(canvas);
  draw(ctx, 0);
  const stream = canvas.captureStream(REEL_FPS);
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  } catch {
    recorder = new MediaRecorder(stream);
  }
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  try {
    recorder.start(500);
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        if (signal.aborted) return resolve();
        const t = (performance.now() - t0) / 1000;
        draw(ctx, Math.min(t, duration));
        onProgress(Math.min(1, t / duration));
        // A few extra frames of the last scene so players don't cut it short.
        if (t >= duration + 0.3) return resolve();
        if (document.hidden) window.setTimeout(tick, 1000 / REEL_FPS);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    canvas.remove();
  }
  if (signal.aborted) return null;
  const type = recorder.mimeType || mime;
  const blob = new Blob(chunks, { type: type.split(";")[0] });
  if (blob.size === 0) throw new Error("empty recording");
  return { blob, mime: type };
}
