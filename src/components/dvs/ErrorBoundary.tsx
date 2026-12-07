import { Component, type ReactNode } from "react";
import { flushStorage } from "@/lib/dvs/idb";

/**
 * If one screen throws, show a recoverable card instead of a white page.
 * The visit in progress is already persisted, so "Try again" and
 * "Go to Today" lose nothing.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string; lang: "en" | "he"; onHome: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    void flushStorage();
    console.error("[dvs] screen crashed:", error);
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const he = this.props.lang === "he";
    return (
      <div className="rounded-xl border border-danger bg-danger-soft p-5">
        <p className="text-base font-bold">{he ? "משהו השתבש במסך הזה" : "Something went wrong on this screen"}</p>
        <p className="mt-1 text-sm text-muted">
          {he ? "הנתונים שלך שמורים. אפשר לנסות שוב או לחזור למסך היום." : "Your data is saved. Try again, or go back to Today."}
        </p>
        <pre className="mt-3 max-h-32 overflow-auto rounded-lg bg-surface p-2 font-mono text-xs text-muted" dir="ltr">
          {this.state.error.message}
        </pre>
        <div className="mt-4 flex gap-2">
          <button type="button" className="h-11 rounded-lg bg-accent px-4 text-sm font-bold text-ink" onClick={() => this.setState({ error: null })}>
            {he ? "נסה שוב" : "Try again"}
          </button>
          <button type="button" className="h-11 rounded-lg border border-line bg-surface px-4 text-sm font-bold" onClick={this.props.onHome}>
            {he ? "למסך היום" : "Go to Today"}
          </button>
        </div>
      </div>
    );
  }
}
