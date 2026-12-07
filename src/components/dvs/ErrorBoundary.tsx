import { AlertTriangle, Check, ChevronDown, Copy, Home, RefreshCw, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { flushStorage } from "@/lib/dvs/idb";

type Props = { children: ReactNode; resetKey: string; lang: "en" | "he"; onHome: () => void };
type State = { error: Error | null; componentStack: string; tries: number; copied: boolean };

/** A lazy-loaded screen whose file is gone after an update (old tab, new deploy). */
function isStaleBuild(error: Error) {
  return /dynamically imported module|Loading chunk|Importing a module script failed|error loading dynamically/i.test(`${error.name} ${error.message}`);
}

/**
 * If one screen throws, show a recoverable card instead of a white page.
 * The visit in progress is already persisted, so "Try again" and
 * "Go to Today" lose nothing. "Copy details" puts everything a developer
 * needs on the clipboard for a WhatsApp or email.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: "", tries: 0, copied: false };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void flushStorage();
    this.setState({ componentStack: info.componentStack ?? "" });
    console.error("[dvs] screen crashed:", error);
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null, tries: 0, copied: false });
  }

  details() {
    const error = this.state.error;
    return [
      `DVS Field Suite — screen: ${this.props.resetKey}`,
      `When: ${new Date().toISOString()}`,
      `Where: ${location.href.split("#")[0]}`,
      `Device: ${navigator.userAgent}`,
      `Online: ${navigator.onLine ? "yes" : "no"}`,
      "",
      `${error?.name ?? "Error"}: ${error?.message ?? ""}`,
      (error?.stack ?? "").split("\n").slice(0, 12).join("\n"),
      this.state.componentStack ? `\nComponents:${this.state.componentStack.split("\n").slice(0, 10).join("\n")}` : "",
    ].join("\n");
  }

  async copy() {
    const text = this.details();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } finally {
        area.remove();
      }
    }
    this.setState({ copied: true });
    setTimeout(() => this.setState({ copied: false }), 2000);
  }

  render() {
    const { error, tries, copied } = this.state;
    if (!error) return this.props.children;
    const he = this.props.lang === "he";
    const L = (en: string, h: string) => (he ? h : en);
    const stale = isStaleBuild(error);
    // After two failed retries, reloading the app is the better suggestion.
    const preferReload = stale || tries >= 2;
    const btn = "press inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold";
    return (
      <div role="alert" className="rounded-2xl border border-danger/40 bg-surface p-5 shadow-card">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-danger-soft text-danger">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-extrabold tracking-tight">
              {stale ? L("A newer version was installed", "הותקנה גרסה חדשה") : L("Something went wrong on this screen", "משהו השתבש במסך הזה")}
            </p>
            <p className="mt-1 text-sm text-muted">
              {stale
                ? L("Reload to finish updating. Your data is saved.", "טענו מחדש כדי לסיים את העדכון. הנתונים שלכם שמורים.")
                : L("Your data is saved. Try again, go back to Today, or reload the app.", "הנתונים שלך שמורים. אפשר לנסות שוב, לחזור למסך היום או לטעון מחדש.")}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {preferReload ? (
            <button type="button" className={`${btn} bg-accent text-ink`} onClick={() => location.reload()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              {L("Reload app", "טען מחדש")}
            </button>
          ) : (
            <button type="button" className={`${btn} bg-accent text-ink`} onClick={() => this.setState((state) => ({ error: null, tries: state.tries + 1 }))}>
              <RotateCcw className="size-4" aria-hidden="true" />
              {L("Try again", "נסה שוב")}
            </button>
          )}
          <button type="button" className={`${btn} border border-line bg-surface-2`} onClick={this.props.onHome}>
            <Home className="size-4" aria-hidden="true" />
            {L("Go to Today", "למסך היום")}
          </button>
          {!preferReload ? (
            <button type="button" className={`${btn} text-muted hover:bg-surface-2 hover:text-fg`} onClick={() => location.reload()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              {L("Reload", "טען מחדש")}
            </button>
          ) : null}
        </div>
        <details className="group mt-4 rounded-lg border border-line bg-surface-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-muted">
            {L("Details for support", "פרטים לתמיכה")}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="border-t border-line p-3">
            <pre className="max-h-40 overflow-auto rounded-md bg-surface p-2 font-mono text-xs whitespace-pre-wrap text-muted" dir="ltr">
              {error.name}: {error.message}
            </pre>
            <button type="button" className={`${btn} mt-2 h-9 border border-line bg-surface px-3 text-xs`} onClick={() => void this.copy()}>
              {copied ? <Check className="size-4 text-ok" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              <span aria-live="polite">{copied ? L("Copied", "הועתק") : L("Copy details", "העתק פרטים")}</span>
            </button>
          </div>
        </details>
      </div>
    );
  }
}
