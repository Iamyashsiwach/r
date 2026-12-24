import Link from "next/link";
import { NAME } from "@/lib/catalog";
import { requireUser } from "@/lib/session";
import { SignOut, Tabs } from "./nav";
import "./console.css";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <>
      <header className="bar">
        <Link href="/" className="brand" aria-label={`${NAME} home`}><span>{NAME}</span></Link>
        <Tabs />
        <SignOut />
      </header>
      {children}
    </>
  );
}
