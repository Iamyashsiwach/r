import Link from "next/link";
import { Code } from "@/components/code";
import { LiveStatus } from "@/components/live-status";
import { Machine } from "@/components/machine";
import { LIMITS, MODELS, NAME } from "@/lib/catalog";
import { apiSnippets, mcpSnippets, SITE } from "@/lib/snippets";
import { TOOLS } from "@/lib/tools";
import { Motion } from "./motion";
import "./landing.css";

const LAYERS = [
  { title: "Your request", body: `Any OpenAI client works. Point it at ${NAME} and send the JSON you already send.` },
  { title: "The gateway", body: `It checks your key, holds everyone to ${LIMITS.perMinute} requests a minute and counts tokens. It never stores your prompt.` },
  { title: "The models", body: "Five open models share the machine. The heat you see is them working." },
  { title: "The machine", body: "The memory, the fans and the power bill stay with us. Answers stream back as they're written." },
];

const size = (millions: number) => (millions >= 1000 ? `${(millions / 1000).toFixed(1)}B` : `${millions}M`);

export default function Home() {
  return (
    <Motion>
      <header className="bar">
        <Link href="/" className="brand">{NAME}</Link>
        <nav aria-label="Sections">
          <a href="#models">Models</a>
          <a href="#api">API</a>
          <a href="#mcp">MCP</a>
        </nav>
        <Link href="/console" className="button small">Console</Link>
      </header>

      <main>
        <section className="story">
          <div className="stage">
            <div className="hero">
              <h1>Open models.<br />Our machine.</h1>
              <p>{NAME} runs open-source models and gives you an API to call them. If your laptop can send a request, it can use them.</p>
              <div className="actions">
                <Link href="/login?new" className="button">Get an API key</Link>
                <a href="#models" className="button quiet">See the models</a>
              </div>
            </div>
            <div className="object"><div className="lift"><Machine /></div></div>
            <ol className="layers">
              {LAYERS.map(({ title, body }) => (
                <li key={title}><h2>{title}</h2><p>{body}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section id="models" className="models">
          <h2>Small enough to share. Good enough to use.</h2>
          <p className="muted lead">Each square is drawn to scale by parameter count. All five are Apache 2.0, so you can build a business on them.</p>
          <ul>
            {MODELS.map((m) => (
              <li key={m.id}>
                <span className="plot"><i className="chip" style={{ "--size": Math.sqrt(m.params / MODELS[0].params) } as React.CSSProperties} /></span>
                <div>
                  <h3>{m.name}</h3>
                  <p className="muted">{m.goodFor}</p>
                </div>
                <dl>
                  <div><dt>Size</dt><dd>{size(m.params)}</dd></div>
                  <div><dt>Made by</dt><dd>{m.maker}</dd></div>
                  <div><dt>Tool calling</dt><dd>{m.tools ? "Yes" : "No"}</dd></div>
                  <div><dt>Status</dt><dd><LiveStatus id={m.id} /></dd></div>
                </dl>
              </li>
            ))}
          </ul>
        </section>

        <section id="api" className="split api">
          <div>
            <h2>Keep your code. Change the address.</h2>
            <p className="muted lead">The API speaks the same language as OpenAI&rsquo;s, so existing SDKs, frameworks and tools work once you swap the highlighted lines.</p>
          </div>
          <Code tabs={apiSnippets(SITE, "hth_your_key")} />
        </section>

        <section id="mcp" className="dark mcp">
          <div className="split">
            <div>
              <h2>Lend your agent more models.</h2>
              <p className="muted lead">{NAME} is also an MCP server. Add it to Claude Code, Cursor or any other MCP client, and your agent can hand work to open models by itself.</p>
            </div>
            <Code tabs={mcpSnippets(SITE, "hth_your_key")} />
          </div>
          <div className="wired">
            <svg viewBox="0 0 48 100" preserveAspectRatio="none" aria-hidden>
              {TOOLS.map((t, i) => {
                const y = ((i + 0.5) / TOOLS.length) * 100;
                return <path key={t.name} d={`M2 0 V${y - 4} Q2 ${y} 14 ${y} H48`} vectorEffect="non-scaling-stroke" />;
              })}
            </svg>
            <ul>
              {TOOLS.map((t) => (
                <li key={t.name}><code>{t.name}</code><p className="muted">{t.description}</p></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="specs">
          <h2>Tech specs</h2>
          <dl>
            <div><dt>Endpoints</dt><dd>Chat completions with streaming and tool calling, embeddings, model list, MCP over HTTP</dd></div>
            <div><dt>Rate limit</dt><dd>{LIMITS.perMinute} requests a minute per account</dd></div>
            <div><dt>Daily allowance</dt><dd>{LIMITS.dailyTokens.toLocaleString("en")} tokens, input and output together</dd></div>
            <div><dt>Longest answer</dt><dd>{LIMITS.maxOutputTokens.toLocaleString("en")} tokens</dd></div>
            <div><dt>What we store</dt><dd>Model, token counts and timing for each request. Never the prompt or the answer.</dd></div>
            <div><dt>Your keys</dt><dd>Shown once, then kept only as a hash. Revoking one takes effect on the next request.</dd></div>
          </dl>
        </section>

        <section className="close">
          <h2>Your laptop can stay cool.</h2>
          <Link href="/login?new" className="button">Get an API key</Link>
        </section>
      </main>
    </Motion>
  );
}
