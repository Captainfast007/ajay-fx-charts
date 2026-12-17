"use client";

import type { BodyRange } from "@/lib/types";

type Props = {
  ranges: [BodyRange, BodyRange, BodyRange];
  onChange: (ranges: [BodyRange, BodyRange, BodyRange]) => void;
  onClose: () => void;
};

export function BodyHighlighterDialog({ ranges, onChange, onClose }: Props) {
  function patch(index: number, next: Partial<BodyRange>) {
    const copy = ranges.map((range, i) => (i === index ? { ...range, ...next } : range)) as [BodyRange, BodyRange, BodyRange];
    onChange(copy);
  }

  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Candle Body % Highlighter" onClick={(event) => event.stopPropagation()}>
        <header>
          <h2>Candle Body %</h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="tiny">Body size as a percent of the high–low range. If a candle sits in more than one range, the later range wins.</p>
        {ranges.map((range, index) => (
          <fieldset key={index} className="body-range">
            <legend>Range {index + 1}</legend>
            <label>
              Min
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label={`Range ${index + 1} minimum`}
                value={range.min}
                onChange={(event) => patch(index, { min: clampPct(event.target.value, range.min) })}
              />
            </label>
            <label>
              Max
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label={`Range ${index + 1} maximum`}
                value={range.max}
                onChange={(event) => patch(index, { max: clampPct(event.target.value, range.max) })}
              />
            </label>
            <label>
              Up
              <input
                type="color"
                aria-label={`Range ${index + 1} up color`}
                value={range.up}
                onChange={(event) => patch(index, { up: event.target.value })}
              />
            </label>
            <label>
              Down
              <input
                type="color"
                aria-label={`Range ${index + 1} down color`}
                value={range.down}
                onChange={(event) => patch(index, { down: event.target.value })}
              />
            </label>
          </fieldset>
        ))}
      </div>
    </div>
  );
}

function clampPct(value: string, fallback: number): number {
  if (value.trim() === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 100) return fallback;
  return n;
}
