import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger" | "warn" | "ghost";
type Size = "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "border-accentdark bg-accent text-white hover:bg-accentdark",
  secondary: "border-line bg-card text-ink hover:bg-raised",
  danger: "border-dangerink bg-card text-dangerink hover:bg-dangerbg",
  warn: "border-warnink bg-card text-warnink hover:bg-warnbg",
  ghost: "border-transparent bg-transparent text-accentdark hover:bg-accentsoft",
};

const SIZE: Record<Size, string> = {
  md: "min-h-12 px-4 text-base",
  lg: "min-h-16 px-6 text-xl",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  icon?: ReactNode;
}

/** One button for the whole app: big, clear, disabled state always visible. */
export function Button({
  variant = "secondary",
  size = "md",
  full,
  icon,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border-2 font-bold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${full ? "w-full" : ""} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}
