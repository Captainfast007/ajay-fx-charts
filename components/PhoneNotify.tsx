"use client";

import { useCallback, useEffect, useState } from "react";

type Device = { id: number; label: string; createdAt: string };
type PushState = { configured: boolean; publicKey: string | null; devices: Device[] };

export function PhoneNotify() {
  const [state, setState] = useState<PushState | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const ios = useIos();
  const standalone = useStandalone();

  const refresh = useCallback(async () => {
    const response = await fetch("/api/push");
    if (!response.ok) return;
    setState((await response.json()) as PushState);
  }, []);

  useEffect(() => {
    void refresh();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, [refresh]);

  async function enable() {
    setMessage("");
    if (!state?.configured || !state.publicKey) {
      setMessage("Set the VAPID keys on the server before enabling this.");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setMessage("This browser cannot receive Web Push.");
      return;
    }
    if (ios && !standalone) {
      setMessage("On iPhone, add Ajay FX to the Home Screen first, then open it from that icon.");
      return;
    }
    setPending(true);
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(state.publicKey) as BufferSource,
      });
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not save this device.");
      setMessage("This device will get alerts when the app is closed.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not enable notifications.");
    } finally {
      setPending(false);
    }
  }

  async function remove(id: number) {
    await fetch(`/api/push/subscriptions/${id}`, { method: "DELETE" });
    await refresh();
  }

  async function testPush() {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/push/test", { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as { error?: string; sent?: number };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error || "Test failed.");
      return;
    }
    setMessage(body.sent ? `Sent a test to ${body.sent} device${body.sent === 1 ? "" : "s"}.` : "No devices are registered.");
    await refresh();
  }

  return (
    <section className="card" id="phone-notifications">
      <h2>Phone notifications</h2>
      <p className="hint">
        iPhone (iOS 16.4 or newer): tap Share, choose Add to Home Screen, open Ajay FX from that icon, then enable
        notifications here. Push does not work in the Safari tab itself.
      </p>
      <p className="hint">Android Chrome can enable notifications directly. Installing the app is optional.</p>
      {ios && !standalone ? <p className="tiny">This iPhone is still in the browser. Install to the Home Screen first.</p> : null}
      {!state?.configured ? (
        <p className="tiny">Server keys are not set yet. Add VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT.</p>
      ) : null}
      <button type="button" className="solid" onClick={() => void enable()} disabled={pending || state?.configured === false}>
        {pending ? "Working…" : "Enable phone notifications"}
      </button>
      <div className="history">
        {(state?.devices.length ?? 0) === 0 ? <p className="tiny">No phones registered.</p> : null}
        {state?.devices.map((device) => (
          <div key={device.id} className="event">
            <b>{device.label}</b>
            <button type="button" className="ghost" onClick={() => void remove(device.id)}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="ghost" onClick={() => void testPush()} disabled={pending || state?.configured === false}>
        Send test notification
      </button>
      {message ? <p className="tiny">{message}</p> : null}
    </section>
  );
}

function useIos(): boolean {
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    const ipad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
    setIos(/iPhone|iPad|iPod/.test(ua) || ipad);
  }, []);
  return ios;
}

function useStandalone(): boolean {
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true);
  }, []);
  return standalone;
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
