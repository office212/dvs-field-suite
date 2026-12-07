import { create } from "zustand";

/**
 * Open / close state of the payment sheets. Kept out of the main store:
 * nothing here is persisted.
 */
type PaymentSheetsState = {
  request: { jobId: string | null; amount: number | null } | null;
  settingsOpen: boolean;
  /** Bumped on every open so the sheets reset their local fields. */
  nonce: number;
  closeRequest: () => void;
  closeSettings: () => void;
};

export const usePaymentSheets = create<PaymentSheetsState>()((set) => ({
  request: null,
  settingsOpen: false,
  nonce: 0,
  closeRequest: () => set({ request: null }),
  closeSettings: () => set({ settingsOpen: false }),
}));

/** Open the "Request payment" sheet. With no jobId it uses the visit on screen. */
export function openPaymentRequest(opts: { jobId?: string; amount?: number } = {}) {
  usePaymentSheets.setState((state) => ({
    request: { jobId: opts.jobId ?? null, amount: opts.amount ?? null },
    nonce: state.nonce + 1,
  }));
}

/** Open the payment methods setup as its own sheet (works from anywhere). */
export function openPaymentSettings() {
  usePaymentSheets.setState((state) => ({ settingsOpen: true, nonce: state.nonce + 1 }));
}
