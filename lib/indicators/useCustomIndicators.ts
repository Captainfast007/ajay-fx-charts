"use client";

// Runs enabled custom indicators (and the live preview) in Web Workers and hands back the outputs (M4A).
// - Re-runs when the candles or the active indicator set change (compared by stable signatures).
// - Candle-only changes are debounced; indicator changes run immediately.
// - A run token drops results of superseded runs. Nothing here throws into React render.
// - With no indicators it never touches a worker.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Candle } from "@/lib/types";
import type { CustomIndicator } from "./types";
import { runCustomIndicatorInWorker } from "./workerClient";
import { activeIndicators, candlesSignature, itemsSignature, type RenderItem } from "./customMapping";

export const CANDLE_DEBOUNCE_MS = 100;

type RunState = { resetKey: string; results: RenderItem[]; errors: Record<string, string> };
const EMPTY: Record<string, string> = {};

export type CustomIndicatorRuns = {
  /** Successful runs, saved indicators in order, preview last. */
  results: RenderItem[];
  /** key (String(id), or "preview") -> message of the latest failed run. */
  errors: Record<string, string>;
};

export function useCustomIndicators(
  candles: Candle[],
  customIndicators: CustomIndicator[] | undefined,
  previewIndicator: CustomIndicator | null | undefined,
  resetKey: string,
): CustomIndicatorRuns {
  const [state, setState] = useState<RunState>({ resetKey, results: [], errors: EMPTY });
  const candlesRef = useRef(candles);
  candlesRef.current = candles;
  const tokenRef = useRef(0);
  const lastItemsSig = useRef("");
  const lastResetKey = useRef(resetKey);

  const active = useMemo(() => activeIndicators(customIndicators, previewIndicator), [customIndicators, previewIndicator]);
  const activeRef = useRef(active);
  activeRef.current = active;
  const itemsSig = useMemo(() => itemsSignature(active), [active]);
  const candlesSig = candlesSignature(candles);
  const hasCandles = candles.length > 0;

  useEffect(() => {
    const token = ++tokenRef.current;
    const active = activeRef.current;
    if (!active.length || !hasCandles) {
      lastItemsSig.current = itemsSig;
      lastResetKey.current = resetKey;
      setState((prev) => (prev.results.length || prev.errors !== EMPTY ? { resetKey, results: [], errors: EMPTY } : prev));
      return;
    }
    // New data set or new indicator set: run now. Plain candle updates: debounce.
    const immediate = lastItemsSig.current !== itemsSig || lastResetKey.current !== resetKey;
    lastItemsSig.current = itemsSig;
    lastResetKey.current = resetKey;
    const timer = setTimeout(
      () => {
        const snapshot = candlesRef.current;
        if (!snapshot.length) return;
        const times = snapshot.map((candle) => candle.time);
        Promise.all(
          active.map(async ({ key, indicator }) => {
            try {
              const run = await runCustomIndicatorInWorker(indicator.code, snapshot, indicator.values ?? {});
              return { key, indicator, run } as const;
            } catch (error) {
              const message = error instanceof Error ? error.message : "Indicator failed to run.";
              return { key, indicator, run: { ok: false, error: { kind: "runtime", message } } } as const;
            }
          }),
        )
          .then((done) => {
            if (token !== tokenRef.current) return; // a newer run superseded this one
            const results: RenderItem[] = [];
            const errors: Record<string, string> = {};
            for (const { key, indicator, run } of done) {
              if (run.ok) results.push({ key, indicator, output: run.output, times });
              else errors[key] = run.error.message;
            }
            setState({ resetKey, results, errors: Object.keys(errors).length ? errors : EMPTY });
          })
          .catch(() => {
            // Per-indicator failures are handled above; never surface an unhandled rejection.
          });
      },
      immediate ? 0 : CANDLE_DEBOUNCE_MS,
    );
    return () => {
      clearTimeout(timer);
      // Invalidate this run; its result (if still in flight) is ignored.
      tokenRef.current++;
    };
    // `active` is read through a ref: parents may re-create equal arrays every render.
  }, [itemsSig, candlesSig, hasCandles, resetKey]);

  // Results computed for another pair/timeframe never draw on this one.
  if (state.resetKey !== resetKey) return { results: [], errors: EMPTY };
  return { results: state.results, errors: state.errors };
}
