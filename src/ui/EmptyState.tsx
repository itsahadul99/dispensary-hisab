import type { ReactNode } from "react";

/** An empty list always says what it means and what to do next. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line bg-card px-5 py-8 text-center">
      {icon ? <span className="text-ink3">{icon}</span> : null}
      <p className="text-xl font-bold text-ink">{title}</p>
      {hint ? <p className="max-w-sm text-base text-ink2">{hint}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
