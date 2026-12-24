// Runs models on this computer and measures them.
// npm run local                       the five starter models
// npm run local gpt-oss:20b qwen4     any others from the catalogue, by id
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { freemem, platform, totalmem } from "node:os";

const catalogue = JSON.parse(readFileSync(new URL("../lib/models.json", import.meta.url), "utf8"));
const STARTERS = ["qwen3.5:2b", "granite4:1b", "qwen3.5:0.8b", "smollm2:360m", "nomic-embed-text"]; // as in lib/catalog.ts
const server = (process.env.MODEL_SERVER_URL ?? "http://localhost:11434").split(",")[0];
const GB = 1e9;

const has = (command) => { try { execFileSync(command, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } };
const answers = () => fetch(`${server}/api/version`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
const post = (path, body) => fetch(`${server}${path}`, { method: "POST", body: JSON.stringify(body) });
const stop = (message) => { console.error(message); process.exit(1); };

/** Memory a model can use. On a PC with an NVIDIA card that's the card's; on a Mac and everywhere else it's shared. */
function memory() {
  try {
    const cards = execFileSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n");
    const total = cards.reduce((sum, line) => sum + Number(line.split(",").at(-1)), 0) * 1024 ** 2;
    return { bytes: total, label: `${cards.map((line) => line.split(",")[0]).join(" + ")}, ${(total / GB).toFixed(0)} GB` };
  } catch {
    // Leaves a quarter for the system and your other programs.
    return { bytes: totalmem() * 0.75, label: `${(totalmem() / GB).toFixed(0)} GB of memory, ${(freemem() / GB).toFixed(0)} GB free, no NVIDIA card found` };
  }
}

// 1. A model server. Ollama itself is best: inside Docker on a Mac it can't use the GPU.
if (!(await answers())) {
  if (has("ollama")) {
    console.log("Starting Ollama");
    spawn("ollama", ["serve"], { detached: true, stdio: "ignore" }).unref();
  } else if (has("docker")) {
    if (platform() === "darwin") console.log("Tip: Docker can't use this Mac's GPU. Install Ollama from https://ollama.com/download for much faster answers.");
    console.log("Starting Ollama in Docker");
    try { execFileSync("docker", ["compose", "up", "-d"], { stdio: "inherit", cwd: new URL("..", import.meta.url) }); } catch { stop("Docker couldn't start Ollama. Is Docker running?"); }
  } else stop("Install Ollama from https://ollama.com/download, then run this again.");
  for (let i = 0; i < 60 && !(await answers()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await answers())) stop(`Nothing answers at ${server}.`);
}

// 2. What fits.
const { bytes, label } = memory();
const fits = (m) => !m.repo && m.gb * GB * 1.2 <= bytes; // `repo` models have no Ollama download
console.log(`This computer: ${label}`);
console.log(`${catalogue.filter(fits).length} of the ${catalogue.length} models in the catalogue fit on it.\n`);

const wanted = process.argv.slice(2);
const results = [];
for (const id of wanted.length ? wanted : STARTERS) {
  const model = catalogue.find((m) => m.id === id);
  const skip = !model ? "not in the catalogue (see lib/models.json)" : model.repo ? `only runs on a GPU server, from huggingface.co/${model.repo}` : !fits(model) ? `needs about ${Math.ceil(model.gb * 1.2)} GB of memory` : null;
  if (skip) { results.push({ model: id, result: `Skipped: ${skip}` }); continue; }

  // 3. Download, unless it's already here: that way this also works offline. Ollama continues where it stopped.
  const pull = (await post("/api/show", { model: id })).ok ? null : await post("/api/pull", { model: id });
  let failed = !pull || pull.ok ? null : `HTTP ${pull.status}`, rest = "";
  const decoder = new TextDecoder();
  for await (const chunk of pull?.body ?? []) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const { completed, total, error } = JSON.parse(line);
      failed = error ?? failed;
      if (process.stdout.isTTY && total) process.stdout.write(`\r${id}  ${((100 * (completed ?? 0)) / total).toFixed(0).padStart(3)}% of ${(total / GB).toFixed(1)} GB   `);
    }
  }
  if (process.stdout.isTTY) process.stdout.write("\r\x1b[K");
  if (failed) { results.push({ model: id, result: `Download failed: ${failed}` }); continue; }

  // 4. Run it once and measure.
  const started = Date.now();
  const [path, body] = {
    chat: ["/api/generate", { model: id, prompt: "Explain in three sentences why the sky is blue.", stream: false, options: { num_predict: 120 }, ...(model.thinks && { think: false }) }],
    embedding: ["/v1/embeddings", { model: id, input: "The sky is blue." }],
    decision: ["/v1/systemone", { model: id, state: "The sky is blue.", questions: { sky: { type: "noul", instructions: "Is this about the sky?" } } }],
  }[model.kind];
  const answer = await (await post(path, body)).json().catch((error) => ({ error }));
  const speed = answer.eval_count / (answer.eval_duration / 1e9);
  results.push({
    model: id,
    result: answer.error ? `Failed: ${answer.error.message ?? answer.error}` : `Works, ${model.kind === "chat" ? `${speed.toFixed(0)} tokens a second` : `answered in ${((Date.now() - started) / 1000).toFixed(1)} s`}`,
  });
  console.log(`${id.padEnd(26)}${results.at(-1).result}`);
}

for (const { model, result } of results.filter((r) => !r.result.startsWith("Works") && !r.result.startsWith("Failed"))) console.log(`${model.padEnd(26)}${result}`);
const working = results.filter((r) => r.result.startsWith("Works")).length;
console.log(`\n${working} of ${results.length} models work.${working ? " Start the app with: aws amplifygen3 local run" : ""}`);
process.exit(working === results.length ? 0 : 1);
