import type { ReactNode } from "react";
import { getInstrument } from "@/lib/pairs";

export function monogram(symbol: string): string {
  return symbol.slice(0, getInstrument(symbol)?.category === "forex" ? 2 : 1);
}

function Svg({ size = 24, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function PencilIcon() {
  return (
    <Svg size={26}>
      <path d="M4.5 16.5 15.8 5.2a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8L7.5 19.5l-3.8.8z" />
      <path d="m13.8 7.2 3 3" />
    </Svg>
  );
}

export function IndicatorsIcon() {
  return (
    <Svg size={26}>
      <path d="M3 16.5 8.5 11l3.5 3.5L19 7.5" />
      <path d="M14.5 7.5H19V12" />
    </Svg>
  );
}

export function MoreIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="19" cy="12" r="1.9" />
    </svg>
  );
}

export function UndoIcon() {
  return (
    <Svg size={24}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Svg>
  );
}

export function ChevronUpIcon() {
  return (
    <Svg size={18}>
      <path d="m6 15 6-6 6 6" />
    </Svg>
  );
}

export function ChevronDownIcon() {
  return (
    <Svg size={18}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function LatestIcon() {
  return (
    <Svg size={18}>
      <path d="m6 6 6 6-6 6" />
      <path d="m13 6 6 6-6 6" />
    </Svg>
  );
}
