import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomIndicator, CustomIndicatorUpsert } from "@/lib/indicators/types";
import {
  MAX_INDICATORS,
  dryRun,
  isMissingTableError,
  parseCreateBody,
  parseIndicatorId,
  parseInputDefs,
  parseUpdateBody,
  parseValues,
  resolveValues,
} from "@/lib/indicators/validate";

// In-memory stand-in for the Store's custom indicator methods.
const fake = vi.hoisted(() => {
  const state = { rows: new Map<number, unknown>(), nextId: 1, failList: null as Error | null };
  return state;
});
vi.mock("@/lib/db", () => ({
  getStore: () => ({
    async listCustomIndicators() {
      if (fake.failList) throw fake.failList;
      return [...fake.rows.values()] as CustomIndicator[];
    },
    async getCustomIndicator(id: number) {
      return (fake.rows.get(id) as CustomIndicator | undefined) ?? null;
    },
    async upsertCustomIndicator(input: CustomIndicatorUpsert) {
      const now = new Date().toISOString();
      if (input.id === undefined) {
        const row = {
          pineSource: null,
          values: {},
          enabled: true,
          ...input,
          id: fake.nextId++,
          createdAt: now,
          updatedAt: now,
        } as CustomIndicator;
        fake.rows.set(row.id, row);
        return row;
      }
      const current = fake.rows.get(input.id) as CustomIndicator | undefined;
      if (!current) return null;
      const row = { ...current, ...input, updatedAt: now } as CustomIndicator;
      fake.rows.set(row.id, row);
      return row;
    },
    async deleteCustomIndicator(id: number) {
      return fake.rows.delete(id);
    },
  }),
}));

import * as listRoute from "@/app/api/indicators/route";
import * as itemRoute from "@/app/api/indicators/[id]/route";

const GOOD_CODE =
  'return { lines: [{ name: "Close", color: "#2962ff", values: candles.map(c => c.close) }] };';
const lengthInput = { key: "length", label: "Length", type: "int", default: 14, min: 1 };
const validBody = (extra: Record<string, unknown> = {}) => ({
  name: "  My indicator ",
  overlay: true,
  code: GOOD_CODE,
  inputs: [lengthInput],
  ...extra,
});
const json = (body: unknown, method = "POST") =>
  new Request("http://test/api/indicators", {
    method,
    ...(method === "GET" || method === "DELETE" ? {} : { body: JSON.stringify(body) }),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("validate.ts", () => {
  it("parses ids strictly", () => {
    expect(parseIndicatorId("7")).toBe(7);
    for (const bad of ["0", "-1", "1.5", "abc", "", "01", "1e3", "99999999999"]) expect(parseIndicatorId(bad)).toBeNull();
  });

  it("validates names, required fields and types", () => {
    const ok = parseCreateBody(validBody());
    expect(ok.ok && ok.value.name).toBe("My indicator");
    expect(parseCreateBody(validBody({ name: "   " }))).toMatchObject({ ok: false });
    expect(parseCreateBody(validBody({ name: "x".repeat(61) }))).toMatchObject({ ok: false });
    expect(parseCreateBody(validBody({ name: "x".repeat(60) })).ok).toBe(true);
    expect(parseCreateBody(validBody({ overlay: "yes" }))).toMatchObject({ ok: false });
    expect(parseCreateBody(validBody({ enabled: 1 }))).toMatchObject({ ok: false });
    expect(parseCreateBody(validBody({ pineSource: 5 }))).toMatchObject({ ok: false });
    expect(parseCreateBody(validBody({ pineSource: null })).ok).toBe(true);
    expect(parseCreateBody({ overlay: true, code: GOOD_CODE, inputs: [] })).toEqual({ ok: false, error: "name is required." });
    expect(parseCreateBody(null)).toEqual({ ok: false, error: "Expected a JSON body." });
    expect(parseCreateBody([])).toEqual({ ok: false, error: "Expected a JSON body." });
  });

  it("rejects empty and forbidden code", () => {
    expect(parseCreateBody(validBody({ code: "  " }))).toMatchObject({ ok: false });
    const bad = parseCreateBody(validBody({ code: "return fetch('/x');" }));
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.error).toMatch(/Forbidden identifier: fetch/);
    expect(parseCreateBody(validBody({ code: "x".repeat(61 * 1024) })).ok).toBe(false);
  });

  it("validates input definitions", () => {
    expect(parseInputDefs([lengthInput]).ok).toBe(true);
    expect(parseInputDefs([lengthInput, lengthInput])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, key: "1bad" }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, key: "inputs" }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, key: "class" }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, type: "number" }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, default: 1.5 }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, min: 10, max: 5 }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ ...lengthInput, step: 0 }])).toMatchObject({ ok: false });
    expect(parseInputDefs([{ key: "flag", type: "bool", default: "no" }])).toMatchObject({ ok: false });
    expect(parseInputDefs("nope")).toMatchObject({ ok: false });
    const label = parseInputDefs([{ key: "k", type: "string", default: "a" }]);
    expect(label.ok && label.value[0].label).toBe("k");
  });

  it("validates and reconciles values", () => {
    expect(parseValues({ a: 1, b: true, c: "x" }).ok).toBe(true);
    expect(parseValues({ a: null })).toMatchObject({ ok: false });
    expect(parseValues({ a: NaN })).toMatchObject({ ok: false });
    expect(parseValues([1])).toMatchObject({ ok: false });
    const inputs = [{ key: "length", label: "L", type: "int" as const, default: 14 }];
    expect(resolveValues(inputs, {})).toEqual({ length: 14 });
    expect(resolveValues(inputs, { length: 20, stale: 1 })).toEqual({ length: 20 });
    expect(resolveValues(inputs, { length: "x" })).toEqual({ length: 14 });
  });

  it("dry run blocks syntax errors but only warns on runtime errors", () => {
    expect(dryRun(GOOD_CODE, {})).toEqual({ warnings: [] });
    expect(dryRun("return (;", {})).toHaveProperty("error");
    const runtime = dryRun('throw new Error("boom");', {});
    expect(runtime).toHaveProperty("warnings");
    expect("warnings" in runtime && runtime.warnings[0]).toMatch(/boom/);
  });

  it("update body needs at least one field", () => {
    expect(parseUpdateBody({})).toMatchObject({ ok: false });
    expect(parseUpdateBody({ unknown: 1 })).toMatchObject({ ok: false });
    expect(parseUpdateBody({ enabled: false })).toEqual({ ok: true, value: { enabled: false } });
  });

  it("detects missing-table errors", () => {
    expect(isMissingTableError(new Error("no such table: custom_indicators"))).toBe(true);
    expect(isMissingTableError(new Error('relation "custom_indicators" does not exist'))).toBe(true);
    expect(isMissingTableError(new Error("Failed query", { cause: new Error("no such table: custom_indicators") }))).toBe(true);
    expect(isMissingTableError(new Error("no such table: alerts"))).toBe(false);
    expect(isMissingTableError(new Error("connection refused"))).toBe(false);
  });
});

