import type { Candle } from "@/lib/types";
import type { CustomInputValues } from "./types";
import { runCustomIndicator, type RunResult } from "./custom";

export type WorkerRequest = { code: string; candles: Candle[]; inputs: CustomInputValues };
export type WorkerRunResult = RunResult & { worker: boolean };
export type WorkerRunOptions = { timeoutMs?: number; fallback?: boolean };

/** Runs a custom indicator in a disposable module worker that uses the full ta helper library.
 *  The worker is terminated when it exceeds timeoutMs (default 2000 ms), which stops infinite loops.
 *  Where module workers are unavailable (server rendering, tests), it falls back to the guarded
 *  synchronous runner unless fallback is false. The fallback cannot pre-empt an infinite loop.
 *  Guardrails reduce accidents; this is not a security sandbox. */
export function runCustomIndicatorInWorker(code: string, candles: Candle[], inputs: CustomInputValues, opts: WorkerRunOptions = {}): Promise<WorkerRunResult> {
  const timeout = opts.timeoutMs ?? 2000;
  const fallback = (): Promise<WorkerRunResult> => {
    if (opts.fallback === false) return Promise.resolve({ ok: false, error: { kind: "timeout", message: "Web Workers are unavailable." }, worker: false });
    const r = runCustomIndicator(code, candles, inputs, { timeoutMs: Math.min(timeout, 1500) });
    return Promise.resolve({ ...r, worker: false });
  };
  if (typeof window === "undefined" || typeof Worker === "undefined") return fallback();
  let worker: Worker;
  try {
    worker = new Worker(new URL("./indicatorWorker.ts", import.meta.url), { type: "module" });
  } catch {
    return fallback();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: WorkerRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: { kind: "timeout", message: `Indicator exceeded ${timeout} ms and was terminated.` }, worker: true }), timeout);
    worker.onmessage = (event: MessageEvent<RunResult>) => finish({ ...event.data, worker: true });
    worker.onerror = (event) => finish({ ok: false, error: { kind: "runtime", message: event.message || "Worker execution failed." }, worker: true });
    const request: WorkerRequest = { code, candles, inputs };
    worker.postMessage(request);
  });
}
