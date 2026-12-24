import "server-only";
import { z } from "zod";
import { LIMITS, nameOf } from "./catalog";
import { usageByDay, type Caller } from "./db";
import { chat, embed } from "./gateway";
import { MODELS } from "./models";
import { liveModels } from "./servers";

/** The one list of tools. The MCP server and the console agent both serve exactly these. */
export type Context = { caller: Caller; ownerId: string; signal?: AbortSignal };
export type Tool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  description: string;
  input: S;
  run: (input: z.infer<S>, context: Context) => Promise<unknown>;
};
const define = <S extends z.ZodObject>(tool: Tool<S>) => tool as unknown as Tool;

const chatModel = z.string().describe("Id of a live chat model, from list_models");

async function ask({ caller, signal }: Context, model: string, prompt: string, system?: string, max_tokens?: number) {
  const started = Date.now();
  const messages = [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: prompt }];
  const answer = await (await chat(caller, { model, messages, max_tokens }, signal)).json();
  return {
    model,
    answer: answer.choices[0].message.content as string,
    seconds: (Date.now() - started) / 1000,
    output_tokens: answer.usage.completion_tokens as number,
  };
}

function cosine(a: number[], b: number[]) {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  return dot / Math.sqrt(aa * bb);
}

export const TOOLS: Tool[] = [
  define({
    name: "list_models",
    description: "List the models running right now (chat, embedding and decision models), with size, abilities and price. Give a search word to look through the whole catalogue instead.",
    input: z.object({ search: z.string().optional().describe("For example: llama, coding, vision") }),
    run: async ({ search }) => {
      const live = await liveModels();
      const word = search?.toLowerCase();
      return MODELS.filter((m) => (word ? `${m.id} ${m.about}`.toLowerCase().includes(word) || (word === "vision" && m.vision) : live.has(m.id)))
        .slice(0, 25) // enough to choose from without flooding a small model's memory
        .map((m) => ({ id: m.id, name: nameOf(m.id), kind: m.kind, million_parameters: m.params, supports_tool_calling: m.tools ?? false, usd_per_million_tokens: m.price, about: m.about, live: live.has(m.id) }));
    },
  }),
  define({
    name: "ask_model",
    description: "Send one prompt to one open model and return its answer.",
    input: z.object({
      model: chatModel,
      prompt: z.string().min(1),
      system: z.string().optional().describe("Optional instructions for the model"),
      max_tokens: z.int().positive().max(LIMITS.maxOutputTokens).optional(),
    }),
    run: (input, context) => ask(context, input.model, input.prompt, input.system, input.max_tokens),
  }),
  define({
    name: "compare_models",
    description: "Send the same prompt to two or more open models and return each answer with its speed, to help pick one.",
    input: z.object({ prompt: z.string().min(1), models: z.array(chatModel).min(2).max(5) }),
    run: async (input, context) => {
      const results = [];
      // One at a time: they share one machine, so running them together would skew the timings.
      for (const model of new Set(input.models)) results.push(await ask(context, model, input.prompt, undefined, 256));
      return results;
    },
  }),
  define({
    name: "rank_passages",
    description: "Rank passages by how close their meaning is to a query, best first. Use it to search text.",
    input: z.object({ query: z.string().min(1), passages: z.array(z.string().min(1)).min(1).max(100) }),
    run: async ({ query, passages }, { caller, signal }) => {
      // The prefixes are how this embedding model tells questions from documents.
      const input = [`search_query: ${query}`, ...passages.map((p) => `search_document: ${p}`)];
      const { data } = await embed(caller, { model: "nomic-embed-text", input }, signal);
      const [q, ...docs] = data.map((d) => d.embedding);
      return passages.map((passage, i) => ({ passage, score: Number(cosine(q, docs[i]).toFixed(4)) })).sort((a, b) => b.score - a.score);
    },
  }),
  define({
    name: "get_usage",
    description: "Show today's token and request usage for this account, and the daily limit.",
    input: z.object({}),
    run: async (_, { ownerId }) => {
      const today = await usageByDay(ownerId, 1);
      const tokens = today.reduce((sum, d) => sum + Number(d.tokens), 0);
      return { tokens_used_today: tokens, tokens_left_today: Math.max(0, LIMITS.dailyTokens - tokens), daily_token_limit: LIMITS.dailyTokens, by_model: today };
    },
  }),
];
