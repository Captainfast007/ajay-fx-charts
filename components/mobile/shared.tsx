import type { ReactNode } from "react";
import { getInstrument } from "@/lib/pairs";

const CURRENCY_NAMES: Record<string, string> = {
  EUR: "Euro",
  USD: "U.S. Dollar",
  GBP: "British Pound",
  JPY: "Japanese Yen",
  AUD: "Australian Dollar",
  NZD: "New Zealand Dollar",
  CHF: "Swiss Franc",
  CAD: "Canadian Dollar",
};

export function instrumentDescription(symbol: string): string {
  const inst = getInstrument(symbol);
  if (inst?.category === "forex" && symbol.length === 6) {
    const base = CURRENCY_NAMES[symbol.slice(0, 3)];
    const quote = CURRENCY_NAMES[symbol.slice(3, 6)];
    if (base && quote) return `${base} / ${quote}`;
  }
  return inst?.name ?? symbol;
}

const BADGE_TONES: Record<string, { bg: string; fg: string }> = {
  EU: { bg: "#1d4ed8", fg: "#eff6ff" },
  GB: { bg: "#7c3aed", fg: "#f5f3ff" },
  AU: { bg: "#0f766e", fg: "#f0fdfa" },
  NZ: { bg: "#0369a1", fg: "#f0f9ff" },
  US: { bg: "#2563eb", fg: "#eff6ff" },
  CH: { bg: "#b91c1c", fg: "#fef2f2" },
  X: { bg: "#b45309", fg: "#fffbeb" },
  B: { bg: "#d97706", fg: "#fffbeb" },
  E: { bg: "#4f46e5", fg: "#eef2ff" },
};

export function badgeStyle(symbol: string): { background: string; color: string } {
  const code = monogram(symbol);
  const tone = BADGE_TONES[code] ?? { bg: "#262626", fg: "#f2f2f2" };
  return { background: tone.bg, color: tone.fg };
}

export function monogram(symbol: string): string {
  return symbol.slice(0, getInstrument(symbol)?.category === "forex" ? 2 : 1);
}

function Svg({ size = 22, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function PencilIcon() {
  return (
    <Svg size={20}>
      <path d="M4.5 16.5 15.8 5.2a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8L7.5 19.5l-3.8.8z" />
      <path d="m13.8 7.2 3 3" />
    </Svg>
  );
}

export function IndicatorsIcon() {
  return (
    <Svg size={20}>
      <path d="M3 15.5 8 10.5l3.5 3.5L18.5 7" />
      <path d="M14.5 7h4v4" />
      <path d="M5 19v-2M9 19v-4M13 19v-2.5M17 19v-5.5" />
    </Svg>
  );
}

export function AlertBellIcon() {
  return (
    <Svg size={20}>
      <path d="M6.5 15.5h11l-1.3-2.2V10a4.2 4.2 0 0 0-8.4 0v3.3z" />
      <path d="M10.2 18a1.9 1.9 0 0 0 3.6 0" />
    </Svg>
  );
}

export function MoreIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

export function UndoIcon() {
  return (
    <Svg size={18}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Svg>
  );
}

export function ChevronUpIcon() {
  return (
    <Svg size={15}>
      <path d="m6 15 6-6 6 6" />
    </Svg>
  );
}

export function ChevronDownIcon() {
  return (
    <Svg size={15}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function LatestIcon() {
  return (
    <Svg size={16}>
      <path d="m6 6 6 6-6 6" />
      <path d="m13 6 6 6-6 6" />
    </Svg>
  );
}

export function SearchGlyph({ size = 17 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5" />
    </Svg>
  );
}

export function PlusGlyph({ size = 20 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}
