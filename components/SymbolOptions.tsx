"use client";

import { CATEGORIES, INSTRUMENTS, symbolOptionLabel } from "@/lib/pairs";

/** Grouped options for a symbol `<select>`. */
export function SymbolOptions({ symbols }: { symbols: readonly string[] }) {
  const allowed = new Set(symbols);
  return (
    <>
      {CATEGORIES.map((category) => {
        const items = INSTRUMENTS.filter((instrument) => instrument.category === category.id && allowed.has(instrument.symbol));
        if (items.length === 0) return null;
        return (
          <optgroup key={category.id} label={category.label}>
            {items.map((instrument) => (
              <option key={instrument.symbol} value={instrument.symbol}>
                {symbolOptionLabel(instrument.symbol)}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}
