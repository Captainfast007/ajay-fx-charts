"use client";

// Saved custom indicators list (M4B), shared by the mobile Indicators sheet and the desktop panel.

import { useState } from "react";
import { SOURCES, defaultValues } from "@/lib/indicators/studioImport";
import type { CustomIndicator, CustomInputDef, CustomInputValues } from "@/lib/indicators/types";

export type CustomIndicatorListProps = {
  indicators: CustomIndicator[];
  errors: Record<string, string>;
  loading?: boolean;
  warning?: string;
  onNew: () => void;
  onToggle: (indicator: CustomIndicator, enabled: boolean) => void;
  onSaveValues: (indicator: CustomIndicator, values: CustomInputValues) => Promise<string | null>;
  onEdit: (indicator: CustomIndicator) => void;
  onDelete: (indicator: CustomIndicator) => Promise<void>;
};

function ValueField({ def, value, onChange }: { def: CustomInputDef; value: number | boolean | string; onChange: (v: number | boolean | string) => void }) {
  if (def.type === "bool") return <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
  if (def.type === "source" || (def.options && def.options.length)) {
    const options = def.options && def.options.length ? def.options : [...SOURCES];
    return (
      <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (def.type === "color") {
    const s = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#2962ff";
    return <input type="color" value={s} onChange={(e) => onChange(e.target.value)} />;
  }
  if (def.type === "int" || def.type === "float") {
    return (
      <input
        type="number"
        value={typeof value === "number" ? value : 0}
        min={def.min}
        max={def.max}
        step={def.step ?? (def.type === "int" ? 1 : "any")}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(def.type === "int" ? Math.trunc(n) : n);
        }}
      />
    );
  }
  return <input type="text" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
}

export function CustomIndicatorList(props: CustomIndicatorListProps) {
  const [settingsId, setSettingsId] = useState<number | null>(null);
  const [draftValues, setDraftValues] = useState<CustomInputValues>({});
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <section className="pine-list" aria-label="Custom indicators">
      <div className="pine-list-head">
        <b>Custom Indicators</b>
        <button type="button" className="ghost pine-list-new" onClick={props.onNew}>+ New / Paste Pine</button>
      </div>
      {props.warning ? <p className="pine-list-note">{props.warning}</p> : null}
      {props.loading ? <p className="pine-list-note">Loading…</p> : null}
      {!props.loading && props.indicators.length === 0 ? <p className="pine-list-note">No custom indicators yet.</p> : null}
      {props.indicators.map((indicator) => {
        const runError = props.errors[String(indicator.id)];
        const open = settingsId === indicator.id;
        return (
          <div key={indicator.id} className="pine-list-item">
            <div className="pine-list-row">
              <label className="pine-list-toggle">
                <input type="checkbox" checked={indicator.enabled} onChange={(e) => props.onToggle(indicator, e.target.checked)} aria-label={`Enable ${indicator.name}`} />
                <span className="pine-list-name" title={indicator.name}>{indicator.name}</span>
              </label>
              {!indicator.overlay ? <span className="pine-list-tag">pane</span> : null}
              {runError ? <span className="pine-list-badge" title={runError}>⚠ error</span> : null}
              <span className="pine-list-actions">
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Settings for ${indicator.name}`}
                  aria-expanded={open}
                  onClick={() => {
                    setError("");
                    if (open) setSettingsId(null);
                    else {
                      setSettingsId(indicator.id);
                      setDraftValues(defaultValues(indicator.inputs, indicator.values));
                    }
                  }}
                >
                  ⚙
                </button>
                <button type="button" className="ghost" onClick={() => props.onEdit(indicator)}>Edit</button>
                {confirmId === indicator.id ? (
                  <button
                    type="button"
                    className="ghost pine-list-danger"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void props.onDelete(indicator).finally(() => {
                        setBusy(false);
                        setConfirmId(null);
                      });
                    }}
                  >
                    Confirm
                  </button>
                ) : (
                  <button type="button" className="ghost" onClick={() => setConfirmId(indicator.id)} aria-label={`Delete ${indicator.name}`}>Delete</button>
                )}
              </span>
            </div>
            {runError ? <p className="pine-list-error">{runError}</p> : null}
            {open ? (
              <div className="pine-list-settings">
                {indicator.inputs.length === 0 ? <p className="pine-list-note">This indicator has no inputs.</p> : null}
                {indicator.inputs.map((def) => (
                  <label key={def.key} className="pine-list-setting">
                    <span>{def.label}</span>
                    <ValueField def={def} value={draftValues[def.key] ?? def.default} onChange={(v) => setDraftValues((prev) => ({ ...prev, [def.key]: v }))} />
                  </label>
                ))}
                {error ? <p className="pine-list-error">{error}</p> : null}
                <div className="pine-list-setting-actions">
                  <button type="button" className="ghost" onClick={() => setSettingsId(null)}>Cancel</button>
                  <button
                    type="button"
                    className="solid"
                    disabled={busy || indicator.inputs.length === 0}
                    onClick={() => {
                      setBusy(true);
                      setError("");
                      void props.onSaveValues(indicator, draftValues).then((message) => {
                        setBusy(false);
                        if (message) setError(message);
                        else setSettingsId(null);
                      });
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** Desktop panel that hosts the custom indicator list (mobile uses the Indicators sheet). */
export function CustomIndicatorsPanel(props: CustomIndicatorListProps & { onClose: () => void }) {
  const { onClose, ...list } = props;
  return (
    <div className="pine-panel-back" role="presentation" onClick={onClose}>
      <div className="pine-panel" role="dialog" aria-modal="true" aria-label="Custom indicators" onClick={(e) => e.stopPropagation()}>
        <header className="pine-panel-head">
          <h2>Indicators</h2>
          <button type="button" className="ghost" onClick={onClose}>Close</button>
        </header>
        <CustomIndicatorList {...list} />
      </div>
    </div>
  );
}
