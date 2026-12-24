"use client";
import { useState } from "react";

export function CopyButton({ text, className = "copy", label = "Copy" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}

/** Lines wrapped in «» are the ones that differ from a stock OpenAI setup. */
export function Code({ tabs }: { tabs: Record<string, string> }) {
  const names = Object.keys(tabs);
  const [open, setOpen] = useState(names[0]);
  return (
    <div className="code">
      <header role="tablist">
        {names.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={name === open} onClick={() => setOpen(name)}>{name}</button>
        ))}
        <CopyButton text={tabs[open].replace(/[«»]/g, "")} />
      </header>
      <pre tabIndex={0}><code>{tabs[open].split(/(«[^»]*»)/).map((part, i) => (part.startsWith("«") ? <mark key={i}>{part.slice(1, -1)}</mark> : part))}</code></pre>
    </div>
  );
}
