// Rebuilds lib/models.json: every open model in the Ollama library that its licence lets us charge for.
// Size, licence and architecture come from the model files, not from marketing pages.
//   npm run catalog
import { writeFileSync } from "node:fs";

const REGISTRY = "https://registry.ollama.ai/v2/library";
const HF = "https://huggingface.co";
const UNITS = { K: 1e-3, M: 1, B: 1e3, T: 1e6 };
const round = (n, digits = 3) => Number(n.toPrecision(digits));

async function get(url, init) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch((error) => ({ status: 0, error }));
    if (res.ok || res.status === 404 || res.status === 401) return res;
    if (attempt === 4) throw new Error(`${url}: ${res.status || res.error}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

// ---- Licences, read in December 2026. First match wins, so the strict ones come first.
// A string means we may host the model and charge for it. `no` says why not. Anything unrecognised is left out.
const no = (why) => ({ why });
const LICENCES = [
  [/mistral (5 )?ecosystem open-weight|qwen community license/i, no("an API business needs a separate deal with the maker")],
  [/minimax community|commercial use is also allowed after filling out|glm-4-9b/i, no("the maker must be notified before commercial use")],
  [/software and model evaluation license/i, no("for evaluation only")],
  [/lfm open license/i, "LFM Open"], // free below $10M yearly revenue
  [/kimi k3(\.1-pro)? license/i, "Kimi K3"], // free below $20M yearly revenue
  [/amazon ergo open-weights license/i, "Amazon Ergo"], // free below $20M yearly revenue
  [/tencent hy license/i, "Tencent Hy"], // free below $50M yearly revenue
  [/glm-5\.\d license/i, "GLM"], // free below $1B yearly revenue
  [/our only modification part is that[\s\S]*kimi k2/i, "Modified MIT"], // show the model's name above $20M monthly revenue
  [/non-?commercial|^cc-by-nc|research license|solely for research|personal use/i, no("commercial use is forbidden")],
  [/llama[\s\d.]*community licen[sc]e|^llama\d/i, "Llama Community"],
  [/gemma terms of use|^gemma$/i, "Gemma Terms"],
  [/deepseek license agreement|^deepseek$/i, "DeepSeek"],
  [/bigcode[ -]open ?rail-m/i, "BigCode RAIL-M"],
  [/tongyi qianwen license agreement/i, "Tongyi Qianwen"],
  [/nvidia (nemotron )?open model|nvidia-open-model/i, "NVIDIA Open Model"],
  [/openmdw/i, "OpenMDW"],
  // A changed MIT or Apache licence must never pass as the real one.
  [/monthly active|revenue|model as a service|modified (version of the )?(mit|apache)|modified-mit/i, no("unusual licence, needs a person to read it")],
  [/apache license|apache-2\.0/i, "Apache 2.0"],
  [/\bMIT License\b|permission is hereby granted, free of charge|^mit\b/i, "MIT"],
  [/bsd[ -]3|redistribution and use in source and binary forms/i, "BSD 3-Clause"],
  [/^cc-by-sa-4\.0$|attribution-sharealike 4\.0/i, "CC BY-SA 4.0"],
  [/^cc-by-4\.0$|creative commons attribution 4\.0/i, "CC BY 4.0"],
];
export const licenceOf = (text) => LICENCES.find(([pattern]) => pattern.test(text))?.[1];
/** One verdict for a model that ships several documents: any "no" wins, then the first one we know. */
const verdict = (texts) => {
  const all = texts.map(licenceOf).filter(Boolean);
  return all.find((l) => l.why) ?? all[0];
};

// ---- The start of a GGUF file holds the architecture.
export function readGguf(buf) {
  const out = {};
  let at = 24;
  const u64 = () => Number(buf.readBigUInt64LE((at += 8) - 8));
  const str = () => { const n = u64(); if (at + n > buf.length) throw new RangeError(); return buf.toString("utf8", at, (at += n)); };
  const SCALARS = { 0: ["readUInt8", 1], 1: ["readInt8", 1], 2: ["readUInt16LE", 2], 3: ["readInt16LE", 2], 4: ["readUInt32LE", 4], 5: ["readInt32LE", 4], 6: ["readFloatLE", 4], 7: ["readUInt8", 1], 10: ["readBigUInt64LE", 8], 11: ["readBigInt64LE", 8], 12: ["readDoubleLE", 8] };
  const value = (type) => {
    if (type === 8) return str();
    if (type === 9) { const inner = buf.readUInt32LE((at += 4) - 4), n = u64(); return Array.from({ length: n }, () => value(inner)); }
    const [read, size] = SCALARS[type];
    return Number(buf[read]((at += size) - size));
  };
  try {
    for (let left = Number(buf.readBigUInt64LE(16)); left > 0; left--) {
      const key = str();
      out[key.replace(/^(?!general|tokenizer)[^.]+\./, "")] = value(buf.readUInt32LE((at += 4) - 4));
    }
  } catch { /* the part we downloaded ran out; the architecture comes before the vocabulary */ }
  return out;
}

/** Parameters used per token, in millions. A mixture-of-experts model only runs a few of its experts. */
export function activeParams(total, { layers, dense = 0, experts, used, hidden, expertHidden }) {
  if (!experts || !used || !hidden || !expertHidden) return total;
  const idle = ((layers - dense) * (experts - used) * 3 * hidden * expertHidden) / 1e6;
  return idle > 0 && idle < total ? total - idle : total;
}

async function fromOllama(id, family, tag) {
  const res = await get(`${REGISTRY}/${family.name}/manifests/${tag}`);
  if (!res.ok) return null;
  const manifest = await res.json();
  const of = (type) => manifest.layers.filter((l) => l.mediaType === `application/vnd.ollama.image.${type}`);
  const blob = (layer, init) => get(`${REGISTRY}/${family.name}/blobs/${layer.digest}`, init);
  const [weights] = of("model");
  if (!weights) return null;
  const config = await (await blob(manifest.config)).json();
  const licence = verdict(await Promise.all(of("license").map(async (l) => (await blob(l)).text()))) ?? (repoFor(id, family) && (await repoLicence(repoFor(id, family))));
  const g = readGguf(Buffer.from(await (await blob(weights, { headers: { range: "bytes=0-262143" } })).arrayBuffer()));
  const [, n, unit] = config.model_type?.match(/([\d.]+)\s*([KMBT])/) ?? [];
  const params = n ? n * UNITS[unit] : 0;
  const first = (v) => (Array.isArray(v) ? Math.max(...v) : v);
  return {
    params,
    active: activeParams(params, { layers: g.block_count, dense: g.leading_dense_block_count, experts: g.expert_count, used: g.expert_used_count, hidden: g.embedding_length, expertHidden: first(g.expert_feed_forward_length ?? g.feed_forward_length) }),
    gb: [...of("model"), ...of("projector")].reduce((sum, l) => sum + l.size, 0) / 1e9,
    licence,
    context: g.context_length,
  };
}

// Where the maker publishes the model. Needed when Ollama has no weights to hand out, because the
// model is too big, or has no licence file.
const REPOS = {
  "beam": "reflection/Beam-1.0-501B-A23B-NVFP4", "clef": "Cloudflare/clef", "clef-2": "Cloudflare/clef-2", "clef-flash": "Cloudflare/clef-flash",
  "deepseek-v4-pro": "deepseek-ai/DeepSeek-V4-Pro-0813", "deepseek-v4.1-flash": "deepseek-ai/DeepSeek-V4.1-Flash-1214",
  "codellama": "codellama/CodeLlama-70b-Instruct-hf", "deepseek-llm": "deepseek-ai/deepseek-llm-67b-chat", "devstral-2": "mistralai/Devstral-2-123B-Instruct-2512", "devstral-small-2": "mistralai/Devstral-Small-2-24B-Instruct-2512",
  "embeddinggemma-2": "google/embeddinggemma-2", "ergo": "Amazon-FMR/Ergo",
  "falcon": "tiiuae/falcon-40b-instruct", "glm-ocr": "zai-org/GLM-OCR", "glm-5.2": "zai-org/GLM-5.2-FP8", "glm-5.3": "zai-org/GLM-5.3", "glm-5.3-flash": "zai-org/GLM-5.3-Flash", "glm-5.4": "zai-org/GLM-5.4",
  "hy4": "tencent/Hy4", "inkling-2-small": "thinkingmachines/Inkling-2-Small",
  "kimi-k2.6": "moonshotai/Kimi-K2.6", "kimi-k2.7-code": "moonshotai/Kimi-K2.7-Code", "kimi-k3": "moonshotai/Kimi-K3", "kimi-k3.1-pro": "moonshotai/Kimi-K3.1-Pro",
  "mimo-v2.6-flash": "XiaomiMiMo/MiMo-V2.6-Flash-RL", "mimo-v2.6-pro": "XiaomiMiMo/MiMo-V2.6-Pro-RL",
  "minimax-m3": "MiniMaxAI/MiniMax-M3", "minimax-m3.1-flash": "MiniMaxAI/MiniMax-M3.1-Flash",
  "minicpm-v4.5": "openbmb/MiniCPM-V-4_5", "minicpm-v4.6": "openbmb/MiniCPM-V-4.6",
  "mistral-large-4": "mistralai/Mistral-Large-4-1T-A52B", "mistral-medium-3.5": "mistralai/Mistral-Medium-3.5-128B",
  "mistral-openorca": "Open-Orca/Mistral-7B-OpenOrca", "mistral-small3.1": "mistralai/Mistral-Small-3.1-24B-Instruct-2503", "mistrallite": "amazon/MistralLite",
  "molmo3:4b": "allenai/Molmo3-4B", "molmo3:8b": "allenai/Molmo3-8B", "molmoweb2": "allenai/molmoweb2_4B", "muse-glimmer": "meta-models/Muse-Glimmer-30B", "muse-spark-open": "meta-models/Muse-Spark-Open-816B-A42B-NVFP4",
  "nemotron-3-ultra": "nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-NVFP4", "nemotron-3.5-super": "nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16",
  "neural-chat": "Intel/neural-chat-7b-v3-1", "nomic-embed-text-v2-moe": "nomic-ai/nomic-embed-text-v2-moe", "openhermes": "teknium/OpenHermes-2.5-Mistral-7B", "ornith-1.5": "ornith-ai/Ornith-1.5-9B-GGUF",
  "pplx-decider-flash": "perplexity-ai/pplx-decider-flash-v1.3", "pplx-decider": "perplexity-ai/pplx-decider-v1.3", "qwen3-embedding": "Qwen/Qwen3-Embedding-8B", "qwen3.8-flash-next": "Qwen/Qwen3.8-Flash-Next",
  "sailor2": "sail/Sailor2-20B-Chat", "snowflake-arctic-embed2": "Snowflake/snowflake-arctic-embed-l-v2.0", "starcoder": "bigcode/starcoder", "tinyllama": "TinyLlama/TinyLlama-1.1B-Chat-v1.0", "vicuna:7b": "lmsys/vicuna-7b-v1.5", "vicuna:13b": "lmsys/vicuna-13b-v1.5",
};
const repoFor = (id, family) => REPOS[id] ?? REPOS[family.name];

// Billions of parameters used per token, as stated by the maker. Newer designs carry lookup tables
// and shared experts that activeParams() can't tell apart from the rest.
const ACTIVE = {
  "clef-2": 3, "deepseek-v4-pro": 49, "deepseek-v4.1-flash": 16, "ergo": 55, "glm-5.2": 40, "glm-5.3": 40, "glm-5.3-flash": 18, "glm-5.4": 40, "hy4": 49,
  "inkling-2-small": 17, "kimi-k2.6": 32, "kimi-k2.7-code": 32, "kimi-k3": 104, "kimi-k3.1-pro": 104, "mimo-v2.6-flash": 15, "mimo-v2.6-pro": 42, "qwen4": 3,
};

const card = async (repo) => (await get(`${HF}/api/models/${repo}?expand[]=safetensors&expand[]=cardData`)).json();
/** Plain licences are named on the card. For anything else, read the licence itself. */
async function repoLicence(repo) {
  const { license, license_name = "" } = (await card(repo)).cardData ?? {};
  if (license && license !== "other") return licenceOf(license);
  for (const file of ["LICENSE", "LICENSE.md", "LICENSE.txt"]) {
    const res = await get(`${HF}/${repo}/raw/main/${file}`);
    if (res.ok) return licenceOf(await res.text());
  }
  return licenceOf(license_name);
}

async function fromHuggingFace(repo) {
  const [{ safetensors }, licence, raw] = await Promise.all([card(repo), repoLicence(repo), get(`${HF}/${repo}/raw/main/config.json`)]);
  if (!safetensors?.total) return { licence, params: 0 };
  const all = raw.ok ? await raw.json() : {};
  const c = { ...all, ...all.text_config };
  const params = safetensors.total / 1e6;
  const stated = repo.match(/-A([\d.]+)B/)?.[1]; // e.g. 501B-A23B
  return {
    params,
    active: stated ? stated * 1e3 : activeParams(params, { layers: c.num_hidden_layers, dense: c.first_k_dense_replace, experts: c.n_routed_experts ?? c.num_local_experts ?? c.num_experts, used: c.num_experts_per_tok, hidden: c.hidden_size, expertHidden: c.moe_intermediate_size ?? c.intermediate_size }),
    gb: safetensors.totalFileSize / 1e9,
    licence,
    context: c.max_position_embeddings,
    repo,
  };
}

async function library() {
  const page = await (await get("https://ollama.com/library")).text();
  const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&quot;|&#34;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  return page.split(/<li\b/).slice(1).flatMap((item) => {
    const name = item.match(/href="\/library\/([^"/:]+)"/)?.[1];
    if (!name) return [];
    const words = item.split(/<\/?(?:span|p|h2|div)[^>]*>/).map(clean).filter(Boolean);
    const has = (w) => words.includes(w);
    return [{
      name,
      about: clean(item.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""),
      tags: words.filter((w) => /^(e|\d+x)?\d[\d.]*[mbt]$/.test(w)),
      tools: has("tools"), thinks: has("thinking"), vision: has("vision"), kind: has("embedding") ? "embedding" : has("decision") ? "decision" : "chat",
    }];
  });
}

async function pool(jobs, size = 16) {
  const results = [];
  await Promise.all(Array.from({ length: size }, async () => { for (let job; (job = jobs.shift()); ) results.push(await job()); }));
  return results;
}

if (import.meta.main ?? process.argv[1]?.endsWith("catalog.mjs")) {
  const families = await library();
  const models = [], skipped = [];
  await pool(families.flatMap((family) => (family.tags.length ? family.tags : ["latest"]).map((tag) => async () => {
    const id = tag === "latest" ? family.name : `${family.name}:${tag}`;
    const found = (await fromOllama(id, family, tag)) ?? (repoFor(id, family) ? await fromHuggingFace(repoFor(id, family)) : null);
    const why = !found ? "weights not published" : !found.licence ? "no licence we recognise" : found.licence.why ?? (found.params ? null : "size not published");
    if (why) return skipped.push({ id, why });
    models.push({
      id, family: family.name, about: family.about, kind: family.kind,
      params: round(found.params), active: ACTIVE[family.name] ? ACTIVE[family.name] * 1e3 : round(found.active), gb: round(found.gb), licence: found.licence,
      ...(found.context && { context: found.context }), ...(family.tools && { tools: true }), ...(family.thinks && { thinks: true }), ...(family.vision && { vision: true }), ...(found.repo && { repo: found.repo }),
    });
  })));
  const byId = (a, b) => a.id.localeCompare(b.id, "en", { numeric: true });
  models.sort(byId); skipped.sort(byId);
  writeFileSync(new URL("../lib/models.json", import.meta.url), `[\n${models.map((m) => `  ${JSON.stringify(m)}`).join(",\n")}\n]\n`);
  console.log(`${families.length} families, ${models.length} models we can serve, ${skipped.length} left out`);
  for (const why of new Set(skipped.map((s) => s.why))) console.log(`\n${why}: ${skipped.filter((s) => s.why === why).map((s) => s.id).join(", ")}`);
}
