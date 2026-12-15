import type { ReactNode } from 'react';

interface BigActionTileProps {
  title: string;
  subtitle: string;
  shortcut?: string;
  icon: ReactNode;
  tone: 'teal' | 'indigo' | 'amber' | 'emerald';
  onClick: () => void;
}

const TONE_CLASSES: Record<BigActionTileProps['tone'], string> = {
  teal: 'bg-teal-700 text-white hover:bg-teal-800 focus-visible:ring-teal-500',
  indigo: 'bg-indigo-700 text-white hover:bg-indigo-800 focus-visible:ring-indigo-500',
  amber: 'bg-amber-600 text-white hover:bg-amber-700 focus-visible:ring-amber-500',
  emerald: 'bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-500',
};

export function BigActionTile({
  title,
  subtitle,
  shortcut,
  icon,
  tone,
  onClick,
}: BigActionTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex min-h-28 w-full flex-col justify-between rounded-2xl p-5 text-left shadow-sm transition active:scale-[0.98] focus-visible:ring-4 focus-visible:outline-none sm:min-h-32 ${TONE_CLASSES[tone]}`}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span className="rounded-xl bg-white/15 p-2.5">{icon}</span>
        {shortcut ? (
          <kbd className="hidden rounded-lg bg-black/20 px-2.5 py-1 text-xs font-bold tracking-wide text-white/95 lg:inline-block">
            {shortcut}
          </kbd>
        ) : null}
      </div>
      <div className="mt-3">
        <p className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {title}
        </p>
        <p className="mt-0.5 text-sm font-medium text-white/90">{subtitle}</p>
      </div>
    </button>
  );
}
