"use client";
import { animate, onScroll, spring, stagger } from "animejs";
import { useEffect, useRef } from "react";

/** Where each dollar a customer pays ends up. Bar lengths are to scale. */
export function Dollar({ parts }: { parts: { label: string; cents: number }[] }) {
  const chart = useRef<HTMLDListElement>(null);
  const longest = Math.max(...parts.map((p) => p.cents));

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const grow = animate(chart.current!.querySelectorAll("i"), {
      scaleX: [0, 1], delay: stagger(90), ease: spring({ bounce: 0, duration: 800 }),
      autoplay: onScroll({ target: chart.current!, enter: "85% top" }),
    });
    return () => void grow.revert();
  }, []);

  return (
    <dl className="dollar" ref={chart}>
      {parts.map(({ label, cents }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd><i style={{ width: `${(cents / longest) * 100}%` }} /><span>{cents}¢</span></dd>
        </div>
      ))}
    </dl>
  );
}
