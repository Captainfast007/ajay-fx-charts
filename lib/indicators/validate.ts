// Shared validation for the custom indicator API routes (M3). Pure functions, no store or Next imports,
// so vitest can exercise them directly.
import { checkCustomCode, runCustomIndicator } from "@/lib/indicators/custom";
import { syntheticCandles } from "@/lib/indicators/synthetic";
import type {
  CustomIndicator,
  CustomIndicatorInput,
  CustomInputDef,
  CustomInputType,
  CustomInputValues,
} from "@/lib/indicators/types";

export const MAX_INDICATORS = 50;
export const MAX_NAME_LENGTH = 60;
export const MAX_INPUTS = 50;
export const MAX_VALUES = 100;
export const MAX_PINE_SOURCE = 40_000;
/** Postgres serial ids are int4; anything larger can never exist. */
const MAX_ID = 2_147_483_647;

export const MISSING_TABLE_WARNING =
  "The custom indicators table is not available yet; returning an empty list.";

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const INPUT_TYPES: readonly CustomInputType[] = ["int", "float", "bool", "string", "source", "color"];
const IDENTIFIER = /^[A-Za-z_$][\w$]{0,63}$/;
/** JS reserved words plus names the generated indicator function / compiled code already declares. */
const RESERVED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum",
  "export", "extends", "false", "finally", "for", "function", "if", "implements", "import", "in", "instanceof",
  "interface", "let", "new", "null", "package", "private", "protected", "public", "return", "static", "super",
  "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield", "await",
  "arguments", "eval", "undefined", "NaN", "Infinity",
  "candles", "inputs", "ta", "helpers", "n", "markers", "seriesOf", "__at", "__proto__",
]);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Positive integer id from a route param, or null. */
export function parseIndicatorId(raw: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= MAX_ID ? id : null;
}

function defaultMatchesType(type: CustomInputType, v: unknown): boolean {
  switch (type) {
    case "int":
      return typeof v === "number" && Number.isInteger(v);
    case "float":
      return isFiniteNumber(v);
    case "bool":
      return typeof v === "boolean";
    default:
      return typeof v === "string" && v.length <= 200;
  }
}

export function parseInputDefs(raw: unknown): Parsed<CustomInputDef[]> {
  if (!Array.isArray(raw)) return fail("inputs must be an array.");
  if (raw.length > MAX_INPUTS) return fail(`inputs can have at most ${MAX_INPUTS} entries.`);
  const seen = new Set<string>();
  const out: CustomInputDef[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const at = `inputs[${i}]`;
    if (!isRecord(item)) return fail(`${at} must be an object.`);
    const { key } = item;
    if (typeof key !== "string" || !IDENTIFIER.test(key)) return fail(`${at}.key must be a valid identifier.`);
    if (RESERVED.has(key)) return fail(`${at}.key "${key}" is a reserved name.`);
    if (seen.has(key)) return fail(`${at}.key "${key}" is duplicated.`);
    seen.add(key);
    if (typeof item.type !== "string" || !INPUT_TYPES.includes(item.type as CustomInputType)) {
      return fail(`${at}.type must be one of ${INPUT_TYPES.join(", ")}.`);
    }
    const type = item.type as CustomInputType;
    let label = key;
    if (item.label !== undefined) {
      if (typeof item.label !== "string") return fail(`${at}.label must be a string.`);
      label = item.label.trim();
      if (label.length < 1 || label.length > MAX_NAME_LENGTH) {
        return fail(`${at}.label must be 1 to ${MAX_NAME_LENGTH} characters.`);
      }
    }
    if (!defaultMatchesType(type, item.default)) return fail(`${at}.default does not match type "${type}".`);
    const def: CustomInputDef = { key, label, type, default: item.default as CustomInputDef["default"] };
    for (const field of ["min", "max", "step"] as const) {
      const v = item[field];
      if (v === undefined) continue;
      if (!isFiniteNumber(v)) return fail(`${at}.${field} must be a finite number.`);
      def[field] = v;
    }
    if (def.step !== undefined && def.step <= 0) return fail(`${at}.step must be greater than 0.`);
    if (def.min !== undefined && def.max !== undefined && def.min > def.max) {
      return fail(`${at}.min must not exceed max.`);
    }
    if (item.options !== undefined) {
      const o = item.options;
      if (!Array.isArray(o) || o.length > 50 || !o.every((x) => typeof x === "string" && x.length <= 100)) {
        return fail(`${at}.options must be an array of up to 50 short strings.`);
      }
      def.options = o as string[];
    }
    out.push(def);
  }
  return { ok: true, value: out };
}

export function parseValues(raw: unknown): Parsed<CustomInputValues> {
  if (!isRecord(raw)) return fail("values must be an object.");
  const entries = Object.entries(raw);
  if (entries.length > MAX_VALUES) return fail(`values can have at most ${MAX_VALUES} entries.`);
  const out: CustomInputValues = {};
  for (const [key, v] of entries) {
    if (key === "__proto__") return fail("values contains a reserved key.");
    const ok = isFiniteNumber(v) || typeof v === "boolean" || (typeof v === "string" && v.length <= 500);
    if (!ok) return fail(`values.${key} must be a finite number, boolean or string.`);
    out[key] = v as number | boolean | string;
  }
  return { ok: true, value: out };
}

/**
 * Values for exactly the declared inputs: the given value when it fits the input's type, otherwise the
 * default. Keys without a matching input are dropped.
 */
