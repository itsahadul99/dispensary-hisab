import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * Progressive disclosure: the common part of a screen is always visible,
 * the rarely used part sits behind one clearly labelled tap.
 */
export function Collapsible({
  title,
  summary,
  icon,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
      >
        {icon ? <span className="text-accentdark">{icon}</span> : null}
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold text-ink">{title}</span>
          {summary ? (
            <span className="block truncate text-base text-ink2">{summary}</span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-6 w-6 shrink-0 text-ink2 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <div className="space-y-3 border-t border-line p-4">{children}</div> : null}
    </section>
  );
}
