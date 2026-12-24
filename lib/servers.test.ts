import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

/** A model server that has the given models and answers every call with its own name. */
async function fake(name: string, models: string[]) {
  const server = createServer((req, res) => res.end(JSON.stringify(req.url === "/v1/models" ? { data: models.map((id) => ({ id })) } : { from: name })));
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, stop: () => (server.closeAllConnections(), server.close()) };
}

test("a farm: calls reach a server that has the model, and survive one going down", async () => {
  const a = await fake("a", ["small:latest", "both"]);
  const b = await fake("b", ["big", "both"]);
  process.env.MODEL_SERVER_URL = `${a.url}, ${b.url}/, http://127.0.0.1:1`; // the last one was never up
  const { callServer, liveModels } = await import("./servers.ts");
  const call = async (model: string) => {
    const res = await callServer(model, "/v1/chat/completions", {}, AbortSignal.timeout(5000));
    return typeof res === "string" ? res : (await res.json()).from;
  };

  assert.deepEqual([...(await liveModels())].sort(), ["big", "both", "small"]);
  assert.equal(await call("small"), "a");
  assert.equal(await call("big"), "b");
  assert.equal(await call("missing"), "not_loaded");

  b.stop(); // still listed for a few seconds, so the call has to move on by itself
  for (let i = 0; i < 12; i++) assert.equal(await call("both"), "a");
  assert.equal(await call("big"), "unreachable");
  a.stop();
});
