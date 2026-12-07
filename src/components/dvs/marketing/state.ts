import { create } from "zustand";

/**
 * UI intent for the Marketing screen, kept out of the persisted store so
 * palette commands can open the wizard, the send queue or a tool sheet.
 */
type MarketingUi = {
  /** Open wizard; `segment` preselects an audience and jumps to the channel step. */
  wizard: { segment: string | null; nonce: number } | null;
  queueId: string | null;
  detailId: string | null;
  referral: boolean;
  optOuts: boolean;
  openWizard: (segment?: string | null) => void;
  closeWizard: () => void;
  openQueue: (id: string) => void;
  closeQueue: () => void;
  openDetail: (id: string) => void;
  closeDetail: () => void;
  setReferral: (open: boolean) => void;
  setOptOuts: (open: boolean) => void;
};

export const useMarketingUi = create<MarketingUi>()((set) => ({
  wizard: null,
  queueId: null,
  detailId: null,
  referral: false,
  optOuts: false,
  openWizard: (segment = null) => set({ wizard: { segment, nonce: Date.now() } }),
  closeWizard: () => set({ wizard: null }),
  openQueue: (queueId) => set({ queueId, detailId: null, wizard: null }),
  closeQueue: () => set({ queueId: null }),
  openDetail: (detailId) => set({ detailId }),
  closeDetail: () => set({ detailId: null }),
  setReferral: (referral) => set({ referral }),
  setOptOuts: (optOuts) => set({ optOuts }),
}));
