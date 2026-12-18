/// <reference lib="webworker" />
// Module worker entry for custom indicators. Imports the real runner and the full ta helper
// library (via custom.ts -> ta.ts), so worker results match the main-thread runner exactly.
import { runCustomIndicator } from "./custom";
import type { WorkerRequest } from "./workerClient";

const scope = globalThis as unknown as { onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null; postMessage: (message: unknown) => void };

scope.onmessage = (event) => {
  const { code, candles, inputs } = event.data;
  // The worker itself enforces the timeout by being terminated, so skip the after-the-fact budget.
  const result = runCustomIndicator(code, candles, inputs, { timeoutMs: Number.POSITIVE_INFINITY });
  scope.postMessage(result);
};

export {};
