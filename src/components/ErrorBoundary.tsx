import { Component, type ReactNode } from "react";
import { downloadTextFile, exportBackupJson } from "../db/backupService";

interface State {
  error: Error | null;
  exportMessage: string;
}

/**
 * Global recovery screen. A render crash must never look like data loss:
 * shop data lives in IndexedDB, separate from the screen that crashed.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  State
> {
  state: State = { error: null, exportMessage: "" };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  private exportBackup = async () => {
    try {
      const { filename, json } = await exportBackupJson();
      downloadTextFile(filename, json, "application/json");
      this.setState({
        exportMessage:
          "ব্যাকআপ ফাইল ডাউনলোড হয়েছে। সাবধান: যার কাছে ফাইল থাকবে সে হিসাব দেখতে পারবে।",
      });
    } catch {
      this.setState({
        exportMessage:
          "ব্যাকআপ তৈরি হয়নি। অ্যাপ আবার খুলে সেটিংস থেকে ব্যাকআপ নিন।",
      });
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 p-5">
        <section className="space-y-4 rounded-2xl border border-line bg-card p-5">
          <h1 className="text-2xl font-bold text-ink">
            কিছু একটা সমস্যা হয়েছে
          </h1>
          <p className="text-lg text-ink2">
            ভয় পাবেন না — দোকানের হিসাব এই ডিভাইসে সেভ আছে, স্ক্রিনের সমস্যায়
            ডাটা মুছে যায় না। অ্যাপ আবার খুললেই সাধারণত ঠিক হয়ে যায়।
          </p>
          {this.state.exportMessage ? (
            <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">
              {this.state.exportMessage}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                window.location.hash = "#/home";
                window.location.reload();
              }}
              className="min-h-14 rounded-xl bg-accent px-6 text-lg font-bold text-white"
            >
              হোমে যান
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-14 rounded-xl border-2 border-line bg-card px-6 text-lg font-bold text-ink"
            >
              অ্যাপ আবার খুলুন
            </button>
            <button
              type="button"
              onClick={() => void this.exportBackup()}
              className="min-h-14 rounded-xl border-2 border-line bg-card px-6 text-lg font-bold text-ink"
            >
              ব্যাকআপ ফাইল নিন
            </button>
          </div>
          <details className="text-base text-ink3">
            <summary className="cursor-pointer font-semibold">
              কারিগরি বিবরণ
            </summary>
            <p className="mt-2 break-words">{this.state.error.message}</p>
          </details>
        </section>
      </main>
    );
  }
}
