import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { LIMITS, MODELS, type Model } from "./catalog";
import { beginRequest, finishRequest, hashKey, type Caller, type Denied } from "./db";
import { meter, toBody } from "./meter";

const MODEL_SERVER = process.env.MODEL_SERVER_URL ?? "http://localhost:11434";

/** An error the caller should see, in the shape OpenAI clients already understand. */
export class GatewayError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly retryAfter?: number) {
    super(message);
  }
}

export function errorResponse(error: unknown) {
  const known = error instanceof GatewayError ? error : new GatewayError(500, "internal_error", "Something failed on our side. Try again.");
  if (known !== error) console.error(error);
  const type = known.status < 500 ? "invalid_request_error" : "server_error";
  const headers: Record<string, string> = {};
  if (known.retryAfter) headers["retry-after"] = String(known.retryAfter);
  if (known.status === 401) headers["www-authenticate"] = "Bearer";
  return Response.json({ error: { message: known.message, type, code: known.code } }, { status: known.status, headers });
}

const DENIALS: Record<Denied, () => GatewayError> = {
  invalid_api_key: () => new GatewayError(401, "invalid_api_key", "That API key doesn't exist or was revoked."),
  rate_limit_exceeded: () => new GatewayError(429, "rate_limit_exceeded", `Over ${LIMITS.perMinute} requests in a minute. Wait a moment and retry.`, 10),
  daily_quota_exceeded: () => new GatewayError(429, "daily_quota_exceeded", `Today's ${LIMITS.dailyTokens.toLocaleString("en")} tokens are used. The count resets at midnight UTC.`, 3600),
};

export function keyHashFrom(req: Request) {
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) throw new GatewayError(401, "missing_api_key", "Send your key as: Authorization: Bearer hth_...");
  return hashKey(key);
}

export async function readJson(req: Request): Promise<unknown> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req.body ?? []) {
    size += chunk.length;
    if (size > LIMITS.bodyBytes) throw new GatewayError(413, "body_too_large", `Keep the request under ${LIMITS.bodyBytes / 1024} KB.`);
    parts.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new GatewayError(400, "invalid_json", "The request body isn't valid JSON.");
  }
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const { path, message } = result.error.issues[0];
  throw new GatewayError(400, "invalid_request", `${path.join(".") || "body"}: ${message}`);
}

function findModel(id: string, kind: Model["kind"]) {
  const model = MODELS.find((m) => m.id === id);
  if (!model) throw new GatewayError(404, "model_not_found", `No model "${id}". See /v1/models.`);
  if (model.kind !== kind) throw new GatewayError(400, "wrong_model_kind", `"${id}" is ${model.kind === "chat" ? "a chat" : "an embedding"} model.`);
  return model;
}

/** Admits the call, sends it to the model server, and records the outcome on every path. */
async function callModel(caller: Caller, model: string, path: string, body: object, signal?: AbortSignal) {
  const { id, denied } = await beginRequest(caller, model);
  if (denied) throw DENIALS[denied]();

  const started = Date.now();
  const fail = async (error: GatewayError) => {
    await finishRequest(id, { status: signal?.aborted ? "cancelled" : "error", duration_ms: Date.now() - started });
    return error;
  };
  const deadline = AbortSignal.timeout(300_000);
  const upstream = await fetch(`${MODEL_SERVER}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  }).catch(() => null);

  if (!upstream) throw await fail(new GatewayError(503, "model_server_unreachable", "The model server isn't answering. Try again shortly.", 10));
  if (!upstream.ok) {
    const detail = await upstream.json().then((b) => String(b?.error?.message ?? ""), () => "");
    if (upstream.status === 400) throw await fail(new GatewayError(400, "invalid_request", detail || "The model rejected this request."));
    if (upstream.status === 404) throw await fail(new GatewayError(503, "model_not_loaded", `"${model}" isn't on the model server yet.`));
    console.error(`model server ${upstream.status}: ${detail}`);
    throw await fail(new GatewayError(503, "model_server_busy", "The model server is busy. Try again shortly.", 10));
  }
  return { id, started, upstream };
}

