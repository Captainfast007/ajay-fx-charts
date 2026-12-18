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
      <h1 className="screen-title">Profile</h1>

      <h2 className="set-head">Notifications</h2>
      <div className="set-group">
        <div className="set-row">
          <span>Browser notifications</span>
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
          ? "On iPhone, add this app to the Home Screen to make notifications available."
          : permission === "denied"
            ? "Notifications are blocked. Allow them in your browser or phone settings."
            : "Browser notifications work while the app is running."}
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

      <h2 className="set-head">Appearance</h2>
      <div className="set-group">
        <div className="set-row">
          <span>Theme</span>
          <span className="set-value">Dark</span>
        </div>
        <div className="set-row">
          <span>Time zone</span>
          <span className="set-value">IST</span>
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
