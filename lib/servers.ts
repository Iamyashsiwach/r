// Where models run. One address is a laptop, a remote address is a rented server, several are a farm.
// Each can be anything that speaks the OpenAI format: Ollama, vLLM, llama.cpp.
const SERVERS = (process.env.MODEL_SERVER_URL ?? "http://localhost:11434").split(",").map((url) => url.trim().replace(/\/$/, ""));
const auth: Record<string, string> = process.env.MODEL_SERVER_KEY ? { authorization: `Bearer ${process.env.MODEL_SERVER_KEY}` } : {};

let known: { until: number; models: Promise<Map<string, string[]>> } | undefined;

/** Model id to the servers that have it. A server that doesn't answer is left out. */
function whoHasWhat() {
  if (known && Date.now() < known.until) return known.models;
  const models = (async () => {
    const map = new Map<string, string[]>();
    await Promise.all(SERVERS.map(async (server) => {
      try {
        const res = await fetch(`${server}/v1/models`, { headers: auth, signal: AbortSignal.timeout(15_000) /* a sleeping one needs a few seconds */, cache: "no-store" });
        for (const { id } of (await res.json()).data) {
          const name = id.replace(/:latest$/, "");
          map.set(name, [...(map.get(name) ?? []), server]);
        }
      } catch { /* down: the others carry on */ }
    }));
    return map;
  })();
  // Asking wakes a server that sleeps when unused, and that time is billed, so not more than once a minute.
  const entry = (known = { until: Date.now() + 60_000, models });
  models.then((map) => { if (!map.size) entry.until = Date.now() + 5000; });
  return models;
}

export const liveModels = async () => new Set((await whoHasWhat()).keys());

/** Sends a call to a server that has the model, moving on to the next if one is unreachable. */
export async function callServer(model: string, path: string, body: object, signal: AbortSignal): Promise<Response | "unreachable" | "not_loaded"> {
  const where = await whoHasWhat();
  if (!where.size) return "unreachable";
  const servers = where.get(model);
  if (!servers) return "not_loaded";
  // ponytail: picks at random. Send to the least busy server once a farm shows uneven queues.
  const first = Math.floor(Math.random() * servers.length);
  for (const server of [...servers.slice(first), ...servers.slice(0, first)]) {
    const res = await fetch(`${server}${path}`, { method: "POST", headers: { "content-type": "application/json", ...auth }, body: JSON.stringify(body), signal }).catch(() => null);
    if (res) return res;
    if (signal.aborted) break;
  }
  return "unreachable";
}
