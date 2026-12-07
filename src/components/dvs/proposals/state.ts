import { create } from "zustand";
import { newProposal, type ProposalKind } from "@/lib/dvs/proposals";
import { useDvs } from "@/lib/dvs/store";
import type { Proposal, ProposalStatus } from "@/lib/dvs/types";

export type ProposalFilter = "open" | ProposalStatus | "all";

/**
 * UI intent for the Proposals screen, outside the persisted store so the
 * palette and the lead sheet can open the editor or the printable copy.
 */
type ProposalsUi = {
  editing: { draft: Proposal; isNew: boolean } | null;
  /** Proposal id shown in the print preview. */
  printing: string | null;
  filter: ProposalFilter;
  edit: (draft: Proposal, isNew: boolean) => void;
  close: () => void;
  print: (id: string | null) => void;
  setFilter: (filter: ProposalFilter) => void;
};

export const useProposalsUi = create<ProposalsUi>()((set) => ({
  editing: null,
  printing: null,
  filter: "open",
  edit: (draft, isNew) => set({ editing: { draft, isNew } }),
  close: () => set({ editing: null }),
  print: (printing) => set({ printing }),
  setFilter: (filter) => set({ filter }),
}));

/** Go to Proposals and open a new draft from a template, optionally prefilled. */
export function startProposal(kind: ProposalKind, partial: Partial<Proposal> = {}) {
  const app = useDvs.getState();
  const draft = newProposal(kind, { settings: app.settings, stock: app.stock, proposals: app.proposals }, partial);
  app.setScreen("proposals");
  useProposalsUi.getState().edit(draft, true);
}
