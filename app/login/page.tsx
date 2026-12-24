import type { Metadata } from "next";
import Link from "next/link";
import { Machine } from "@/components/machine";
import { NAME } from "@/lib/catalog";
import { LoginForm } from "./form";
import "./login.css";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  return (
    <main className="login">
      <div className="panel">
        <Link href="/" className="brand">{NAME}</Link>
        <LoginForm startNew={(await searchParams).new !== undefined} />
      </div>
      <div className="shot"><Machine /></div>
    </main>
  );
}
