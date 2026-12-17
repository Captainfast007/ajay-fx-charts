"use client";

import { useEffect, useState } from "react";
import { PhoneNotify } from "@/components/PhoneNotify";
import { formatIst } from "@/lib/format";
import { formatPair, formatPrice } from "@/lib/pairs";
import type { Alert, AlertEvent, Direction, RepeatMode } from "@/lib/types";

type Props = {
  symbol: string;
  alerts: Alert[];
  events: AlertEvent[];
  price: string;
  direction: Direction;
  repeatMode: RepeatMode;
  placeArmed: boolean;
  webhookUrl: string;
  onPrice: (price: string) => void;
  onDirection: (direction: Direction) => void;
  onRepeat: (repeatMode: RepeatMode) => void;
  onArm: () => void;
  onCreate: () => void;
  onUpdate: (id: number, patch: Partial<Alert>) => void;
  onDelete: (id: number) => void;
  onWebhook: (url: string) => void;
  onCheck: () => void;
  checking: boolean;
};

export function AlertPanel(props: Props) {
  const [webhook, setWebhook] = useState(props.webhookUrl);
  useEffect(() => setWebhook(props.webhookUrl), [props.webhookUrl]);
  const mine = props.alerts.filter((alert) => alert.symbol === props.symbol);
  const others = props.alerts.filter((alert) => alert.symbol !== props.symbol);

  return (
    <aside className="side">
      <section className="card">
        <h2>Price alert</h2>
        <p className="hint">Alerts watch the latest price, on any chart timeframe. Drag a line, then choose Move to save it.</p>
        <div className="row">
          <label className="field">
            Level
            <input value={props.price} onChange={(event) => props.onPrice(event.target.value)} inputMode="decimal" />
          </label>
          <label className="field">
            Cross
            <select value={props.direction} onChange={(event) => props.onDirection(event.target.value as Direction)}>
              <option value="up">Up</option>
              <option value="down">Down</option>
              <option value="either">Either</option>
            </select>
          </label>
          <label className="field">
            Fire
            <select value={props.repeatMode} onChange={(event) => props.onRepeat(event.target.value as RepeatMode)}>
              <option value="once">Once</option>
              <option value="every">Every time</option>
            </select>
          </label>
        </div>
        <div className="row">
          <button type="button" className={props.placeArmed ? "solid" : "ghost"} onClick={props.onArm}>
            {props.placeArmed ? "Click the chart…" : "Place on chart"}
          </button>
          <button type="button" className="solid" onClick={props.onCreate}>
            Set alert
          </button>
        </div>
      </section>

      <section className="card">
        <h2>{formatPair(props.symbol)}</h2>
        {mine.length === 0 ? <p className="hint">No alerts on this symbol.</p> : null}
        {mine.map((alert) => (
          <article key={alert.id} className="alert">
            <header>
              <b className={alert.enabled ? "" : "muted"}>{formatPrice(alert.symbol, alert.price)}</b>
              <span className="tiny">
                {alert.direction} · {alert.repeatMode === "once" ? "once" : "every"}
                {alert.enabled ? "" : " · fired"}
              </span>
            </header>
            <div className="row">
              <button type="button" className="ghost" onClick={() => props.onDelete(alert.id)}>
                Delete
              </button>
              {!alert.enabled ? (
                <button type="button" className="ghost" onClick={() => props.onUpdate(alert.id, { enabled: true })}>
                  Arm again
                </button>
              ) : null}
            </div>
          </article>
        ))}
        {others.length ? <p className="tiny">{others.length} alert{others.length === 1 ? "" : "s"} on other symbols.</p> : null}
      </section>

      <section className="card">
        <h2>History</h2>
        <div className="history">
          {props.events.length === 0 ? <p className="hint">Nothing has fired yet.</p> : null}
          {[...props.events].reverse().slice(0, 30).map((event) => (
            <div key={event.id} className="event">
              <b>
                {formatPair(event.symbol)} {event.direction} {formatPrice(event.symbol, event.level)}
              </b>
              <span className="tiny">{formatIst(Math.floor(Date.parse(event.firedAt) / 1000))}</span>
            </div>
          ))}
        </div>
        <button type="button" className="ghost" onClick={props.onCheck} disabled={props.checking}>
          {props.checking ? "Checking…" : "Check now"}
        </button>
      </section>

      <section className="card">
        <h2>Notify</h2>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            if ("Notification" in window) void Notification.requestPermission();
          }}
        >
          Enable browser notifications
        </button>
        <form
          className="webhook"
          onSubmit={(event) => {
            event.preventDefault();
            props.onWebhook(webhook);
          }}
        >
          <input
            aria-label="Webhook URL"
            placeholder="https://example.com/alerts"
            value={webhook}
            onChange={(event) => setWebhook(event.target.value)}
          />
          <button className="ghost" type="submit">
            Save
          </button>
        </form>
        <p className="tiny">Optional POST when an alert fires. Another system can also poll /api/alerts/fired.</p>
      </section>
      <PhoneNotify />
    </aside>
  );
}
