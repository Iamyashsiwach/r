"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { backend } from "@/lib/backend";

const TABS = { "/console": "Playground", "/console/keys": "Keys", "/console/usage": "Usage", "/console/billing": "Billing" };

export function Tabs() {
  const path = usePathname();
  return (
    <nav aria-label="Console">
      {Object.entries(TABS).map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}

export function SignOut() {
  return (
    <button
      className="button quiet small"
      onClick={async () => {
        await backend().auth.signOut();
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops pages cached while signed in
        window.location.assign("/");
      }}
    >
      Sign out
    </button>
  );
}
