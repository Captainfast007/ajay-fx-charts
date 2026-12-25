"use client";

import { useEffect, useState } from "react";
import { PhoneNotify } from "@/components/PhoneNotify";

type Props = {
  webhookUrl: string;
  onWebhook: (url: string) => void;
  onSignOut: () => void;
};

type Permission = NotificationPermission | "unsupported" | "checking";

const LABELS: Record<Permission, string> = {
  checking: "…",
  default: "Off",
  granted: "Allowed",
  denied: "Blocked",
  unsupported: "Not available",
};

export function ProfilePanel({ webhookUrl, onWebhook, onSignOut }: Props) {
  const [webhook, setWebhook] = useState(webhookUrl);
  useEffect(() => setWebhook(webhookUrl), [webhookUrl]);
  const [permission, setPermission] = useState<Permission>("checking");

  useEffect(() => {
    const sync = () => setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);

  async function enable() {
    setPermission(await Notification.requestPermission());
  }

  return (
    <section className="screen-body">
      <header className="profile-head">
        <div className="profile-avatar" aria-hidden="true">AF</div>
        <div>
          <h1 className="screen-title">Ajay FX</h1>
          <p className="profile-sub">IST Trading Desk</p>
        </div>
      </header>

      <h2 className="set-head">Notifications</h2>
      <div className="set-group">
        <div className="set-row">
          <span className="set-label">
            <BellMini />
            Browser notifications
          </span>
          {permission === "default" ? (
            <button type="button" className="set-action" onClick={() => void enable()}>
              Enable
            </button>
          ) : (
            <span className="set-value">{LABELS[permission]}</span>
          )}
        </div>
      </div>
      <p className="set-note">
        {permission === "unsupported"
          ? "Add to Home Screen on iPhone to enable notifications."
          : permission === "denied"
            ? "Notifications are blocked in browser or device settings."
            : "Browser notifications fire while the app is open."}
      </p>

      <h2 className="set-head">Alert webhook</h2>
      <form
        className="webhook"
        onSubmit={(event) => {
          event.preventDefault();
          onWebhook(webhook);
        }}
      >
        <input aria-label="Webhook URL" placeholder="https://example.com/alerts" value={webhook} onChange={(event) => setWebhook(event.target.value)} />
        <button className="ghost" type="submit">
          Save
        </button>
      </form>

      <PhoneNotify />

      <h2 className="set-head">Preferences</h2>
      <div className="set-group">
        <div className="set-row">
          <span className="set-label">
            <MoonMini />
            Appearance
          </span>
          <span className="set-value">Dark</span>
        </div>
        <div className="set-row">
          <span className="set-label">
            <ClockMini />
            Time zone
          </span>
          <span className="set-value">UTC+5:30 (IST)</span>
        </div>
      </div>

      <h2 className="set-head">Account</h2>
      <div className="set-group">
        <button type="button" className="set-row danger" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </section>
  );
}

function BellMini() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 15.5h11l-1.3-2.2V10a4.2 4.2 0 0 0-8.4 0v3.3z" />
      <path d="M10.2 18a1.9 1.9 0 0 0 3.6 0" />
    </svg>
  );
}

function MoonMini() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
    </svg>
  );
}

function ClockMini() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
