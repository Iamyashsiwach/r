"use client";
import { animate, spring, stagger } from "animejs";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadLive } from "@/components/live-status";

type Model = { id: string; kind: "chat" | "embedding" | "decision"; params: number; licence: string; price: { in: number; out: number }; vision?: boolean; tools?: boolean };
export type Family = { name: string; about: string; source: string; models: Model[] };

const FILTERS: Record<string, (m: Model, live: Record<string, boolean>) => boolean | undefined> = {
  All: () => true,
  "Running now": (m, live) => live[m.id],
  Tools: (m) => m.tools,
  Vision: (m) => m.vision,
  Embeddings: (m) => m.kind === "embedding",
  Decisions: (m) => m.kind === "decision",
};
const size = (millions: number) => (millions >= 1e6 ? `${(millions / 1e6).toFixed(1)}T` : millions >= 1000 ? `${Math.round(millions / 100) / 10}B` : `${Math.round(millions)}M`);
const price = (usd: number) => `$${usd < 1 ? usd.toPrecision(2) : usd.toFixed(2)}`;

export function Catalogue({ families }: { families: Family[] }) {
  const [live, setLive] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const board = useRef<HTMLDivElement>(null);

  useEffect(() => void loadLive().then(setLive), []);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const land = animate(board.current!.children, { scale: [0, 1], delay: stagger(2.2), ease: spring({ bounce: 0.2, duration: 700 }) });
    return () => void land.revert();
  }, []);

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return families
      .map((f) => ({ ...f, models: f.models.filter((m) => FILTERS[filter](m, live) && words.every((w) => `${m.id} ${f.about} ${m.licence}`.toLowerCase().includes(w))) }))
      .filter((f) => f.models.length)
      // Running ones first; otherwise the order stays alphabetical.
      .sort((a, b) => Number(b.models.some((m) => live[m.id])) - Number(a.models.some((m) => live[m.id])));
  }, [families, live, search, filter]);
  const ids = new Set(shown.flatMap((f) => f.models.map((m) => m.id)));

  return (
    <section id="list">
      {/* One chip per model, sized by parameters, lit while it runs. The list below says the same in words. */}
      <div className="board" ref={board} aria-hidden>
        {families.flatMap((f) => f.models).map((m) => (
          <i key={m.id} title={m.id} data-live={live[m.id]} data-off={!ids.has(m.id) || undefined} style={{ "--s": Math.max(0.22, (m.params / 2.8e6) ** 0.18).toFixed(2) } as React.CSSProperties} />
        ))}
      </div>

      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input className="field" type="search" aria-label="Search models" placeholder="Search by name, use or licence" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div role="group" aria-label="Show">
          {Object.keys(FILTERS).map((name) => (
            <button key={name} type="button" aria-pressed={name === filter} onClick={() => setFilter(name)}>{name}</button>
          ))}
        </div>
      </form>
      <p className="muted" role="status">
        {ids.size === 0 ? "No models match. Try a shorter word or another filter." : `${ids.size} ${ids.size === 1 ? "model" : "models"}. Prices are US dollars per million tokens. Models that aren't running are priced but can't be called yet.`}
      </p>

      <ul className="families">
        {shown.map((f) => (
          <li key={f.name}>
            <div>
              <h2>{f.name}</h2>
              <p className="muted">{f.about}</p>
              <a href={f.source}>{f.models[0].licence}</a>
            </div>
            <table>
              <thead><tr><th scope="col">Model</th><th scope="col" className="num">Size</th><th scope="col" className="num">In</th><th scope="col" className="num">Out</th></tr></thead>
              <tbody>
                {f.models.map((m) => (
                  <tr key={m.id}>
                    <td><code>{m.id}</code>{live[m.id] && <span className="live" data-live="true">Running</span>}</td>
                    <td className="num">{size(m.params)}</td>
                    <td className="num">{price(m.price.in)}</td>
                    <td className="num">{m.kind === "embedding" ? "" : price(m.price.out)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </li>
        ))}
      </ul>
    </section>
  );
}