describe("indicator routes", () => {
  beforeEach(() => {
    fake.rows.clear();
    fake.nextId = 1;
    fake.failList = null;
  });

  it("creates, lists, reads, updates and deletes", async () => {
    const created = await listRoute.POST(json(validBody({ values: { length: 21, ghost: 1 } })));
    expect(created.status).toBe(201);
    const { indicator } = await created.json();
    expect(indicator).toMatchObject({ id: 1, name: "My indicator", values: { length: 21 }, enabled: true });

    const list = await (await listRoute.GET()).json();
    expect(list.indicators).toHaveLength(1);

    expect((await (await itemRoute.GET(json(null, "GET"), ctx("1"))).json()).indicator.id).toBe(1);

    const put = await itemRoute.PUT(json({ enabled: false, name: "Renamed" }, "PUT"), ctx("1"));
    expect(put.status).toBe(200);
    expect((await put.json()).indicator).toMatchObject({ enabled: false, name: "Renamed", values: { length: 21 } });

    const reinput = await itemRoute.PUT(
      json({ inputs: [{ key: "period", type: "int", default: 9 }], values: { period: 5 } }, "PUT"),
      ctx("1"),
    );
    expect((await reinput.json()).indicator.values).toEqual({ period: 5 });

    expect((await (await itemRoute.DELETE(json(null, "DELETE"), ctx("1"))).json())).toEqual({ ok: true });
    expect((await itemRoute.DELETE(json(null, "DELETE"), ctx("1"))).status).toBe(404);
  });

  it("returns 400 for bad ids, bodies and code; 404 for missing rows", async () => {
    expect((await itemRoute.GET(json(null, "GET"), ctx("abc"))).status).toBe(400);
    expect((await itemRoute.PUT(json({ enabled: true }, "PUT"), ctx("0"))).status).toBe(400);
    expect((await itemRoute.DELETE(json(null, "DELETE"), ctx("-3"))).status).toBe(400);
    expect((await itemRoute.GET(json(null, "GET"), ctx("99"))).status).toBe(404);
    expect((await itemRoute.PUT(json({ enabled: true }, "PUT"), ctx("99"))).status).toBe(404);

    const notJson = await listRoute.POST(new Request("http://test/api/indicators", { method: "POST", body: "{nope" }));
    expect(notJson.status).toBe(400);
    expect(await notJson.json()).toEqual({ error: "Expected a JSON body." });

    expect((await listRoute.POST(json(validBody({ code: "return (;" })))).status).toBe(400);
    expect((await listRoute.POST(json(validBody({ code: "return window;" })))).status).toBe(400);

    await listRoute.POST(json(validBody()));
    const badUpdate = await itemRoute.PUT(json({ code: "return (;" }, "PUT"), ctx("1"));
    expect(badUpdate.status).toBe(400);
  });

  it("saves runtime-failing code with a warning", async () => {
    const res = await listRoute.POST(json(validBody({ code: 'throw new Error("boom");' })));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.warnings[0]).toMatch(/boom/);
  });

  it("enforces the 50 indicator cap", async () => {
    for (let i = 0; i < MAX_INDICATORS; i++) expect((await listRoute.POST(json(validBody()))).status).toBe(201);
    const full = await listRoute.POST(json(validBody()));
    expect(full.status).toBe(400);
    expect((await full.json()).error).toMatch(/at most 50/);
  });

  it("GET list falls back when the table is missing and rethrows other errors", async () => {
    fake.failList = new Error("no such table: custom_indicators");
    const res = await listRoute.GET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.indicators).toEqual([]);
    expect(typeof data.warning).toBe("string");
    fake.failList = new Error("connection refused");
    await expect(listRoute.GET()).rejects.toThrow("connection refused");
  });
});
