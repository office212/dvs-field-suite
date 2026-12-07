import { useDvs } from "./store";
import type { Job } from "./types";

/**
 * Automatic job history. Watches the visit on screen and writes a line to
 * job.log when something worth remembering happens: the clock starts or
 * stops, the stage moves, payment status changes, the client signs, photos
 * arrive. The tech never types any of it.
 */

function describe(prev: Job, next: Job): string[] {
  const out: string[] = [];
  const runningBefore = prev.clock.some((span) => span.end === null);
  const runningNow = next.clock.some((span) => span.end === null);
  if (!runningBefore && runningNow) out.push("Clock started");
  if (runningBefore && !runningNow) out.push("Clock stopped");
  if (prev.stage !== next.stage) out.push(`Stage: ${prev.stage} → ${next.stage}`);
  if (prev.payStatus !== next.payStatus) out.push(`Payment: ${next.payStatus}${next.payStatus === "paid" ? ` (${next.payMethod})` : ""}`);
  if (!prev.signature && next.signature) out.push("Client signed");
  if (prev.signature && !next.signature) out.push("Signature cleared");
  const photos = (job: Job) => job.photoBefore.length + job.photoAfter.length + (job.meterBefore ? 1 : 0) + (job.meterAfter ? 1 : 0);
  const added = photos(next) - photos(prev);
  if (added > 0) out.push(`${added} photo${added > 1 ? "s" : ""} added`);
  if (prev.airAfter === 0 && next.airAfter > 0) out.push(`After reading: ${next.airAfter} ${next.unit}`);
  if (prev.docKind !== next.docKind) out.push(`Document: ${next.docKind}`);
  if (!prev.reviewAskedAt && next.reviewAskedAt) out.push("Review ask sent");
  if (prev.checklist.length < next.checklist.length && next.checklist.length === useDvs.getState().settings.safetyItems.length) {
    out.push("Safety checklist complete");
  }
  return out;
}

let started = false;

export function startJobLog() {
  if (started) return;
  started = true;
  useDvs.subscribe((state, prev) => {
    if (!state.hydrated || !prev.hydrated) return;
    if (state.job === prev.job || state.job.id !== prev.job.id) return;
    const lines = describe(prev.job, state.job);
    if (!lines.length) return;
    const at = new Date().toISOString();
    // Written straight into state so it doesn't become its own undo step.
    useDvs.setState({ job: { ...state.job, log: [...state.job.log, ...lines.map((text) => ({ at, text }))].slice(-80) } });
  });
  // Saving is an action, not a job change, so mark it from the archive side.
  useDvs.subscribe((state, prev) => {
    if (!state.hydrated || state.archive === prev.archive) return;
    const saved = state.archive[0];
    if (!saved || saved.job.id !== state.job.id || prev.archive[0] === saved) return;
    const last = state.job.log[state.job.log.length - 1];
    if (last && last.text === "Saved" && Date.now() - Date.parse(last.at) < 5000) return;
    useDvs.setState({ job: { ...state.job, log: [...state.job.log, { at: new Date().toISOString(), text: "Saved" }].slice(-80) } });
  });
}
