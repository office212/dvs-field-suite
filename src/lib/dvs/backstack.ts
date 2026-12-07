import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useDvs } from "./store";
import { tx } from "./tx";
import type { Screen } from "./types";

/**
 * The phone's Back button (and the iPhone edge swipe) as an app would handle it.
 *
 * The app never navigates for real, so without this Back leaves the site. We keep
 * exactly one spare "guard" entry on top of the browser history. Back pops it, and
 * we undo the last thing ourselves, in this order:
 *   confirm dialog → command palette → topmost sheet / full-screen layer →
 *   overlay (Setup, saved jobs, More) → previous screen → Today → "press again to exit".
 * Then the guard goes back on, as long as there's still something to go back to.
 */

type Layer = { id: number; close: () => void };

const layers: Layer[] = [];
const screens: Screen[] = [];
let nextId = 1;
let guarded = false;
let goingBack = false;
let started = false;
let exitArmedAt = 0;

/** Freeze the page behind any open sheet or overlay. */
function syncScrollLock() {
  const locked = layers.length > 0 || Boolean(useDvs.getState().overlay);
  document.documentElement.classList.toggle("scroll-locked", locked);
}

function canGoBack() {
  const s = useDvs.getState();
  return Boolean(s.confirm || s.overlay || layers.length || screens.length || s.screen !== "home");
}

function ensureGuard() {
  if (!started || guarded || !canGoBack()) return;
  history.pushState({ dvsGuard: true }, "");
  guarded = true;
}

function handleBack(): boolean {
  const s = useDvs.getState();
  if (s.confirm) {
    s.setConfirm(null);
    return true;
  }
  if (s.overlay === "palette") {
    s.setOverlay(null);
    return true;
  }
  const top = layers[layers.length - 1];
  if (top) {
    layers.pop();
    top.close();
    syncScrollLock();
    return true;
  }
  if (s.overlay) {
    s.setOverlay(null);
    return true;
  }
  let previous = screens.pop();
  while (previous && previous === s.screen) previous = screens.pop();
  const target = previous ?? (s.screen !== "home" ? "home" : null);
  if (target) {
    goingBack = true;
    s.setScreen(target);
    goingBack = false;
    window.scrollTo({ top: 0 });
    return true;
  }
  return false;
}

/** Wire Back into the app. Call once, after the store has hydrated. */
export function startBackStack() {
  if (started) return;
  started = true;
  // Opening straight onto an inner screen (deep link, shortcut, last session): Back goes to Today.
  useDvs.subscribe((state, prev) => {
    if (state.screen !== prev.screen && !goingBack) {
      if (screens[screens.length - 1] !== prev.screen) screens.push(prev.screen);
      if (screens.length > 40) screens.splice(0, screens.length - 40);
    }
    if (state.overlay !== prev.overlay) syncScrollLock();
    if (state.screen !== prev.screen || state.overlay !== prev.overlay || state.confirm !== prev.confirm) ensureGuard();
  });
  // Typing: lets CSS hide the bottom bar so it doesn't sit on top of the keyboard.
  const typing = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.matches("textarea, select, [contenteditable=true]") || (target instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit", "file", "color"].includes(target.type)));
  document.addEventListener("focusin", (event) => {
    if (typing(event.target)) document.documentElement.dataset.typing = "";
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      if (!typing(document.activeElement)) delete document.documentElement.dataset.typing;
    }, 50);
  });
  window.addEventListener("popstate", () => {
    guarded = false;
    if (handleBack()) {
      exitArmedAt = 0;
      // Always keep a guard after stepping back, so landing on Today still asks before leaving.
      history.pushState({ dvsGuard: true }, "");
      guarded = true;
      return;
    }
    // Nothing left to undo. One more Back really leaves; say so the first time.
    if (Date.now() - exitArmedAt > 2500) {
      exitArmedAt = Date.now();
      history.pushState({ dvsGuard: true }, "");
      guarded = true;
      const lang = useDvs.getState().settings.uiLang;
      toast(tx(lang, "Press back again to exit", "לחצו שוב על חזור כדי לצאת"), { duration: 2000 });
    } else {
      history.back();
    }
  });
  // Always arm on start so the first Back on Today asks before leaving.
  history.pushState({ dvsGuard: true }, "");
  guarded = true;
}

/**
 * Register something that should close on Back while `open` is true: sheets,
 * full-screen editors, the documents center. The newest open one closes first.
 */
export function useBackLayer(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { id: nextId++, close: () => close.current() };
    layers.push(layer);
    ensureGuard();
    syncScrollLock();
    return () => {
      const at = layers.findIndex((item) => item.id === layer.id);
      if (at >= 0) layers.splice(at, 1);
      syncScrollLock();
    };
  }, [open]);
}

/** True while any sheet or full-screen layer registered with useBackLayer is open. */
export function hasOpenLayers() {
  return layers.length > 0;
}

/**
 * Escape on a keyboard: close the single topmost thing, in the same order as
 * Back (confirm → palette → newest sheet → overlay), but never change screens.
 * Returns true when something closed.
 */
export function closeTopmost(): boolean {
  const s = useDvs.getState();
  if (s.confirm) {
    s.setConfirm(null);
    return true;
  }
  if (s.overlay === "palette") {
    s.setOverlay(null);
    return true;
  }
  const top = layers[layers.length - 1];
  if (top) {
    layers.pop();
    top.close();
    syncScrollLock();
    return true;
  }
  if (s.overlay) {
    s.setOverlay(null);
    return true;
  }
  return false;
}
