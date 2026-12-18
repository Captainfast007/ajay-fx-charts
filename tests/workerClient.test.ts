import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { runCustomIndicatorInWorker } from "@/lib/indicators/workerClient";
import { runCustomIndicator } from "@/lib/indicators/custom";
import { compilePine, PINE_TEMPLATES } from "@/lib/indicators/pineCompiler";
import { syntheticCandles } from "@/lib/indicators/synthetic";

/** Minimal Worker stand-in that runs the real module-worker handler in-process. */
class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  static last: FakeWorker | null = null;
  constructor(public url: URL, public options?: unknown) { FakeWorker.last = this; }
  postMessage(data: unknown) {
    setTimeout(async () => {
      if (this.terminated) return;
      const scope: any = globalThis;
      const posted: unknown[] = [];
      const previous = scope.postMessage;
      scope.postMessage = (m: unknown) => posted.push(m);
      try {
        await import("@/lib/indicators/indicatorWorker");
        scope.onmessage({ data });
        if (!this.terminated) this.onmessage?.({ data: posted[0] });
      } catch (e) {
        this.onerror?.({ message: String(e) });
      } finally {
        scope.postMessage = previous;
      }
    }, 0);
  }
  terminate() { this.terminated = true; }
}

describe("worker client", () => {
  const g = globalThis as any;
  beforeEach(() => { g.window = g; g.Worker = FakeWorker; });
  afterEach(() => { delete g.window; delete g.Worker; });
  it("runs compiled Pine in the worker with the full ta helpers", async () => {
    const candles = syntheticCandles(120);
    const codes = [
      "return {lines:[{name:'r',color:'#fff',values:ta.add(ta.ref(ta.close(candles),1),ta.nz(ta.neg(ta.open(candles))))}]};",
      "let v=0;const out=[];for(let i=0;i<candles.length;i++){v=ta.nz(i?out[i-1]:null)+candles[i].close;out.push(v);}return {lines:[{name:'c',color:'#fff',values:out}]};",
    ];
    for (const t of PINE_TEMPLATES) {
      const r = compilePine(t.source);
      expect(r.ok).toBe(true);
      if (r.ok) codes.push(r.code);
    }
    for (const code of codes) {
      const inputs = { length: 14, src: "close", fastLen: 9, slowLen: 21, mult: 2 };
      const w = await runCustomIndicatorInWorker(code, candles, inputs);
      const m = runCustomIndicator(code, candles, inputs);
      expect(w.worker).toBe(true);
      expect(w.ok, JSON.stringify(w)).toBe(true);
      expect(m.ok).toBe(true);
      if (w.ok && m.ok) expect(w.output).toEqual(m.output);
    }
    expect(String(FakeWorker.last?.url)).toContain("indicatorWorker");
  });
  it("terminates a worker that exceeds the timeout", async () => {
    const original = FakeWorker.prototype.postMessage;
    FakeWorker.prototype.postMessage = () => {};
    const p = runCustomIndicatorInWorker("return {};", syntheticCandles(10), {}, { timeoutMs: 20 });
    const w = FakeWorker.last!;
    FakeWorker.prototype.postMessage = original;
    const r = await p;
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe("timeout");
    expect(w.terminated).toBe(true);
  });
});
