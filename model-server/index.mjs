// The model server for AWS Lambda. It runs, and is billed, only while someone is asking.
// It checks the key, lists the models without loading any, and starts llama.cpp for the one asked for.
import { spawn } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";

// Lambda gives 3 GB of memory just under two processors. More threads than that is far slower.
const COMMON = ["--threads", "2", "--parallel", "1", "--port", "8090", "--log-verbosity", "1", "--no-ui", "--offline", "--jinja"];
const MODELS = {
  "qwen3.5:2b": ["-m", "/models/qwen-2b.gguf", "--mmproj", "/models/qwen-2b-eyes.gguf", "-c", "8192"],
  "qwen3.5:0.8b": ["-m", "/models/qwen-0.8b.gguf", "--mmproj", "/models/qwen-0.8b-eyes.gguf", "-c", "8192"],
  "nomic-embed-text": ["-m", "/models/nomic.gguf", "--embeddings", "-c", "2048", "-b", "2048", "-ub", "2048"],
};
const ENGINE = "http://127.0.0.1:8090";

if (!process.env.MODEL_SERVER_KEY) throw new Error("Set MODEL_SERVER_KEY: without it anyone could use this server.");
const digest = (text) => createHash("sha256").update(text).digest();
const KEY = digest(`Bearer ${process.env.MODEL_SERVER_KEY}`);

let engine; // stays loaded between calls, for as long as Lambda keeps this copy
async function start(model) {
  if (engine?.model === model && engine.process.exitCode === null) return;
  if (engine?.process.exitCode === null) {
    engine.process.kill("SIGKILL");
    await once(engine.process, "exit");
  }
  engine = { model, process: spawn("/engine/llama-server", [...COMMON, ...MODELS[model], "--alias", model], { stdio: ["ignore", "inherit", "inherit"] }) };
  while (!(await fetch(`${ENGINE}/health`).then((res) => res.ok, () => false))) {
    if (engine.process.exitCode !== null) throw new Error(`${model} stopped while loading`);
    await wait(50);
  }
}

export const handler = awslambda.streamifyResponse(async (event, out) => {
  const send = (statusCode, type = "application/json") => awslambda.HttpResponseStream.from(out, { statusCode, headers: { "content-type": type } });
  const reply = (status, body) => {
    const stream = send(status);
    stream.write(JSON.stringify(body)); // not in end(): Lambda sends the status with the first write only
    stream.end();
  };
  const fail = (status, message) => reply(status, { error: { message } });

  if (!timingSafeEqual(digest(event.headers.authorization ?? ""), KEY)) return fail(401, "Wrong key.");
  if (event.rawPath === "/v1/models") return reply(200, { object: "list", data: Object.keys(MODELS).map((id) => ({ id, object: "model" })) });
  if (!["/v1/chat/completions", "/v1/embeddings"].includes(event.rawPath)) return fail(404, "No such address.");

  try {
    const body = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
    const { model } = JSON.parse(body);
    if (!Object.hasOwn(MODELS, model)) return fail(404, `No model "${model}" here.`);
    await start(model);
    const res = await fetch(`${ENGINE}${event.rawPath}`, { method: "POST", headers: { "content-type": "application/json" }, body });
    await pipeline(Readable.fromWeb(res.body), send(res.status, res.headers.get("content-type")));
  } catch (error) {
    console.error(error);
    if (!out.writableEnded && !out.destroyed) fail(500, "The model server failed.");
  }
});
