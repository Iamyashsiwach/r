"use client";
import { useState } from "react";
import { backend } from "@/lib/backend";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for the password.",
  EMAIL_NOT_VERIFIED: "Open the link we emailed you, then sign in.",
  INVALID_TOKEN: "That link has expired or was already used. Ask for a new one.",
  over_request_rate_limit: "Too many tries. Wait a minute, then try again.",
};

export type Mode = "new" | "signin" | "forgot" | "reset";
const TEXT: Record<Mode, { title: string; button: string }> = {
  new: { title: "Create your account", button: "Create account" },
  signin: { title: "Sign in", button: "Sign in" },
  forgot: { title: "Reset your password", button: "Email me a link" },
  reset: { title: "Choose a new password", button: "Save password" },
};

export function LoginForm({ start, token = "" }: { start: Mode; token?: string }) {
  const [mode, setMode] = useState(start);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", good: false });
  const go = (to: Mode, text = "", good = true) => { setMode(to); setMessage({ text, good }); };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")), password = String(form.get("password"));
    setBusy(true);
    go(mode);
    const { auth } = backend();
    const login = window.location.origin + "/login";
    const { data, error } = await {
      new: () => auth.signUp.email({ email, password, name: email.split("@")[0], callbackURL: login }),
      signin: () => auth.signIn.email({ email, password }),
      forgot: () => auth.requestPasswordReset({ email, redirectTo: login }),
      reset: () => auth.resetPassword({ token, newPassword: password }),
    }[mode]();

    if (error) {
      const { code = "", status } = error as { code?: string; status?: number };
      go(code === "INVALID_TOKEN" ? "forgot" : mode, MESSAGES[code] ?? (status === 0 ? "Can't reach the sign-in service. Check that the backend is running." : "That didn't work. Try again in a moment."), code === "EMAIL_NOT_VERIFIED");
    } else if (mode === "forgot") {
      go(mode, "If that email has an account, a reset link is on its way."); // never says whether it does
    } else if (mode === "reset") {
      window.history.replaceState(null, "", "/login"); // the link is used up
      go("signin", "Your password is changed. Sign in with the new one.");
    } else if (mode === "new" && !data?.session) {
      go("signin", MESSAGES.EMAIL_NOT_VERIFIED); // no session until the emailed link is opened
    } else {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops pages cached while signed out
      window.location.assign("/console");
      return;
    }
    setBusy(false);
  }

  const choosing = mode === "new" || mode === "reset";
  return (
    <form onSubmit={submit}>
      <h1>{TEXT[mode].title}</h1>
      {mode !== "reset" && <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
      {mode !== "forgot" && <label>{mode === "reset" ? "New password" : "Password"}<input name="password" type="password" autoComplete={choosing ? "new-password" : "current-password"} minLength={choosing ? 8 : undefined} required /></label>}
      <p role="alert" className={message.good ? "notice" : "error"}>{message.text}</p>
      <button className="button" disabled={busy}>{busy ? "One moment" : TEXT[mode].button}</button>
      {mode === "signin" && <p><button type="button" className="link" onClick={() => go("forgot")}>Forgot your password?</button></p>}
      <p className="muted">
        {mode === "signin" ? "New here?" : mode === "new" ? "Already have an account?" : "Remembered it?"}{" "}
        <button type="button" className="link" onClick={() => go(mode === "signin" ? "new" : "signin")}>{mode === "signin" ? "Create an account" : "Sign in"}</button>
      </p>
    </form>
  );
}
