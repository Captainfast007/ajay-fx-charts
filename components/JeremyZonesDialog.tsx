"use client";

import { DEFAULT_JEREMY_ZONES, type JeremyZonePrefs, type ProximalType } from "@/lib/types";

type Props = {
  prefs: JeremyZonePrefs;
  onChange: (prefs: JeremyZonePrefs) => void;
  onClose: () => void;
};

export function JeremyZonesDialog({ prefs, onChange, onClose }: Props) {
  function patch(next: Partial<JeremyZonePrefs>) {
    onChange({ ...prefs, ...next });
  }

  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <div className="modal zones-modal" role="dialog" aria-label="Jeremy Seydler Supply and Demand Zones" onClick={(event) => event.stopPropagation()}>
        <header>
          <h2>Jeremy S/D Zones</h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="tiny">
          V8 base detection with Jeremy Daily/4H rules. Preferred proximal is the base body (4H). Wider proximal is the base wick (Daily). Explosive
          leg-out uses body % and a multiple of the base range. No ATR.
        </p>

        <label className="zones-field">
          Proximal type
          <select
            aria-label="Proximal type"
            value={prefs.proximalType}
            onChange={(event) => patch({ proximalType: event.target.value as ProximalType })}
          >
            <option value="preferred">Preferred (base body)</option>
            <option value="wider">Wider (base wick)</option>
          </select>
        </label>

        <div className="zones-grid">
          <NumberField label="Base body max %" value={prefs.baseBodyMax} min={1} max={80} onChange={(baseBodyMax) => patch({ baseBodyMax })} />
          <NumberField label="Min base candles" value={prefs.minBase} min={1} max={8} onChange={(minBase) => patch({ minBase })} />
          <NumberField label="Max base candles" value={prefs.maxBase} min={1} max={8} onChange={(maxBase) => patch({ maxBase })} />
          <NumberField label="Leg-out body %" value={prefs.legBodyMin} min={50} max={95} onChange={(legBodyMin) => patch({ legBodyMin })} />
          <NumberField label="Base range multiple" value={prefs.baseMult} min={0.5} max={10} step={0.1} onChange={(baseMult) => patch({ baseMult })} />
          <NumberField
            label="Max base candles in leg-out avg"
            value={prefs.maxAvgBaseBars}
            min={1}
            max={12}
            onChange={(maxAvgBaseBars) => patch({ maxAvgBaseBars })}
          />
          <NumberField label="Departure R" value={prefs.departureR} min={0.5} max={10} step={0.1} onChange={(departureR) => patch({ departureR })} />
          <NumberField label="Demand zones" value={prefs.nDemand} min={0} max={50} onChange={(nDemand) => patch({ nDemand })} />
          <NumberField label="Supply zones" value={prefs.nSupply} min={0} max={50} onChange={(nSupply) => patch({ nSupply })} />
        </div>

        <Toggle label="Compare leg-out range to base" checked={prefs.compareBase} onChange={(compareBase) => patch({ compareBase })} />
        <Toggle label="Allow 2-candle decisive leg-out" checked={prefs.allowTwoCandle} onChange={(allowTwoCandle) => patch({ allowTwoCandle })} />
        <Toggle label="Highlight explosive leg-out in white" checked={prefs.highlightExplosive} onChange={(highlightExplosive) => patch({ highlightExplosive })} />
        <Toggle label="Require 3R departure" checked={prefs.require3R} onChange={(require3R) => patch({ require3R })} />
        <Toggle label="Show fresh only" checked={prefs.showFreshOnly} onChange={(showFreshOnly) => patch({ showFreshOnly })} />

        <button type="button" className="ghost" onClick={() => onChange({ ...DEFAULT_JEREMY_ZONES, enabled: prefs.enabled })}>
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

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="zones-toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}
