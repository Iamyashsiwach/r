import type { Metadata } from "next";
import Link from "next/link";
import { Machine } from "@/components/machine";
import { NAME } from "@/lib/catalog";
import { LoginForm } from "./form";
import "./login.css";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ new?: string; reset?: string; token?: string }> }) {
  // An emailed reset link comes back with a token. A used or expired one stops at AWS's own error page.
  const { new: isNew, token } = await searchParams;
  const start = token ? "reset" : isNew !== undefined ? "new" : "signin";
  return (
    <main className="login">
      <div className="panel">
        <Link href="/" className="brand">{NAME}</Link>
        {process.env.AMPLIFY_BACKEND_URL ? <LoginForm start={start} token={token} /> : (
          <div className="closed">
            <h1>Sign-up isn&apos;t open yet</h1>
            <p className="muted">The models aren&apos;t online yet. Until they are, you can see the full list and what each one will cost.</p>
            <Link href="/models" className="button">See the models</Link>
          </div>
        )}
      </div>
      <div className="shot"><Machine /></div>
    </main>
  );
}
