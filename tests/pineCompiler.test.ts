import {describe,it,expect} from "vitest";
import {compilePine,PINE_TEMPLATES} from "@/lib/indicators/pineCompiler";
import {runCustomIndicator} from "@/lib/indicators/custom";
import {syntheticCandles} from "@/lib/indicators/synthetic";
describe("offline Pine compiler",()=>{
 it("compiles and executes all starter templates",()=>{for(const t of PINE_TEMPLATES){const r=compilePine(t.source);expect(r.ok,`${t.id}: ${JSON.stringify(r)}`).toBe(true);if(r.ok){const run=runCustomIndicator(r.code,syntheticCandles(),Object.fromEntries(r.inputs.map(x=>[x.key,x.default])));expect(run.ok,`${t.id}: ${JSON.stringify(run)}`).toBe(true);}}});
 it("detects inputs and their defaults",()=>{const r=compilePine(PINE_TEMPLATES[0].source);expect(r.ok).toBe(true);if(r.ok)expect(r.inputs.map(x=>x.default)).toEqual([9,21]);});
 it("reports unsupported calls with source line numbers",()=>{const r=compilePine('//@version=5\nindicator("x")\nx = request.security_lower_tf("A", "D", close)');expect(r.ok).toBe(false);expect(r.unsupportedFeatures[0].line).toBe(3);});
 it("compiles daily ATR via request.security",()=>{const r=compilePine('//@version=5\nindicator("x")\ndailyAtr = request.security(syminfo.tickerid, "D", ta.atr(14)[1])\nplot(dailyAtr)');expect(r.ok,JSON.stringify(r)).toBe(true);});
 it("rejects oversized source",()=>{expect(compilePine("x".repeat(40001)).ok).toBe(false);});
 it("reports unknown statements with line numbers",()=>{const r=compilePine('//@version=5\nindicator("x")\nplot(close)\nfoo := bar');expect(r.ok).toBe(false);expect(!r.ok && r.errors[0].line).toBe(4);});
describe("compiler: recursive := and typed var", () => {
  const candles = syntheticCandles(200);
  const runPine = (body: string) => {
    const r = compilePine('//@version=5\nindicator("x")\n' + body);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (!r.ok) throw new Error("compile failed");
    const run = runCustomIndicator(r.code, candles, {});
    expect(run.ok, JSON.stringify(run)).toBe(true);
    if (!run.ok) throw new Error("run failed");
    return run.output.lines?.[0]?.values ?? [];
  };
  it("evaluates recursive := per bar (cumulative sum)", () => {
    for (const body of ["v = 0.0\nv := nz(v[1]) + close\nplot(v)", "v = 0.0\nv := nz(v[1], 0) + close\nplot(v)"]) {
      let sum = 0;
      const want = candles.map((c) => (sum += c.close));
      const got = runPine(body);
      expect(got).toHaveLength(candles.length);
      got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
    }
  });
  it("evaluates recursive smoothing with var", () => {
    let prev = 0;
    const want = candles.map((c) => (prev = prev * 0.5 + c.close * 0.5));
    runPine("var v = 0.0\nv := nz(v[1]) * 0.5 + close * 0.5\nplot(v)").forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
  });
  it("accepts var declarations with Pine type keywords", () => {
    let prev: number | null = null;
    const want = candles.map((c) => (prev = prev == null ? c.close : (prev + c.close) / 2));
    runPine("var float v = na\nv := na(v[1]) ? close : (v[1] + close) / 2\nplot(v)").forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
    for (const decl of ["var int count = 0", "var bool flag = false", 'var string s = ""', "var color c = color.blue", "var float[] arr = na"]) {
      const r = compilePine('//@version=5\nindicator("x")\n' + decl + "\nplot(close)");
      expect(r.ok, decl + " " + JSON.stringify(r)).toBe(true);
    }
  });
});
});
