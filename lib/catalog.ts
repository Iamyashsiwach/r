// Shared by server and browser. Adding a model: add it here and to `pull` in compose.yaml.
export const NAME = "Hearth";

export const LIMITS = { perMinute: 60, dailyTokens: 200_000, maxOutputTokens: 2048, bodyBytes: 256 * 1024 };

export type Model = {
  id: string;
  name: string;
  maker: string;
  kind: "chat" | "embedding";
  params: number; // millions
  tools: boolean;
  thinks?: boolean;
  goodFor: string;
};

// Every model is Apache-2.0, so serving it to other people is allowed.
export const MODELS: Model[] = [
  { id: "qwen3.5:2b", name: "Qwen3.5 2B", maker: "Alibaba", kind: "chat", params: 1882, tools: true, thinks: true, goodFor: "Agents, tool calling and longer answers" },
  { id: "granite4:1b", name: "Granite 4.0 1B", maker: "IBM", kind: "chat", params: 1462, tools: true, goodFor: "Structured output and business text" },
  { id: "qwen3.5:0.8b", name: "Qwen3.5 0.8B", maker: "Alibaba", kind: "chat", params: 752, tools: true, thinks: true, goodFor: "Quick chat with tool calling" },
  { id: "smollm2:360m", name: "SmolLM2 360M", maker: "Hugging Face", kind: "chat", params: 362, tools: false, goodFor: "Short rewrites, as fast as it gets" },
  { id: "nomic-embed-text", name: "Nomic Embed", maker: "Nomic AI", kind: "embedding", params: 137, tools: false, goodFor: "Search and matching by meaning" },
];

export const AGENT_MODEL = "qwen3.5:2b";
export const CHAT_MODELS = MODELS.filter((m) => m.kind === "chat");
