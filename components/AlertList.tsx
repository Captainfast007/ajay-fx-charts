"use client";

import { useEffect, useState } from "react";
import { formatPair, formatPrice } from "@/lib/pairs";
import type { Alert, Direction } from "@/lib/types";

type Props = {
  alerts: Alert[];
  onDelete: (id: number) => void;
};

const CROSSING: Record<Direction, string> = {
  up: "Crossing up",
  down: "Crossing down",
  either: "Crossing",
};

export function AlertList({ alerts, onDelete }: Props) {
  const [pending, setPending] = useState<Alert | null>(null);
  const active = alerts
    .filter((alert) => alert.enabled)
    .sort((a, b) => a.symbol.localeCompare(b.symbol) || b.price - a.price);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  return (
    <section className="alist">
      <header className="alist-head">
        <h1>Alerts</h1>
        <span>{active.length} active</span>
      </header>

      <div className="alist-rows">
        {active.length === 0 ? <p className="watch-empty">No active alerts.</p> : null}
        {active.map((alert) => (
          <div key={alert.id} className="alist-row">
            <div className="alist-info">
              <b>
                {formatPair(alert.symbol)} <em>{formatPrice(alert.symbol, alert.price)}</em>
              </b>
              <small>
                {CROSSING[alert.direction]} · {alert.repeatMode === "once" ? "Once" : "Every time"}
              </small>
            </div>
            <button
              type="button"
              className="alist-delete"
              aria-label={`Delete ${formatPair(alert.symbol)} alert at ${formatPrice(alert.symbol, alert.price)}`}
              onClick={() => setPending(alert)}
            >
              <TrashIcon />
            </button>
          </div>
        ))}
      </div>

      {pending ? (
        <div className="alist-back" onClick={() => setPending(null)}>
          <div className="alist-confirm" role="alertdialog" aria-modal="true" aria-labelledby="alist-confirm-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="alist-confirm-title">Delete alert?</h2>
            <p>
              {formatPair(pending.symbol)} at {formatPrice(pending.symbol, pending.price)}
            </p>
            <div>
              <button type="button" autoFocus onClick={() => setPending(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="confirm"
                onClick={() => {
                  onDelete(pending.id);
                  setPending(null);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function TrashIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.75 11h7.5l.75-11M8.5 8.5v5M11.5 8.5v5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
