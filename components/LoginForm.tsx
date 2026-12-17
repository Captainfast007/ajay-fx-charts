"use client";

import { useState } from "react";

export function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setError(body.error || "Could not sign in.");
      return;
    }
    window.location.href = "/";
  }

  return (
    <form className="login" onSubmit={submit}>
      <div className="brand">
        <strong>AJAY FX</strong>
        <span>IST desk</span>
      </div>
      <h1>Sign in</h1>
      <p>One trader, one password. Charts, alerts, and history stay on this desk.</p>
      <input
        type="password"
        autoFocus
        autoComplete="current-password"
        placeholder="Password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error ? <p className="error">{error}</p> : null}
      <button className="solid" type="submit" disabled={pending}>
        {pending ? "Checking…" : "Enter"}
      </button>
    </form>
  );
}
