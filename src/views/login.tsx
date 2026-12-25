import { useState } from "react";
import { Button, Input } from "@cortex/ui";
import { signIn } from "../lib/api";
import { errText } from "../lib/toast";
import { Mark } from "../mark";

export function Login() {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { await signIn(u.trim(), p); } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <main className="auth-screen">
      <section className="cx-panel auth-card"><div className="cx-panel__body">
        <div className="auth-brand"><Mark size={32} /><span className="auth-brand__name">Audium</span></div>
        <div className="cx-page-head"><h1>Sign in</h1><p>Use your Navidrome username and password.</p></div>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <Input label="Username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={u} onChange={(e) => setU(e.target.value)} required />
          <Input label="Password" name="password" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button variant="primary" type="submit" className="auth-submit" disabled={busy || !u.trim() || !p}>{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
      </div></section>
    </main>
  );
}
