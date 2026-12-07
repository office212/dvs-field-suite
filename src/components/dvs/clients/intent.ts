import { useEffect } from "react";

/**
 * Lets the command palette (or any other screen) ask the Clients screen to
 * open a client or a filter. The request waits here until the screen mounts
 * and takes it, so it works whether or not Clients is already on screen.
 */
export type ClientsIntent = { kind: "open"; key: string } | { kind: "filter"; filter: "due" | "owes" };

let pending: ClientsIntent | null = null;
const listeners = new Set<() => void>();

export function requestClients(intent: ClientsIntent) {
  pending = intent;
  for (const listener of listeners) listener();
}

export function useClientsIntent(handle: (intent: ClientsIntent) => void) {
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
