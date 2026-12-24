import type { Metadata } from "next";
import { LIMITS } from "@/lib/catalog";
import { recentRequests, usageByDay } from "@/lib/db";
import { usd } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { DailyBars, type Day } from "./bars";

export const metadata: Metadata = { title: "Usage" };

const DAYS = 14;
const n = (value: number) => value.toLocaleString("en");
const time = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
const SOURCES: Record<string, string> = { api: "API", mcp: "MCP", console: "Playground", agent: "Agent" };
const STATUSES: Record<string, string> = { ok: "Done", error: "Failed", cancelled: "Stopped", running: "Running" };

const lastDays = () => Array.from({ length: DAYS }, (_, i) => new Date(Date.now() - (DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10));

export default async function Usage() {
  const user = await requireUser();
  const [rows, recent] = await Promise.all([usageByDay(user.id, DAYS), recentRequests(user.id)]);

  const days: Day[] = lastDays().map((day) => {
    const mine = rows.filter((r) => r.day === day);
    return { day, tokens: mine.reduce((s, r) => s + Number(r.tokens), 0), requests: mine.reduce((s, r) => s + Number(r.requests), 0) };
  });
  const today = days.at(-1)!;

  return (
    <main className="page">
      <h1>Usage</h1>
      <section className="allowance" aria-label="Today's allowance">
        <p><strong>{n(today.tokens)}</strong> of {n(LIMITS.dailyTokens)} tokens used today</p>
        <meter min={0} max={LIMITS.dailyTokens} value={today.tokens}>{n(today.tokens)} tokens</meter>
        <p className="muted">Resets at midnight UTC. Times on this page are UTC.</p>
      </section>

      <section>
        <h2>Tokens a day</h2>
        <DailyBars days={days} />
      </section>

      <section>
        <h2>Latest requests</h2>
        {recent.length === 0 ? (
          <p className="muted">Nothing yet. Try the playground, or create a key and call the API.</p>
        ) : (
          <div className="scroll" tabIndex={0} role="region" aria-label="Latest requests">
            <table>
              <thead><tr><th>Time</th><th>Model</th><th>From</th><th>Status</th><th className="num">In</th><th className="num">Out</th><th className="num">First token</th><th className="num">Total</th><th className="num">List price</th></tr></thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td>{time.format(new Date(r.created_at))}</td>
                    <td><code>{r.model}</code></td>
                    <td>{SOURCES[r.source]}</td>
                    <td>{STATUSES[r.status]}</td>
                    <td className="num">{n(r.prompt_tokens ?? 0)}</td>
                    <td className="num">{n(r.completion_tokens ?? 0)}</td>
                    <td className="num">{r.first_token_ms ? `${(r.first_token_ms / 1000).toFixed(2)} s` : ""}</td>
                    <td className="num">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(2)} s` : ""}</td>
                    <td className="num">{usd(r.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
