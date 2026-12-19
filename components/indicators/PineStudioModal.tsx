"use client";

// Pine Indicator Studio (M4B): offline Pine compiler, JS editor, inputs, preview and save.
// Uses dedicated .pine-studio-* classes so it works on phones (<768px) and desktop (>=768px).

import { useEffect, useMemo, useState } from "react";
import { makeClaudePrompt } from "@/lib/indicators/claudePrompt";
import { PINE_TEMPLATES, compilePine, type PineCompileResult } from "@/lib/indicators/pineCompiler";
import { INPUT_TYPES, SOURCES, defaultValues, parseStudioImport, previewOf } from "@/lib/indicators/studioImport";
import type { CustomIndicator, CustomInputDef, CustomInputType, CustomInputValues } from "@/lib/indicators/types";

export type StudioDraft = {
  name: string;
  overlay: boolean;
  pineSource: string | null;
  code: string;
  inputs: CustomInputDef[];
  values: CustomInputValues;
};

type Props = {
  /** Existing indicator when editing, null for a new one. */
  editing: CustomIndicator | null;
  previewActive: boolean;
  previewError?: string;
  onPreview: (indicator: CustomIndicator | null) => void;
  /** Saves and resolves to an error message, or null on success. */
  onSave: (draft: StudioDraft, id: number | null) => Promise<string | null>;
  onClose: () => void;
  /** Hidden (kept mounted) while a preview is shown on the chart. */
  hidden?: boolean;
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function newKey(inputs: CustomInputDef[]): string {
  let n = inputs.length + 1;
  while (inputs.some((i) => i.key === `input${n}`)) n++;
  return `input${n}`;
}

export function PineStudioModal({ editing, previewActive, previewError, onPreview, onSave, onClose, hidden }: Props) {
  const [tab, setTab] = useState<"pine" | "js">(editing && !editing.pineSource ? "js" : "pine");
  const [pine, setPine] = useState(editing?.pineSource ?? "");
  const [compiled, setCompiled] = useState<PineCompileResult | null>(null);
  const [name, setName] = useState(editing?.name ?? "");
  const [overlay, setOverlay] = useState(editing?.overlay ?? true);
  const [code, setCode] = useState(editing?.code ?? "");
  const [inputs, setInputs] = useState<CustomInputDef[]>(editing?.inputs ?? []);
  const [values, setValues] = useState<CustomInputValues>(editing?.values ?? {});
  const [importText, setImportText] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [copyState, setCopyState] = useState<"" | "copied" | "manual">("");
  const [fallbackPrompt, setFallbackPrompt] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const draft: StudioDraft = useMemo(
    () => ({ name, overlay, pineSource: pine.trim() ? pine : null, code, inputs, values: defaultValues(inputs, values) }),
    [name, overlay, pine, code, inputs, values],
  );

  function compile() {
    const result = compilePine(pine);
    setCompiled(result);
    if (result.ok) {
      setName((prev) => prev || result.name);
      setOverlay(result.overlay);
      setCode(result.code);
      setInputs(result.inputs);
      setValues((prev) => defaultValues(result.inputs, prev));
    }
  }

  async function copyPrompt() {
    const prompt = makeClaudePrompt(pine);
    if (await copyText(prompt)) {
      setCopyState("copied");
      setFallbackPrompt("");
    } else {
      setCopyState("manual");
      setFallbackPrompt(prompt);
    }
  }

  function applyImport() {
    const parsed = parseStudioImport(importText);
    if (parsed.name !== undefined) setName(parsed.name);
    if (parsed.overlay !== undefined) setOverlay(parsed.overlay);
    if (parsed.inputs !== undefined) {
      setInputs(parsed.inputs);
      setValues(defaultValues(parsed.inputs, parsed.values ?? values));
    } else if (parsed.values) {
      setValues((prev) => ({ ...prev, ...parsed.values }));
    }
    if (parsed.code !== undefined) setCode(parsed.code);
    setNotes([
      parsed.kind === "json" ? "Imported JSON from Claude/ChatGPT." : "Imported code.",
      ...parsed.warnings,
    ]);
    setImportOpen(false);
    setImportText("");
  }

  function localProblem(): string | null {
    const n = name.trim();
    if (n.length < 1 || n.length > 60) return "Name must be 1 to 60 characters.";
    if (!code.trim()) return "Code is empty. Compile Pine on Tab 1 or paste JS on Tab 2.";
    const keys = new Set<string>();
    for (const input of inputs) {
      if (!/^[A-Za-z_$][\w$]*$/.test(input.key)) return `Input key "${input.key}" is not a valid identifier.`;
      if (keys.has(input.key)) return `Input key "${input.key}" is duplicated.`;
      keys.add(input.key);
    }
    return null;
  }

  function testOnChart() {
    const problem = localProblem();
    if (problem && !code.trim()) {
      setError(problem);
      return;
    }
    setError("");
    onPreview(previewOf(draft, editing?.id ?? 0));
  }

  async function save() {
    const problem = localProblem();
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError("");
    const message = await onSave({ ...draft, name: name.trim() }, editing?.id ?? null);
    setSaving(false);
    if (message) setError(message);
  }

  function patchInput(index: number, patch: Partial<CustomInputDef>) {
    setInputs((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function changeType(index: number, type: CustomInputType) {
    const def: number | boolean | string = type === "bool" ? false : type === "int" || type === "float" ? 0 : type === "source" ? "close" : type === "color" ? "#2962ff" : "";
    setInputs((prev) => prev.map((item, i) => (i === index ? { ...item, type, default: def } : item)));
  }

  const needsClaude = compiled != null && (!compiled.ok || compiled.unsupportedFeatures.length > 0);
  const resolved = defaultValues(inputs, values);

  function valueEditor(def: CustomInputDef) {
    const v = resolved[def.key];
    const set = (next: number | boolean | string) => setValues((prev) => ({ ...prev, [def.key]: next }));
    if (def.type === "bool") {
      return <input type="checkbox" checked={v === true} onChange={(e) => set(e.target.checked)} aria-label={def.label} />;
    }
    if (def.type === "source" || (def.options && def.options.length)) {
      const options = def.options && def.options.length ? def.options : [...SOURCES];
      return (
        <select value={String(v)} onChange={(e) => set(e.target.value)} aria-label={def.label}>
          {options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      );
    }
    if (def.type === "color") {
      const s = typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#2962ff";
      return <input type="color" value={s} onChange={(e) => set(e.target.value)} aria-label={def.label} />;
    }
    if (def.type === "int" || def.type === "float") {
      return (
        <input
          type="number"
          value={typeof v === "number" ? v : 0}
          min={def.min}
          max={def.max}
          step={def.step ?? (def.type === "int" ? 1 : "any")}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) set(def.type === "int" ? Math.trunc(n) : n);
          }}
          aria-label={def.label}
        />
      );
    }
    return <input type="text" value={String(v ?? "")} onChange={(e) => set(e.target.value)} aria-label={def.label} />;
  }

  return (
    <div className="pine-studio-back" role="presentation" onClick={onClose} hidden={hidden}>
      <div className="pine-studio" role="dialog" aria-modal="true" aria-label="Pine Indicator Studio" onClick={(e) => e.stopPropagation()}>
        <header className="pine-studio-head">
          <h2>{editing ? "Edit indicator" : "Pine Indicator Studio"}</h2>
          <div className="pine-studio-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "pine"} className={tab === "pine" ? "on" : ""} onClick={() => setTab("pine")}>
              Pine Script
            </button>
            <button type="button" role="tab" aria-selected={tab === "js"} className={tab === "js" ? "on" : ""} onClick={() => setTab("js")}>
              JS Code &amp; Inputs
            </button>
          </div>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close studio">Close</button>
        </header>

        <div className="pine-studio-body">
          {tab === "pine" ? (
            <>
              <div className="pine-studio-pills" aria-label="Starter templates">
                {PINE_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" className="pine-studio-pill" onClick={() => { setPine(t.source); setCompiled(null); }}>
                    {t.title}
                  </button>
                ))}
              </div>
              <textarea
                className="pine-studio-code"
                spellCheck={false}
                value={pine}
                onChange={(e) => setPine(e.target.value)}
                placeholder={"//@version=5\nindicator(\"My indicator\", overlay=true)\nplot(ta.ema(close, 20))"}
                aria-label="Pine Script source"
              />
              <div className="pine-studio-row">
                <button type="button" className="solid pine-studio-primary" onClick={compile} disabled={!pine.trim()}>Compile Pine</button>
                <button type="button" className={needsClaude ? "solid pine-studio-claude hot" : "ghost pine-studio-claude"} onClick={() => void copyPrompt()} disabled={!pine.trim()}>
                  {copyState === "copied" ? "Copied" : "Copy Prompt for Claude"}
                </button>
                {compiled?.ok ? (
                  <button type="button" className="ghost" onClick={() => setTab("js")}>View JS</button>
                ) : null}
              </div>
              {copyState === "manual" ? (
                <label className="pine-studio-field">
                  Copying failed. Select and copy this prompt:
                  <textarea className="pine-studio-code small" readOnly value={fallbackPrompt} onFocus={(e) => e.target.select()} />
                </label>
              ) : null}
              {compiled ? (
                <div className="pine-studio-report">
                  {compiled.ok ? (
                    <p className="pine-studio-ok">
                      Compiled: <b>{compiled.name}</b> · {compiled.overlay ? "overlay on main chart" : "separate pane"} · {compiled.inputs.length} input{compiled.inputs.length === 1 ? "" : "s"}
                    </p>
                  ) : (
                    <ul className="pine-studio-errors">
                      {compiled.errors.map((d, i) => (
                        <li key={i}>Line {d.line}{d.column ? `:${d.column}` : ""}: {d.message}</li>
                      ))}
                    </ul>
                  )}
                  {compiled.ok && compiled.inputs.length ? (
                    <ul className="pine-studio-list">
                      {compiled.inputs.map((input) => (
                        <li key={input.key}>{input.label} <span className="muted">({input.type}, default {String(input.default)})</span></li>
                      ))}
                    </ul>
                  ) : null}
                  {compiled.warnings.length ? (
                    <ul className="pine-studio-warn">
                      {compiled.warnings.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  ) : null}
                  {compiled.unsupportedFeatures.length ? (
                    <ul className="pine-studio-warn">
                      {compiled.unsupportedFeatures.map((d, i) => (
                        <li key={i}>Line {d.line}: unsupported{d.feature ? ` ${d.feature}` : ""}: {d.message}</li>
                      ))}
                    </ul>
                  ) : null}
                  {needsClaude ? <p className="muted tiny">Some parts could not be compiled offline. Use "Copy Prompt for Claude", then paste the answer on Tab 2.</p> : null}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="pine-studio-grid">
                <label className="pine-studio-field">
                  Name
                  <input type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Indicator name" />
                </label>
                <label className="pine-studio-check">
                  <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
                  Overlay on main chart (off = separate pane)
                </label>
              </div>
              <div className="pine-studio-row">
                <button type="button" className="ghost" onClick={() => setImportOpen((o) => !o)}>Import JSON / Code</button>
              </div>
              {importOpen ? (
                <div className="pine-studio-import">
                  <textarea
                    className="pine-studio-code small"
                    spellCheck={false}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      if (text) {
                        e.preventDefault();
                        setImportText(text);
                      }
                    }}
                    placeholder='Paste {"name","overlay","inputs","code"} JSON or JS code from Claude/ChatGPT'
                    aria-label="Import JSON or code"
                  />
                  <button type="button" className="solid pine-studio-primary" onClick={applyImport} disabled={!importText.trim()}>Import</button>
                </div>
              ) : null}
              {notes.length ? (
                <ul className="pine-studio-list">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              ) : null}
              <textarea
                className="pine-studio-code"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  const t = text.trim();
                  if (/^```/.test(t) || (t.startsWith("{") && /"code"\s*:/.test(t))) {
                    e.preventDefault();
                    setImportText(text);
                    const parsed = parseStudioImport(text);
                    if (parsed.name !== undefined) setName(parsed.name);
                    if (parsed.overlay !== undefined) setOverlay(parsed.overlay);
                    if (parsed.inputs !== undefined) {
                      setInputs(parsed.inputs);
                      setValues(defaultValues(parsed.inputs, parsed.values ?? {}));
                    }
                    if (parsed.code !== undefined) setCode(parsed.code);
                    setNotes([parsed.kind === "json" ? "Imported JSON from Claude/ChatGPT." : "Imported code.", ...parsed.warnings]);
                  }
                }}
                placeholder="return { lines: [{ name: 'Close', color: '#2962ff', values: candles.map(c => c.close) }] };"
                aria-label="JavaScript indicator code"
              />
              <section className="pine-studio-inputs">
                <div className="pine-studio-row">
                  <b>Inputs</b>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setInputs((prev) => [...prev, { key: newKey(prev), label: "Input", type: "int", default: 14 }])}
                  >
                    + Add input
                  </button>
                </div>
                {inputs.length === 0 ? <p className="muted tiny">No inputs.</p> : null}
                {inputs.map((def, index) => (
                  <div key={index} className="pine-studio-input">
                    <input type="text" value={def.key} onChange={(e) => patchInput(index, { key: e.target.value })} aria-label="Input key" title="Key used as inputs.<key>" />
                    <input type="text" value={def.label} onChange={(e) => patchInput(index, { label: e.target.value })} aria-label="Input label" />
                    <select value={def.type} onChange={(e) => changeType(index, e.target.value as CustomInputType)} aria-label="Input type">
                      {INPUT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <span className="pine-studio-value">{valueEditor(def)}</span>
                    <button type="button" className="ghost" onClick={() => setInputs((prev) => prev.filter((_, i) => i !== index))} aria-label={`Remove ${def.label}`}>×</button>
                  </div>
                ))}
              </section>
            </>
          )}
        </div>

        <footer className="pine-studio-foot">
          <div className="pine-studio-status">
            {error ? <span className="pine-studio-error" role="alert">{error}</span> : null}
            {previewActive ? (
              <span className={previewError ? "pine-studio-error" : "pine-studio-ok"}>
                {previewError ? `Preview error: ${previewError}` : "Previewing on chart"}
              </span>
            ) : null}
          </div>
          {previewActive ? (
            <button type="button" className="ghost" onClick={() => onPreview(null)}>Stop Preview</button>
          ) : (
            <button type="button" className="ghost" onClick={testOnChart}>Test on Chart</button>
          )}
          <button type="button" className="solid pine-studio-primary" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </footer>
      </div>
    </div>
  );
}
