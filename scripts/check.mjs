// Calls the running API and MCP server the way a customer would.
// MODELWELL_API_KEY=mdw_... node scripts/check.mjs [http://localhost:3000]
import assert from "node:assert/strict";
import OpenAI from "openai";

const site = process.argv[2] ?? "http://localhost:3000";
const apiKey = process.env.MODELWELL_API_KEY;
assert(apiKey, "Set MODELWELL_API_KEY. Create one at /console/keys.");
const client = new OpenAI({ baseURL: `${site}/v1`, apiKey, maxRetries: 0 });
const say = (content) => [{ role: "user", content }];

async function check(name, run) {
  const started = Date.now();
  await run();
  console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
}

let nextId = 1;
async function mcp(method, params = {}, key = apiKey) {
  const res = await fetch(`${site}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  const body = await res.text();
  const data = body.startsWith("{") ? body : body.split("\n").findLast((l) => l.startsWith("data: "))?.slice(6);
  return { status: res.status, ...JSON.parse(data) };
}
const tool = async (name, args = {}) => {
  const { result, error } = await mcp("tools/call", { name, arguments: args });
  assert(!error && !result.isError, JSON.stringify(error ?? result));
  return JSON.parse(result.content[0].text);
};

await check("lists the models that are running, and the whole catalogue with prices", async () => {
  const { data } = await client.models.list();
  assert(data.every((m) => m.live));
  for (const id of ["qwen3.5:2b", "qwen3.5:0.8b", "nomic-embed-text"]) assert(data.some((m) => m.id === id), `${id} isn't running`); // used below
  const all = (await (await fetch(`${site}/v1/models?all=1`)).json()).data;
  assert(all.length > 300 && all.every((m) => m.usd_per_million_tokens.input > 0 && m.licence));
});
await check("answers in one piece", async () => {
  const r = await client.chat.completions.create({ model: "qwen3.5:0.8b", messages: say("Say hello."), max_tokens: 20 });
  assert(r.choices[0].message.content && r.usage.completion_tokens > 0);
});
await check("streams", async () => {
  let text = "", chunks = 0;
  for await (const c of await client.chat.completions.create({ model: "qwen3.5:0.8b", messages: say("Count to five."), max_tokens: 40, temperature: 0, stream: true })) {
    text += c.choices[0].delta.content ?? ""; // throws if a usage-only event leaks through
    chunks++;
  }
  assert(text && chunks > 3);
});
await check("calls tools", async () => {
  const tools = [{ type: "function", function: { name: "get_weather", description: "Weather for a city", parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } } }];
  const r = await client.chat.completions.create({ model: "qwen3.5:2b", messages: say("What's the weather in Delhi?"), tools });
  assert.match(r.choices[0].message.tool_calls[0].function.arguments, /delhi/i);
});
await check("embeds", async () => {
  const { data } = await client.embeddings.create({ model: "nomic-embed-text", input: ["a", "b"], encoding_format: "float" });
  assert.equal(data.length, 2);
  assert.equal(data[0].embedding.length, 768);
});
await check("sees an image", async () => {
  const red = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsAtx/ZMZxgi+hcEKLNO+FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywKqxUDxqh7TUQAAAABJRU5ErkJggg==";
  const ask = (model, url) => client.chat.completions.create({ model, max_tokens: 30, temperature: 0, messages: [{ role: "user", content: [{ type: "text", text: "What colour is this image? One word." }, { type: "image_url", image_url: { url } }] }] });
  assert.match((await ask("qwen3.5:2b", red)).choices[0].message.content, /red/i);
  await assert.rejects(ask("granite4:1b", red), { status: 400, code: "no_vision" });
  await assert.rejects(ask("qwen3.5:2b", "http://169.254.169.254/latest/meta-data"), { status: 400 });
});
await check("refuses a bad key, an unknown model and a bad body", async () => {
  await assert.rejects(new OpenAI({ baseURL: `${site}/v1`, apiKey: "mdw_nope", maxRetries: 0 }).chat.completions.create({ model: "qwen3.5:0.8b", messages: say("x") }), { status: 401 });
  await assert.rejects(client.chat.completions.create({ model: "nope", messages: say("x") }), { status: 404 });
  await assert.rejects(client.chat.completions.create({ model: "kimi-k3", messages: say("x") }), { status: 503, code: "model_not_loaded" });
  await assert.rejects(client.chat.completions.create({ model: "qwen3.5:0.8b", messages: [] }), { status: 400 });
  assert.equal((await mcp("tools/list", {}, "mdw_nope").catch(() => ({ status: 401 }))).status, 401);
});
await check("MCP: handshake and tool list", async () => {
  const init = await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "0" } });
  assert.equal(init.result.serverInfo.name, "modelwell");
  assert.equal((await mcp("tools/list")).result.tools.length, 5);
});
await check("MCP: asks a model", async () => assert((await tool("ask_model", { model: "qwen3.5:0.8b", prompt: "Say hello.", max_tokens: 20 })).answer));
await check("MCP: ranks by meaning", async () => {
  const ranked = await tool("rank_passages", { query: "battery life", passages: ["Shipping takes three days.", "Runs for ten hours on one charge."] });
  assert.match(ranked[0].passage, /charge/);
});
await check("MCP: reports the usage this run added", async () => assert((await tool("get_usage")).tokens_used_today > 0));
