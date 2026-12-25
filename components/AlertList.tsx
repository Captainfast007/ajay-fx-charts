"use client";

import { useEffect, useState } from "react";
import { badgeStyle, monogram, PlusGlyph } from "@/components/mobile/shared";
import { formatPair, formatPrice } from "@/lib/pairs";
import type { Alert, Direction } from "@/lib/types";

type Props = {
  alerts: Alert[];
  onDelete: (id: number) => void;
  onCreate?: () => void;
};

const CROSSING: Record<Direction, string> = {
  up: "Crossing Up",
  down: "Crossing Down",
  either: "Crossing",
};

export function AlertList({ alerts, onDelete, onCreate }: Props) {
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
        <div className="alist-title">
          <h1>Alerts</h1>
          <span className="alist-count">{active.length}</span>
        </div>
        {onCreate ? (
          <button type="button" className="alist-add" aria-label="Create alert" onClick={onCreate}>
            <PlusGlyph size={20} />
          </button>
        ) : null}
      </header>

      <div className="alist-rows">
        {active.length === 0 ? (
          <div className="alist-empty">
            <div className="alist-empty-ico" aria-hidden="true">
              <BellGlyph />
            </div>
            <h2>No active alerts</h2>
            <p>Price alerts notify you when a symbol crosses your target level.</p>
            {onCreate ? (
              <button type="button" className="alist-cta" onClick={onCreate}>
                Create alert
              </button>
            ) : null}
          </div>
        ) : null}
        {active.map((alert) => (
          <div key={alert.id} className="alist-row">
            <span className="wl-badge sm" style={badgeStyle(alert.symbol)} aria-hidden="true">
              {monogram(alert.symbol)}
            </span>
            <div className="alist-info">
              <b>
                {formatPair(alert.symbol)} <em>{formatPrice(alert.symbol, alert.price)}</em>
              </b>
              <small>
                <i className="alist-status" aria-hidden="true" />
                Active · {CROSSING[alert.direction]} · {alert.repeatMode === "once" ? "Only once" : "Every time"}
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

function BellGlyph() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 15.5h11l-1.3-2.2V10a4.2 4.2 0 0 0-8.4 0v3.3z" />
      <path d="M10.2 18a1.9 1.9 0 0 0 3.6 0" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.75 11h7.5l.75-11M8.5 8.5v5M11.5 8.5v5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
