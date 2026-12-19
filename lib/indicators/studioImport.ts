// Helpers for the Pine Indicator Studio (M4B). Pure functions, no DOM, so vitest can test them.

import type { CustomIndicator, CustomInputDef, CustomInputType, CustomInputValues } from "./types";

export const INPUT_TYPES: readonly CustomInputType[] = ["int", "float", "bool", "string", "source", "color"];
export const SOURCES = ["open", "high", "low", "close", "hl2", "hlc3", "ohlc4"] as const;

/** Removes surrounding ```json / ```js / ``` fences (and a leading language word). */
export function stripFences(text: string): string {
  let s = text.trim();
  const fenced = /^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/.exec(s);
  if (fenced) s = fenced[1].trim();
  return s;
}

export type ImportedStudio = {
  name?: string;
  overlay?: boolean;
  inputs?: CustomInputDef[];
  values?: CustomInputValues;
  code?: string;
  warnings: string[];
  /** "json" when the paste was the JSON object, "code" when it was plain JS. */
  kind: "json" | "code";
};

function cleanInputs(raw: unknown, warnings: string[]): CustomInputDef[] {
  if (!Array.isArray(raw)) {
    warnings.push("inputs was not an array and was ignored.");
    return [];
  }
  const out: CustomInputDef[] = [];
  const seen = new Set<string>();
  raw.forEach((item, i) => {
    if (!item || typeof item !== "object") {
      warnings.push(`Input ${i + 1} was ignored.`);
      return;
    }
    const o = item as Record<string, unknown>;
    const key = typeof o.key === "string" ? o.key.trim() : "";
    if (!/^[A-Za-z_$][\w$]*$/.test(key) || seen.has(key)) {
      warnings.push(`Input ${i + 1} was ignored (missing, invalid or duplicate key).`);
      return;
    }
    seen.add(key);
    let type = (typeof o.type === "string" ? o.type : "") as CustomInputType;
    if (!INPUT_TYPES.includes(type)) {
      type = typeof o.default === "boolean" ? "bool" : typeof o.default === "number" ? "float" : "string";
    }
    let def: number | boolean | string;
    if (type === "bool") def = typeof o.default === "boolean" ? o.default : false;
    else if (type === "int" || type === "float") def = typeof o.default === "number" && Number.isFinite(o.default) ? o.default : Number(o.default) || 0;
    else def = typeof o.default === "string" ? o.default : o.default == null ? "" : String(o.default);
    if (type === "int") def = Math.trunc(def as number);
    const input: CustomInputDef = { key, label: typeof o.label === "string" && o.label.trim() ? o.label.trim() : key, type, default: def };
    for (const field of ["min", "max", "step"] as const) {
      if (typeof o[field] === "number" && Number.isFinite(o[field])) input[field] = o[field] as number;
    }
    if (Array.isArray(o.options)) input.options = o.options.filter((x): x is string => typeof x === "string");
    out.push(input);
  });
  return out;
}

/**
 * Parses pasted text from Claude/ChatGPT. Accepts the JSON object
 * { name, overlay, inputs, code, warnings } (optionally fenced) or plain JS code (optionally fenced).
 */
export function parseStudioImport(text: string): ImportedStudio {
  const s = stripFences(text);
  const warnings: string[] = [];
  if (s.startsWith("{")) {
    try {
      const obj = JSON.parse(s) as unknown;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        const o = obj as Record<string, unknown>;
        const result: ImportedStudio = { warnings, kind: "json" };
        if (typeof o.name === "string") result.name = o.name.trim().slice(0, 60);
        if (typeof o.overlay === "boolean") result.overlay = o.overlay;
        if (o.inputs !== undefined) result.inputs = cleanInputs(o.inputs, warnings);
        if (typeof o.code === "string") result.code = o.code;
        else warnings.push("The JSON has no \"code\" string.");
        if (o.values && typeof o.values === "object" && !Array.isArray(o.values)) {
          const values: CustomInputValues = {};
          for (const [k, v] of Object.entries(o.values as Record<string, unknown>)) {
            if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") values[k] = v;
          }
          result.values = values;
        }
        if (Array.isArray(o.warnings)) for (const w of o.warnings) if (typeof w === "string") warnings.push(w);
        return result;
      }
    } catch {
      warnings.push("The text looks like JSON but could not be parsed; imported as plain code.");
    }
  }
  return { code: s, warnings, kind: "code" };
}

/** Values for the declared inputs: keep a matching current value, otherwise the default. */
export function defaultValues(inputs: CustomInputDef[], current: CustomInputValues = {}): CustomInputValues {
  const out: CustomInputValues = {};
  for (const def of inputs) {
    const v = current[def.key];
    const fits =
      v !== undefined &&
      (def.type === "int" ? typeof v === "number" && Number.isInteger(v)
        : def.type === "float" ? typeof v === "number" && Number.isFinite(v)
        : def.type === "bool" ? typeof v === "boolean"
        : typeof v === "string");
    out[def.key] = fits ? (v as number | boolean | string) : def.default;
  }
  return out;
}

/** Builds the unsaved indicator object PriceChart previews. id 0 = brand-new indicator. */
export function previewOf(
  draft: { name: string; overlay: boolean; code: string; inputs: CustomInputDef[]; values: CustomInputValues },
  id = 0,
): CustomIndicator {
  return {
    id,
    name: draft.name.trim() || "Preview",
    overlay: draft.overlay,
    pineSource: null,
    code: draft.code,
    inputs: draft.inputs,
    values: defaultValues(draft.inputs, draft.values),
    enabled: true,
    createdAt: "",
    updatedAt: "",
  };
}
