"use client";
import { animate, spring, stagger } from "animejs";
import { useEffect, useRef } from "react";

export type Day = { day: string; tokens: number; requests: number };

const label = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const n = (value: number) => value.toLocaleString("en");

/** Rounds the top of the scale up to 1, 2 or 5 times a power of ten. */
function ceiling(max: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(max, 100)));
  return [1, 2, 5, 10].map((step) => step * power).find((v) => v >= max)!;
}

export function DailyBars({ days }: { days: Day[] }) {
  const plot = useRef<HTMLOListElement>(null);
  const top = ceiling(Math.max(...days.map((d) => d.tokens)));

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const grow = animate(plot.current!.querySelectorAll(".mark"), { scaleY: [0, 1], delay: stagger(25), ease: spring({ bounce: 0, duration: 600 }) });
    return () => void grow.revert();
  }, []);

  return (
    <>
      <div className="chart">
        <div className="scale" aria-hidden><span>{n(top)}</span><span>{n(top / 2)}</span><span>0</span></div>
        <ol className="bars" ref={plot}>
          {days.map((d, i) => (
            <li key={d.day} tabIndex={0} aria-label={`${label.format(new Date(d.day))}: ${n(d.tokens)} tokens in ${n(d.requests)} requests`}>
              <span className="mark" style={{ height: `${(d.tokens / top) * 100}%` }} />
              <span className="tip" aria-hidden><b>{n(d.tokens)} tokens</b>{n(d.requests)} requests, {label.format(new Date(d.day))}</span>
              <span className="tick" aria-hidden>{(days.length - 1 - i) % 3 === 0 ? label.format(new Date(d.day)) : ""}</span>
            </li>
          ))}
        </ol>
      </div>
      <details className="data">
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th>Day</th><th className="num">Tokens</th><th className="num">Requests</th></tr></thead>
          <tbody>{days.map((d) => <tr key={d.day}><td>{label.format(new Date(d.day))}</td><td className="num">{n(d.tokens)}</td><td className="num">{n(d.requests)}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}
