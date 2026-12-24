"use client";
import { useState } from "react";
import { backend } from "@/lib/backend";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for the password.",
  EMAIL_NOT_VERIFIED: "Open the link we emailed you, then sign in.",
};

export function LoginForm({ startNew }: { startNew: boolean }) {
  const [isNew, setIsNew] = useState(startNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")), password = String(form.get("password"));
    setBusy(true);
    setError("");
    const { auth } = backend();
    const result = isNew ? await auth.signUp.email({ email, password, name: email.split("@")[0], callbackURL: window.location.origin + "/login" }) : await auth.signIn.email({ email, password });
    // Signed up, but no session until the emailed link is opened. Signing in now would only send a second email.
    const unverified = isNew && !result.error && !result.data?.session;
    if (result.error || unverified) {
      const { code, status } = (result.error ?? { code: "EMAIL_NOT_VERIFIED" }) as { code?: string; status?: number };
      setError(MESSAGES[code ?? ""] ?? (status === 0 ? "Can't reach the sign-in service. Check that the backend is running." : "Sign-in failed. Try again in a moment."));
      if (unverified) setIsNew(false);
      setBusy(false);
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops pages cached while signed out
    window.location.assign("/console");
  }

  return (
    <form onSubmit={submit}>
      <h1>{isNew ? "Create your account" : "Sign in"}</h1>
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete={isNew ? "new-password" : "current-password"} minLength={isNew ? 8 : undefined} required /></label>
      <p role="alert" className={error === MESSAGES.EMAIL_NOT_VERIFIED ? "notice" : "error"}>{error}</p>
      <button className="button" disabled={busy}>{busy ? "One moment" : isNew ? "Create account" : "Sign in"}</button>
      <p className="muted">
        {isNew ? "Already have an account?" : "New here?"}{" "}
        <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(""); }}>{isNew ? "Sign in" : "Create an account"}</button>
      </p>
    </form>
  );
}
