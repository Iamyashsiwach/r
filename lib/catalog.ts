// Shared by server and browser. The full list of models is in models.ts, on the server only.
export const NAME = "Modelwell";

export const LIMITS = { perMinute: 60, dailyTokens: 200_000, maxOutputTokens: 2048, bodyBytes: 4 * 1024 * 1024 };

/** Everyone has this code already. Until the date (midnight UTC), it takes the whole bill off. */
export const PROMO = { code: "FIRST6", until: "2027-07-01" };

/** The five that `npm run local` starts with: small, quick on a laptop, all Apache 2.0. */
export const STARTERS = [
  { id: "qwen3.5:2b", name: "Qwen3.5 2B", maker: "Alibaba", goodFor: "Agents and longer answers" },
  { id: "granite4:1b", name: "Granite 4.0 1B", maker: "IBM", goodFor: "Structured output and business text" },
  { id: "qwen3.5:0.8b", name: "Qwen3.5 0.8B", maker: "Alibaba", goodFor: "Quick chat" },
  { id: "smollm2:360m", name: "SmolLM2 360M", maker: "Hugging Face", goodFor: "Short rewrites, as fast as it gets" },
  { id: "nomic-embed-text", name: "Nomic Embed", maker: "Nomic AI", goodFor: "Search and matching by meaning" },
];

export const AGENT_MODEL = "qwen3.5:2b";
export const nameOf = (id: string) => STARTERS.find((m) => m.id === id)?.name ?? id;
