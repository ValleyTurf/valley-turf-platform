// Shared page building blocks (look-and-feel pass, 2026-12-21). New and
// redesigned pages use these so headers, cards, numbers, badges and
// buttons look the same everywhere. Server-safe: no hooks, no "use client".
import type { ReactNode } from "react";
import { ICONS, type IconName } from "@/app/components/icons";

export const BRAND = {
  green: "#174734",
  gold: "#d4af37",
  goldText: "#9c7a20",
  muted: "#6b705c",
  line: "#e7e2d5",
  page: "#f5f4ef",
} as const;

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

// For <Link>, <a> and <button>: className={buttonClass("primary")}.
export function buttonClass(variant: ButtonVariant = "primary", size: "sm" | "md" = "md"): string {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/50 disabled:cursor-not-allowed disabled:opacity-60";
  const pad = size === "sm" ? "px-3 py-1.5 text-sm" : "px-4 py-2.5 text-sm";
  const look: Record<ButtonVariant, string> = {
    primary: "bg-[#174734] text-white shadow-sm hover:bg-[#1f5a42]",
    secondary: "border border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]",
    ghost: "text-[#174734] hover:bg-[#174734]/5",
    danger: "bg-red-700 text-white hover:bg-red-800",
  };
  return `${base} ${pad} ${look[variant]}`;
}

export function PageShell({
  children,
  maxWidth = "max-w-[1800px]",
}: {
  children: ReactNode;
  maxWidth?: string;
}) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className={`mx-auto ${maxWidth} space-y-5`}>{children}</div>
    </main>
  );
}

export function PageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {kicker && (
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">{kicker}</p>
        )}
        <h1 className="mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[15px] text-[#6b705c]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 sm:justify-end">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  icon,
  actions,
  children,
  className = "",
  padded = true,
}: {
  title?: ReactNode;
  icon?: IconName;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  const Icon = icon ? ICONS[icon] : null;
  return (
    <section className={`rounded-2xl border border-[#ece8dc] bg-white shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-[#f0ece2] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-base font-bold">
            {Icon && <Icon size={18} strokeWidth={1.75} className="text-[#9c7a20]" />}
            {title}
          </h2>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

type Tone = "neutral" | "good" | "warn" | "bad" | "info";

const TONE: Record<Tone, { badge: string; value: string }> = {
  neutral: { badge: "bg-[#f0ece2] text-[#5b5f4f]", value: "text-[#174734]" },
  good: { badge: "bg-green-100 text-green-800", value: "text-green-700" },
  warn: { badge: "bg-amber-100 text-amber-800", value: "text-amber-700" },
  bad: { badge: "bg-red-100 text-red-800", value: "text-red-700" },
  info: { badge: "bg-[#e8f0ec] text-[#174734]", value: "text-[#174734]" },
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[tone].badge}`}>
      {children}
    </span>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone = "neutral",
  icon,
  center = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  icon?: IconName;
  center?: boolean;
}) {
  const Icon = icon ? ICONS[icon] : null;
  return (
    <div className={`rounded-2xl border border-[#ece8dc] bg-white p-4 shadow-sm ${center ? "text-center" : ""}`}>
      <p
        className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#6b705c] ${
          center ? "justify-center" : ""
        }`}
      >
        {Icon && <Icon size={14} strokeWidth={2} />}
        {label}
      </p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums ${TONE[tone].value}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-[#6b705c]">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon = "list-checks",
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = ICONS[icon];
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#d9d4c6] bg-white/60 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef4ee] text-[#174734]">
        <Icon size={24} strokeWidth={1.75} />
      </span>
      <p className="mt-3 font-bold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-[#6b705c]">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// Icon in a soft green square, for number tiles and cards.
export function TileIcon({ name, size = "md" }: { name: IconName; size?: "sm" | "md" }) {
  const Icon = ICONS[name];
  const box = size === "sm" ? "h-9 w-9 rounded-xl" : "h-11 w-11 rounded-2xl";
  return (
    <span className={`flex shrink-0 items-center justify-center bg-[#eef4ee] text-[#174734] ${box}`}>
      <Icon size={size === "sm" ? 18 : 22} strokeWidth={1.75} />
    </span>
  );
}
