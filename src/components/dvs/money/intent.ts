import { useEffect } from "react";

export type MoneyTab = "overview" | "receivables" | "expenses" | "reports";

/**
 * Lets the command palette ask the Money screen to open a tab or a sheet.
 * The request waits here until the screen mounts and takes it.
 */
export type MoneyIntent =
  | { kind: "tab"; tab: MoneyTab }
  | { kind: "expense" }
  | { kind: "mileage" }
  | { kind: "pnl-month" }
  | { kind: "cash" }
  | { kind: "taxes" };

let pending: MoneyIntent | null = null;
const listeners = new Set<() => void>();

export function requestMoney(intent: MoneyIntent) {
  pending = intent;
  for (const listener of listeners) listener();
}

export function useMoneyIntent(handle: (intent: MoneyIntent) => void) {
  useEffect(() => {
    const take = () => {
      const intent = pending;
      pending = null;
      if (intent) handle(intent);
    };
    take();
    listeners.add(take);
    return () => {
      listeners.delete(take);
    };
    // The handler only calls state setters, so the first one is good for the screen's lifetime.
  }, []);
}
