"use client";

// Top-left transparent chart HUD (desktop only; hidden by CSS below 768px).

import { useEffect, useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@/components/mobile/shared";
import type { WsStatus } from "@/lib/live/twelveDataWs";

export type HudIndicatorRow = {
  key: string; // "sma" | "ema" | "rsi" | "body" | "custom:<id>" | "preview"
  label: string;
  error?: string;
  onToggleVisible?: () => void; // eye
  onSettings?: () => void; // gear
  onRemove?: () => void; // ×
};

export type DesktopHudProps = {
  title: string;
  badge: string;
  interval: string;
  market: string;
  wsEnabled: boolean;
  wsStatus: WsStatus;
  live: boolean;
  price: string;
  change: string;
  tone: "up" | "down" | "flat";
  ohlc: { time: string; open: string; high: string; low: string; close: string; volume?: string } | null;
  rows: HudIndicatorRow[];
};

const COLLAPSE_KEY = "ajay-fx.desktop.hudCollapsed";

export function DesktopHud(props: DesktopHudProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { ohlc, rows } = props;

  useEffect(() => {
    try {
      if (window.localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true);
    } catch {
      /* storage unavailable */
    }
  }, []);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <div className="d-hud">
      <div className="d-hud-title">
        <span className="d-hud-badge" aria-hidden="true">
          {props.badge}
        </span>
        <strong>{props.title}</strong>
        <span className="d-hud-meta">
          · {props.interval} · {props.market}
        </span>
        {props.wsEnabled ? (
          <span className="ws-live" data-status={props.wsStatus} title={props.wsStatus === "connected" ? "Live prices via Twelve Data" : `Live stream ${props.wsStatus}`}>
            <i />
            {props.wsStatus === "connected" ? "Live" : props.wsStatus === "connecting" ? "Connecting" : "Offline"}
          </span>
        ) : (
          <span className="d-hud-dot" data-live={props.live} title={props.live ? "Live" : "Waiting for data"} />
        )}
      </div>
      <div className={props.tone === "flat" ? "d-hud-price" : `d-hud-price ${props.tone}`}>
        <b>{props.price}</b>
        {props.change ? <span> {props.change}</span> : null}
      </div>
      {ohlc ? (
        <div className="d-hud-ohlc">
          <span>{ohlc.time}</span>
          <span> O <strong>{ohlc.open}</strong></span>
          <span> H <strong>{ohlc.high}</strong></span>
          <span> L <strong>{ohlc.low}</strong></span>
          <span> C <strong>{ohlc.close}</strong></span>
          {ohlc.volume ? <span> V <strong>{ohlc.volume}</strong></span> : null}
        </div>
      ) : null}
      {!collapsed
        ? rows.map((row) => (
            <div key={row.key} className="d-hud-row" title={row.error}>
              <span className="d-hud-label">
                {row.label}
                {row.error ? " ⚠" : ""}
              </span>
              {row.onToggleVisible ? (
                <button type="button" className="d-hud-act" aria-label={`Hide ${row.label}`} onClick={row.onToggleVisible}>
                  <EyeIcon />
                </button>
              ) : null}
              {row.onSettings ? (
                <button type="button" className="d-hud-act" aria-label={`${row.label} settings`} onClick={row.onSettings}>
                  <GearIcon />
                </button>
              ) : null}
              {row.onRemove ? (
                <button type="button" className="d-hud-act" aria-label={`Remove ${row.label}`} onClick={row.onRemove}>
                  <CloseIcon />
                </button>
              ) : null}
            </div>
          ))
        : null}
      {rows.length ? (
        <button
          type="button"
          className="d-hud-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Show indicators" : "Hide indicators"}
          onClick={toggle}
        >
          {collapsed ? <ChevronDownIcon /> : <ChevronUpIcon />}
        </button>
      ) : null}
    </div>
  );
}

function EyeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M1.5 9s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="9" cy="9" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9 1.8v2.2M9 14v2.2M1.8 9H4M14 9h2.2M3.9 3.9l1.6 1.6M12.5 12.5l1.6 1.6M14.1 3.9l-1.6 1.6M5.5 12.5l-1.6 1.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M4.5 4.5l9 9M13.5 4.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
