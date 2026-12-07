import { create } from "zustand";
import { latestJobs } from "@/lib/dvs/book";
import type { Job, ReportLang, SavedJob } from "@/lib/dvs/types";

/**
 * Open / close state of the Documents center. It is kept out of the main
 * store on purpose: nothing here is persisted, and the app's Overlay union
 * belongs to the shell.
 */
export type DocType =
  | "invoice"
  | "estimate"
  | "receipt"
  | "statement"
  | "plan"
  | "link"
  | "inspection"
  | "warranty"
  | "thanks"
  | "messages";

export type DocsOptions = {
  jobId?: string;
  clientKey?: string;
  planId?: string;
  lang?: ReportLang;
};

type DocsState = {
  open: boolean;
  kind: DocType;
  jobId: string | null;
  clientKey: string | null;
  planId: string | null;
  lang: ReportLang | null;
  /** Bumped on every openDocs() so the center can reset its local fields. */
  nonce: number;
  setKind: (kind: DocType) => void;
  close: () => void;
};

export const useDocs = create<DocsState>()((set) => ({
  open: false,
  kind: "invoice",
  jobId: null,
  clientKey: null,
  planId: null,
  lang: null,
  nonce: 0,
  setKind: (kind) => set({ kind }),
  close: () => set({ open: false }),
}));

/** Open the Documents center on a given document, e.g. openDocs("invoice", { jobId }). */
export function openDocs(kind: DocType = "invoice", opts: DocsOptions = {}) {
  useDocs.setState((state) => ({
    open: true,
    kind,
    jobId: opts.jobId ?? null,
    clientKey: opts.clientKey ?? null,
    planId: opts.planId ?? null,
    lang: opts.lang ?? null,
    nonce: state.nonce + 1,
  }));
}

/**
 * Jobs a document can be made for: the visit on screen first (it may have
 * unsaved edits), then every saved job once, newest save first.
 */
export function docJobs(current: Job, archive: SavedJob[]): Job[] {
  return [current, ...latestJobs(archive).filter((job) => job.id !== current.id)];
}
