import type { Metadata } from "next";
import Link from "next/link";
import { PROMO } from "@/lib/catalog";
import { billOf } from "@/lib/db";
import { day, usd } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Billing" };

const n = (value: number) => value.toLocaleString("en");
const monthName = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function Billing() {
  const user = await requireUser();
  const lines = await billOf(user.id);
  const months = [...new Set(lines.map((l) => l.month))].map((month) => {
    const mine = lines.filter((l) => l.month === month);
    const total = (of: "cost" | "free") => mine.reduce((sum, l) => sum + l[of], 0);
    return { month, lines: mine, cost: total("cost"), free: total("free") };
  });

  return (
    <main className="page">
      <h1>Billing</h1>
      <p className="muted">Code <code>{PROMO.code}</code> is on your account. It takes everything off your bill until {day(PROMO.until)}, and you don&rsquo;t need to add a card. <Link href="/models">Prices per model</Link></p>
      {months.length === 0 && <p className="muted none">Nothing used yet, so there is nothing to bill.</p>}
      {months.map(({ month, lines, cost, free }) => (
        <section key={month}>
          <h2>{monthName(month)}</h2>
          <div className="scroll" tabIndex={0} role="region" aria-label={`Bill for ${monthName(month)}`}>
            <table className="bill">
              <thead><tr><th>Model</th><th className="num">Requests</th><th className="num">Tokens in</th><th className="num">Tokens out</th><th className="num">Cost</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.model}>
                    <td><code>{l.model}</code></td>
                    <td className="num">{n(l.requests)}</td>
                    <td className="num">{n(l.prompt_tokens)}</td>
                    <td className="num">{n(l.completion_tokens)}</td>
                    <td className="num">{usd(l.cost)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>List price</td><td colSpan={3} /><td className="num">{usd(cost)}</td></tr>
                {free > 0 && <tr><td>Code {PROMO.code}</td><td colSpan={3} /><td className="num">−{usd(free)}</td></tr>}
                <tr><th scope="row">To pay</th><td colSpan={3} /><td className="num">{usd(cost - free)}</td></tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}
    </main>
  );
}
