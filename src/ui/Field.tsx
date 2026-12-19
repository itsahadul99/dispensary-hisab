import type { ReactNode } from "react";

/** Label above, hint under the label, error under the input. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-lg font-bold text-ink">{label}</span>
      {hint ? <span className="mb-1.5 block text-base text-ink2">{hint}</span> : null}
      {children}
      {error ? (
        <span role="alert" className="mt-1 block text-base font-semibold text-dangerink">
          {error}
        </span>
      ) : null}
    </label>
  );
}
