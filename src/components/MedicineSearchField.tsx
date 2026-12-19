import type { RefObject } from "react";
import { Search } from "lucide-react";

/** Shared medicine search box (sale / stock / purchase). */
export function MedicineSearchField({
  value,
  onChange,
  placeholder = "ওষুধ খুঁজুন: napa, nepa, paracetamol, seclo…",
  autoFocus = false,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-ink3"
        aria-hidden="true"
      />
      <input
        data-search-input
        ref={inputRef}
        type="search"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-h-14 w-full rounded-2xl border-2 border-accent bg-card pr-4 pl-12 text-lg font-semibold focus:ring-4 focus:ring-accentsoft focus:ring-inset focus:outline-none"
      />
    </div>
  );
}