const text = z.union([z.string(), z.array(z.object({ type: z.literal("text"), text: z.string() }))]);
// z.object drops fields that aren't listed, so nothing unexpected reaches the model server.
const chatRequest = z.object({
  model: z.string(),
  messages: z
    .array(
      z.object({
        role: z.enum(["system", "developer", "user", "assistant", "tool"]),
        content: text.nullish(),
        tool_calls: z.array(z.unknown()).optional(),
        tool_call_id: z.string().optional(),
        name: z.string().optional(),
      }),
    )
    .min(1),
  stream: z.boolean().nullish(),
  stream_options: z.object({ include_usage: z.boolean().optional() }).nullish(),
  max_tokens: z.int().positive().nullish(),
  max_completion_tokens: z.int().positive().nullish(),
  temperature: z.number().min(0).max(2).nullish(),
  top_p: z.number().min(0).max(1).nullish(),
  frequency_penalty: z.number().nullish(),
  presence_penalty: z.number().nullish(),
  seed: z.int().nullish(),
  stop: z.union([z.string(), z.array(z.string())]).nullish(),
  tools: z.array(z.unknown()).nullish(),
  tool_choice: z.unknown().optional(),
  response_format: z.unknown().optional(),
  reasoning_effort: z.enum(["none", "low", "medium", "high"]).nullish(),
});

/** Every chat call goes through here: the public API, the console, the agent and MCP tools. */
export async function chat(caller: Caller, input: unknown, signal?: AbortSignal): Promise<Response> {
  const { max_completion_tokens, ...request } = parse(chatRequest, input);
  const model = findModel(request.model, "chat");
  const { id, started, upstream } = await callModel(
    caller,
    model.id,
    "/v1/chat/completions",
    {
      ...request,
      max_tokens: Math.min(max_completion_tokens ?? request.max_tokens ?? 1024, LIMITS.maxOutputTokens),
      // Thinking is off unless asked for: on small models it eats most of the token budget.
      ...(model.thinks && { reasoning_effort: request.reasoning_effort ?? "none" }),
      ...(request.stream && { stream_options: { include_usage: true } }),
    },
    signal,
  );

  if (!request.stream) {
    const answer = await upstream.json().catch(() => null);
    await finishRequest(id, {
      status: answer ? "ok" : signal?.aborted ? "cancelled" : "error",
      prompt_tokens: answer?.usage?.prompt_tokens,
      completion_tokens: answer?.usage?.completion_tokens,
      duration_ms: Date.now() - started,
    });
    if (!answer) throw new GatewayError(503, "model_server_unreachable", "The model stopped before finishing. Try again.");
    return Response.json(answer);
  }

  const logged = Promise.withResolvers<void>();
  after(() => logged.promise); // keeps a serverless host alive until the row is written
  const body = meter(upstream.body!, {
    keepUsage: request.stream_options?.include_usage ?? false,
    done: async ({ status, usage, pieces, firstTokenAt }) => {
      try {
        await finishRequest(id, {
          status: signal?.aborted ? "cancelled" : status,
          // ponytail: a cancelled stream never reports usage, so estimate it (4 characters or
          // 1 piece per token). Swap in a tokenizer if billing ever depends on this.
          prompt_tokens: usage?.prompt_tokens ?? Math.ceil(JSON.stringify(request.messages).length / 4),
          completion_tokens: usage?.completion_tokens ?? pieces,
          first_token_ms: firstTokenAt && firstTokenAt - started,
          duration_ms: Date.now() - started,
        });
      } catch (error) {
        console.error(error);
      } finally {
        logged.resolve();
      }
    },
  });
  return new Response(toBody(body), {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" },
  });
}

const embedRequest = z.object({
  model: z.string(),
  input: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(256)]),
});

export async function embed(caller: Caller, input: unknown, signal?: AbortSignal) {
  const request = parse(embedRequest, input);
  const model = findModel(request.model, "embedding");
  const { id, started, upstream } = await callModel(caller, model.id, "/v1/embeddings", request, signal);
  const answer = await upstream.json().catch(() => null);
  await finishRequest(id, { status: answer ? "ok" : "error", prompt_tokens: answer?.usage?.prompt_tokens, duration_ms: Date.now() - started });
  if (!answer) throw new GatewayError(503, "model_server_unreachable", "The model stopped before finishing. Try again.");
  return answer as { data: { index: number; embedding: number[] }[]; usage: { prompt_tokens: number } };
}

/** Ids of catalogue models the model server has right now. Empty when it's down. */
export async function liveModels(): Promise<Set<string>> {
  try {
    const res = await fetch(`${MODEL_SERVER}/v1/models`, { signal: AbortSignal.timeout(2000), cache: "no-store" });
    const { data } = await res.json();
    return new Set(data.map((m: { id: string }) => m.id.replace(/:latest$/, "")));
  } catch {
    return new Set();
  }
}
