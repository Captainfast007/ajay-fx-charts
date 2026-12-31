"use client";

import { DEFAULT_HURST, type HurstPrefs } from "@/lib/types";

type Props = {
  prefs: HurstPrefs;
  onChange: (prefs: HurstPrefs) => void;
  onClose: () => void;
};

export function HurstDialog({ prefs, onChange, onClose }: Props) {
  function patch(next: Partial<HurstPrefs>) {
    onChange({ ...prefs, ...next });
  }

  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <div className="modal zones-modal" role="dialog" aria-label="Hurst Trend Filter" onClick={(event) => event.stopPropagation()}>
        <header>
          <h2>Hurst Trend Filter</h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="tiny">
          H near 0.5 is a random walk. Above the upper threshold the series is trending. Below the lower threshold it is mean-reverting.
          TREND OK also needs EMA 9/20/50 alignment unless that check is off.
        </p>
        <div className="zones-grid">
          <NumberField label="Lookback L" value={prefs.lookback} min={50} max={1000} onChange={(lookback) => patch({ lookback })} />
          <NumberField label="Smoothing" value={prefs.smoothing} min={1} max={50} onChange={(smoothing) => patch({ smoothing })} />
          <NumberField label="Trending at or above" value={prefs.upper} min={0.51} max={0.9} step={0.01} onChange={(upper) => patch({ upper })} />
          <NumberField label="Mean-reverting at or below" value={prefs.lower} min={0.1} max={0.49} step={0.01} onChange={(lower) => patch({ lower })} />
        </div>
        <label className="zones-toggle">
          <input type="checkbox" checked={prefs.emaCheck} onChange={(event) => patch({ emaCheck: event.target.checked })} />
          Require EMA 9/20/50 alignment for TREND OK
        </label>
        <button type="button" className="ghost" onClick={() => onChange({ ...DEFAULT_HURST, enabled: prefs.enabled })}>
          Reset defaults
        </button>
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="zones-field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        aria-label={label}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (!Number.isFinite(next)) return;
          onChange(Math.min(max, Math.max(min, next)));
        }}
      />
    </label>
  );
}