export function resolveValues(inputs: CustomInputDef[], values: CustomInputValues): CustomInputValues {
  const out: CustomInputValues = {};
  for (const def of inputs) {
    const v = values[def.key];
    out[def.key] = v !== undefined && defaultMatchesType(def.type, v) ? v : def.default;
  }
  return out;
}

/** Validates every recognised field that is present; unknown fields are ignored. */
function parseFields(body: Record<string, unknown>): Parsed<Partial<CustomIndicatorInput>> {
  const out: Partial<CustomIndicatorInput> = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string") return fail("name must be a string.");
    const name = body.name.trim();
    if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
      return fail(`name must be 1 to ${MAX_NAME_LENGTH} characters.`);
    }
    out.name = name;
  }
  if (body.overlay !== undefined) {
    if (typeof body.overlay !== "boolean") return fail("overlay must be a boolean.");
    out.overlay = body.overlay;
  }
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") return fail("enabled must be a boolean.");
    out.enabled = body.enabled;
  }
  if (body.pineSource !== undefined) {
    if (body.pineSource !== null && typeof body.pineSource !== "string") {
      return fail("pineSource must be a string or null.");
    }
    if (typeof body.pineSource === "string" && body.pineSource.length > MAX_PINE_SOURCE) {
      return fail(`pineSource exceeds the ${MAX_PINE_SOURCE.toLocaleString("en-US")} character limit.`);
    }
    out.pineSource = body.pineSource;
  }
  if (body.code !== undefined) {
    if (typeof body.code !== "string" || body.code.trim().length === 0) return fail("code must be a non-empty string.");
    const issue = checkCustomCode(body.code);
    if (issue) return fail(issue);
    out.code = body.code;
  }
  if (body.inputs !== undefined) {
    const inputs = parseInputDefs(body.inputs);
    if (!inputs.ok) return inputs;
    out.inputs = inputs.value;
  }
  if (body.values !== undefined) {
    const values = parseValues(body.values);
    if (!values.ok) return values;
    out.values = values.value;
  }
  return { ok: true, value: out };
}

const BODY_ERROR = "Expected a JSON body.";

/** POST body: name, overlay, code and inputs are required. */
export function parseCreateBody(body: unknown): Parsed<CustomIndicatorInput> {
  if (!isRecord(body)) return fail(BODY_ERROR);
  const fields = parseFields(body);
  if (!fields.ok) return fields;
  const v = fields.value;
  for (const key of ["name", "overlay", "code", "inputs"] as const) {
    if (v[key] === undefined) return fail(`${key} is required.`);
  }
  return { ok: true, value: v as CustomIndicatorInput };
}

/** PUT body: any non-empty subset of the fields. */
export function parseUpdateBody(body: unknown): Parsed<Partial<CustomIndicatorInput>> {
  if (!isRecord(body)) return fail(BODY_ERROR);
  const fields = parseFields(body);
  if (!fields.ok) return fields;
  if (Object.keys(fields.value).length === 0) return fail("Provide at least one field to update.");
  return fields;
}

/**
 * Static check plus a dry run on synthetic candles. Syntax errors block the save; runtime, timeout and
 * output errors on synthetic data are returned as warnings only.
 */
export function dryRun(code: string, values: CustomInputValues): { error: string } | { warnings: string[] } {
  const issue = checkCustomCode(code);
  if (issue) return { error: issue };
  const result = runCustomIndicator(code, syntheticCandles(), values);
  if (result.ok) return { warnings: result.warnings };
  if (result.error.kind === "syntax") return { error: `Code error: ${result.error.message}` };
  return { warnings: [`Dry run on sample data failed (${result.error.kind}): ${result.error.message}`] };
}

/** Resolves values against the inputs and dry-runs the code. */
export function prepareCreate(
  input: CustomIndicatorInput,
): Parsed<{ input: CustomIndicatorInput; warnings: string[] }> {
  const values = resolveValues(input.inputs, input.values ?? {});
  const run = dryRun(input.code, values);
  if ("error" in run) return fail(run.error);
  return { ok: true, value: { input: { ...input, values }, warnings: run.warnings } };
}

/**
 * Merges a PUT patch with the stored indicator. When code, inputs or values change, values are reconciled
 * with the inputs (patch.values overlays stored values) and the code is dry-run again.
 */
export function prepareUpdate(
  existing: CustomIndicator,
  patch: Partial<CustomIndicatorInput>,
): Parsed<{ patch: Partial<CustomIndicatorInput>; warnings: string[] }> {
  if (patch.code === undefined && patch.inputs === undefined && patch.values === undefined) {
    return { ok: true, value: { patch, warnings: [] } };
  }
  const inputs = patch.inputs ?? existing.inputs;
  const code = patch.code ?? existing.code;
  const values = resolveValues(inputs, { ...existing.values, ...(patch.values ?? {}) });
  const run = dryRun(code, values);
  if ("error" in run) return fail(run.error);
  return { ok: true, value: { patch: { ...patch, values }, warnings: run.warnings } };
}

/** True for Postgres "relation does not exist" / SQLite "no such table" errors about custom_indicators. */
export function isMissingTableError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth++) {
    const message = current instanceof Error ? current.message : typeof current === "string" ? current : "";
    if (/custom_indicators/.test(message) && /no such table|does not exist/i.test(message)) return true;
    current = typeof current === "object" ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}
