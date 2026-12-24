// node --test lib/meter.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { meter, toBody, type Metered } from "./meter.ts";

const event = (data: object | "[DONE]") => `data: ${data === "[DONE]" ? data : JSON.stringify(data)}\n\n`;
const word = (content: string) => event({ choices: [{ delta: { content } }] });
const usage = event({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 2 } });
const bytes = (parts: string[]) => toBody(parts.map((p) => new TextEncoder().encode(p)));

function run(parts: string[] | ReadableStream<Uint8Array>, keepUsage = false) {
  const results: Metered[] = [];
  const stream = meter(Array.isArray(parts) ? bytes(parts) : parts, { keepUsage, done: async (r) => void results.push(r) });
  return { stream, results };
}
async function read(stream: AsyncIterable<Uint8Array>) {
  let out = "";
  for await (const chunk of stream) out += new TextDecoder().decode(chunk);
  return out;
}

test("counts a stream whose events and characters are split anywhere", async () => {
  const whole = new TextEncoder().encode(word("héllo") + word("🔥") + usage + event("[DONE]"));
  const one = toBody(Array.from(whole, (b) => Uint8Array.of(b)));
  const { stream, results } = run(one);
  assert.equal(await read(stream), word("héllo") + word("🔥") + event("[DONE]"), "usage event is hidden");
  assert.equal(results.length, 1);
  assert.equal(results[0].status, "ok");
  assert.deepEqual(results[0].usage, { prompt_tokens: 7, completion_tokens: 2 });
  assert.equal(results[0].pieces, 2);
});

test("keeps the usage event for clients that asked for it", async () => {
  assert.match(await read(run([word("a"), usage], true).stream), /prompt_tokens/);
});

test("a reader that leaves early is still counted, once", async () => {
  const { stream, results } = run([word("a"), word("b"), word("c"), usage]);
  await stream.next();
  await stream.next();
  await stream.return(undefined);
  assert.deepEqual(results.map((r) => [r.status, r.pieces]), [["cancelled", 2]]);
});

test("a broken upstream surfaces as an error, not a clean end", async () => {
  const broken = toBody((async function* () {
    yield new TextEncoder().encode(word("a"));
    throw new Error("model crashed");
  })());
  const { stream, results } = run(broken);
  await assert.rejects(read(stream), /model crashed/);
  assert.deepEqual(results.map((r) => r.status), ["error"]);
});
