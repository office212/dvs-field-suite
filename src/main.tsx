import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BookingView } from "./components/dvs/booking/BookingView";
import { CustomerView } from "./components/dvs/CustomerView";
import "./styles.css";
import { toast } from "sonner";
import { useDvs } from "./lib/dvs/store";
import { loadDemoBusiness, removeDemoBusiness } from "./lib/dvs/demo";
import { openDocs } from "./components/dvs/docs/state";
import { buildShareLink } from "./lib/dvs/sharelink";
import { buildBookingLink } from "./lib/dvs/booking";

// Console handle for power users and for the README screenshot script:
// __dvs.store.getState() shows everything the app knows.
Object.assign(window, { __dvs: { store: useDvs, loadDemo: loadDemoBusiness, removeDemo: removeDemoBusiness, openDocs, buildShareLink, buildBookingLink } });

// A digital certificate link (#c=...) opens the read-only customer page
// instead of the app: no stored data is loaded and no worker is installed.
// A booking link (#b=...) opens the public "request a visit" page the same way.
const customerLink = location.hash.startsWith("#c=") || location.hash.startsWith("#b=");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{location.hash.startsWith("#b=") ? <BookingView /> : customerLink ? <CustomerView /> : <App />}</StrictMode>,
);

// Pasting a certificate or booking link into a tab that already runs the app.
if (!customerLink) {
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#c=") || location.hash.startsWith("#b=")) location.reload();
  });
}

// Offline support: register the service worker in production builds only.
// A new version waits until the user taps "Update", so a job in progress is never reloaded.
if (!customerLink && import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        const offer = (worker: ServiceWorker) => {
          const he = document.documentElement.lang === "he";
          toast(he ? "גרסה חדשה זמינה" : "New version ready", {
            duration: Infinity,
            action: { label: he ? "עדכן" : "Update", onClick: () => worker.postMessage({ type: "SKIP_WAITING" }) },
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) offer(worker);
          });
        });
      })
      .catch(() => {
        /* the app still works online without the worker */
      });
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
  });
}
