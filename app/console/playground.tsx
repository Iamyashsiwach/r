"use client";
import { animate, spring } from "animejs";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { nameOf } from "@/lib/catalog";
import type { AgentEvent } from "@/lib/agent";

type Call = { id: string; name: string; input: unknown; ok?: boolean; output?: unknown };
type Message = { role: "user" | "assistant"; content: string; calls?: Call[]; error?: string; stats?: string; running?: boolean };

const IDEAS = {
  agent: [
    "Ask granite4:1b to write a haiku about rain.",
    "Compare smollm2:360m and granite4:1b on writing a one-line slogan for a bike shop.",
    "Rank these by how close they are to \"battery life\": screen brightness, hours per charge, shipping time.",
    "How much of my daily allowance is left?",
  ],
  model: ["Explain what an API is to a ten-year-old.", "Write a polite email asking to move a meeting to Friday.", "Give me five names for a coffee shop."],
};

/** Yields each complete piece of a streamed response. */
async function* pieces(res: Response, separator: string) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split(separator);
    buffer = parts.pop()!;
    yield* parts.filter(Boolean);
  }
}

export function Playground({ models }: { models: string[] }) {
  const [target, setTarget] = useState("agent");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const abort = useRef<AbortController>(null);
  const log = useRef<HTMLDivElement>(null);
  const busy = messages.at(-1)?.running ?? false;
  const isAgent = target === "agent";

  // Follow the answer, unless the reader has scrolled up.
  const last = messages.at(-1);
  useEffect(() => {
    if (!last) return;
    const page = document.documentElement;
    if (page.scrollHeight - page.scrollTop - page.clientHeight < 220) page.scrollTop = page.scrollHeight;
  }, [last]);

  useEffect(() => {
    const newest = log.current?.lastElementChild?.previousElementSibling;
    if (!newest || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const entering = animate([newest, newest.nextElementSibling!], { opacity: [0, 1], translateY: [14, 0], ease: spring({ bounce: 0, duration: 450 }) });
    return () => void entering.complete();
  }, [messages.length]);

  const patch = (change: (m: Message) => Partial<Message>) => setMessages((all) => [...all.slice(0, -1), { ...all.at(-1)!, ...change(all.at(-1)!) }]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const history = [...messages.filter((m) => m.content && !m.error), { role: "user" as const, content }].slice(-20).map(({ role, content }) => ({ role, content }));
    setMessages((all) => [...all, { role: "user", content }, { role: "assistant", content: "", running: true }]);
    setDraft("");
    const { signal } = (abort.current = new AbortController());
    const started = performance.now();
    try {
      const res = await fetch(isAgent ? "/api/agent" : "/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(isAgent ? { messages: history } : { model: target, messages: history, stream: true, stream_options: { include_usage: true } }),
        signal,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "The request failed. Try again.");

      if (isAgent) {
        for await (const line of pieces(res, "\n")) {
          const event = JSON.parse(line) as AgentEvent;
          if (event.type === "text") patch((m) => ({ content: m.content + event.text }));
          else if (event.type === "tool") patch((m) => ({ calls: [...(m.calls ?? []), { id: event.id, name: event.name, input: event.input }] }));
          else if (event.type === "result") patch((m) => ({ calls: m.calls?.map((c) => (c.id === event.id ? { ...c, ok: event.ok, output: event.output } : c)) }));
          else throw new Error(event.message);
        }
      } else {
        let first = 0;
        for await (const event of pieces(res, "\n\n")) {
          if (!event.startsWith("data: {")) continue;
          const data = JSON.parse(event.slice(6));
          if (data.error) throw new Error(data.error.message);
          const delta = data.choices?.[0]?.delta?.content;
          if (delta) {
            first ||= performance.now();
            patch((m) => ({ content: m.content + delta }));
          }
          if (data.usage) {
            const { completion_tokens: tokens } = data.usage;
            const speed = tokens / Math.max(0.001, (performance.now() - first) / 1000);
            patch(() => ({ stats: `${tokens} tokens, first in ${((first - started) / 1000).toFixed(1)} s, then ${speed.toFixed(0)} a second` }));
          }
        }
      }
      patch((m) => ({ running: false, error: m.content || m.calls ? undefined : "The model returned an empty answer. Try rephrasing." }));
    } catch (error) {
      patch(() => (signal.aborted ? { running: false, stats: "Stopped" } : { running: false, error: (error as Error).message }));
    }
  }

  if (!models.length) {
    return (
      <main className="playground">
        <div className="empty">
          <h1>No models are running yet</h1>
          <p className="muted">Your account works, and any key you make now will keep working. The models will show up here as soon as they&apos;re online.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="playground">
      {messages.length === 0 ? (
        <div className="empty">
          <h1>{isAgent ? "Ask the agent" : `Talk to ${nameOf(target)}`}</h1>
          <p className="muted">
            {isAgent
              ? "It runs on Qwen3.5 2B and can call the other models for you, with the same tools the MCP server offers."
              : "You're calling the model directly, exactly as the API would."}
          </p>
          <ul>{IDEAS[isAgent ? "agent" : "model"].map((idea) => <li key={idea}><button onClick={() => send(idea)}>{idea}</button></li>)}</ul>
        </div>
      ) : (
        <div className="log" ref={log} role="log">
          {messages.map((m, i) =>
            m.role === "user" ? (
              <p key={i} className="ask">{m.content}</p>
            ) : (
              <article key={i} className="answer" data-running={m.running}>
                {m.calls?.map((call) => <ToolCall key={call.id} call={call} />)}
                {m.content && <Markdown disallowedElements={["img"]}>{m.content}</Markdown>}
                {m.running && !m.content && !m.calls?.some((c) => c.ok === undefined) && <p className="muted thinking">Working</p>}
                {m.error && <p className="error" role="alert">{m.error}</p>}
                {m.stats && <p className="stats muted">{m.stats}</p>}
              </article>
            ),
          )}
        </div>
      )}

      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <textarea
          aria-label="Message"
          placeholder={isAgent ? "Ask about models, or have it call one" : "Message the model"}
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
        />
        <div>
          <select aria-label="Who answers" value={target} disabled={busy} onChange={(e) => { setTarget(e.target.value); setMessages([]); }}>
            <option value="agent">Agent, with tools</option>
            <optgroup label="Straight to a model">{models.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</optgroup>
          </select>
          {messages.length > 0 && !busy && <button type="button" className="button quiet small" onClick={() => setMessages([])}>Clear</button>}
          {busy ? (
            <button type="button" className="button small" onClick={() => abort.current?.abort()}>Stop</button>
          ) : (
            <button className="button small" disabled={!draft.trim()}>Send</button>
          )}
        </div>
      </form>
    </main>
  );
}

const TOOL_LABELS: Record<string, [doing: string, done: string]> = {
  list_models: ["Looking up models", "Looked up models"],
  ask_model: ["Asking a model", "Asked a model"],
  compare_models: ["Comparing models", "Compared models"],
  rank_passages: ["Ranking by meaning", "Ranked by meaning"],
  get_usage: ["Checking your usage", "Checked your usage"],
};

function ToolCall({ call }: { call: Call }) {
  const running = call.ok === undefined;
  const [doing, done] = TOOL_LABELS[call.name] ?? [call.name, call.name];
  let output: unknown = call.output;
  try { output = JSON.parse(String(call.output)); } catch { /* an error message, shown as is */ }

  return (
    <details className="call" data-running={running} open={call.name === "compare_models" && call.ok}>
      <summary>{running ? doing : call.ok ? done : `${doing} failed`} <code>{call.name}</code></summary>
      {call.name === "compare_models" && call.ok && Array.isArray(output) ? <Comparison results={output} /> : <pre tabIndex={0}>{JSON.stringify(running ? call.input : output, null, 2)}</pre>}
    </details>
  );
}

function Comparison({ results }: { results: { model: string; answer: string; seconds: number; output_tokens: number }[] }) {
  return (
    <ul className="comparison">
      {results.map((r) => (
        <li key={r.model}>
          <h3>{nameOf(r.model)}</h3>
          <p>{r.answer}</p>
          <p className="stats muted">{r.output_tokens} tokens in {r.seconds.toFixed(1)} s</p>
        </li>
      ))}
    </ul>
  );
}
