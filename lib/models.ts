import "server-only";
import list from "./models.json"; // written by scripts/catalog.mjs
import { priceOf } from "./pricing";

export type Model = {
  id: string;
  family: string;
  about: string;
  kind: "chat" | "embedding" | "decision";
  params: number; // millions
  active: number; // millions used per token
  gb: number; // download size
  licence: string;
  context?: number;
  tools?: boolean;
  thinks?: boolean;
  vision?: boolean;
  repo?: string; // Hugging Face weights, for models Ollama can't download
};

export const MODELS = (list as Model[]).map((m) => ({ ...m, price: priceOf(m) }));
