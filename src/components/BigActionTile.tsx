import type { ReactNode } from "react";

interface BigActionTileProps {
  title: string;
  subtitle: string;
  shortcut?: string;
  icon: ReactNode;
  tone: "teal" | "indigo" | "amber" | "emerald";
  onClick: () => void;
}

/**
 * One filled tile only: বিক্রি, the counter action done all day.
 * The rest are quiet paper cards so the eye lands on sale first.
 */
export function BigActionTile({
  title,
  subtitle,
  shortcut,
  icon,
  tone,
  onClick,
}: BigActionTileProps) {
  const primary = tone === "teal";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex min-h-28 w-full flex-col justify-between overflow-hidden rounded-2xl border-2 p-4 sm:p-5 text-left transition-colors active:scale-[0.99] focus-visible:outline-none sm:min-h-36 ${
        primary
          ? "border-accentdark bg-accent text-white hover:bg-accentdark"
          : "border-line bg-card text-ink hover:bg-raised"
      }`}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span
          className={`rounded-xl p-2.5 ${primary ? "bg-white/15 text-white" : "bg-accentsoft text-accentdark"}`}
        >
          {icon}
        </span>
        {shortcut ? (
          <kbd
            className={`hidden rounded-md px-2 py-1 text-base font-semibold lg:inline-block ${
              primary ? "bg-black/20 text-white" : "bg-raised text-ink2"
            }`}
          >
            {shortcut}
          </kbd>
        ) : null}
      </div>
      <div className="mt-2">
        <p className="text-2xl font-bold sm:text-4xl">{title}</p>
        <p
          className={`mt-1 text-base font-medium ${primary ? "text-white/90" : "text-ink2"}`}
        >
          {subtitle}
        </p>
      </div>
      {primary ? (
        <span
          aria-hidden="true"
          className="strip-edge absolute inset-x-0 bottom-0"
        />
      ) : null}
    </button>
  );
}
