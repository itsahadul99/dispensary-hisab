import { Check } from "lucide-react";
import {
  checklistProgress,
  type ChecklistItem,
  type ChecklistState,
} from "../sync/eventLedger";

/** Tickable Bangla checklist (first-run setup / 14-day pilot). */
export function ChecklistCard({
  title,
  subtitle,
  items,
  state,
  onToggle,
}: {
  title: string;
  subtitle: string;
  items: ChecklistItem[];
  state: ChecklistState;
  onToggle: (itemId: string) => void;
}) {
  const progress = checklistProgress(items, state);
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        <span className="font-bold text-accentdark tabular-nums">
          {progress.done}/{progress.total} হয়ে গেছে
        </span>
      </div>
      <p className="text-base text-ink2">{subtitle}</p>
      <ul className="space-y-2">
        {items.map((item) => {
          const done = Boolean(state[item.id]);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={done}
                onClick={() => onToggle(item.id)}
                className="flex min-h-14 w-full items-start gap-3 rounded-xl border border-line bg-raised p-3 text-left"
              >
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${
                    done
                      ? "border-accent bg-accent text-white"
                      : "border-line bg-card text-transparent"
                  }`}
                >
                  <Check className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span
                    className={`block text-lg font-bold ${done ? "text-ink3 line-through" : "text-ink"}`}
                  >
                    {item.label}
                  </span>
                  <span className="block text-base text-ink2">{item.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
