import "server-only";
import { Agent, tool } from "@strands-agents/sdk";
import { OpenAIModel } from "@strands-agents/sdk/models/openai";
import { AGENT_MODEL, NAME } from "./catalog";
import type { Caller } from "./db";
import { chat, errorResponse, GatewayError } from "./gateway";
import { TOOLS } from "./tools";

export type Turn = { role: "user" | "assistant"; content: string };
export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "tool"; id: string; name: string; input: unknown }
  | { type: "result"; id: string; ok: boolean; output: unknown }
  | { type: "error"; message: string };

const PROMPT = `You are the ${NAME} agent. ${NAME} serves open models over an API so people don't need their own hardware.
Use your tools for anything about models, answers from models, text search or usage. Never guess those.
Call a tool once, read the result, then answer in a few plain sentences. When you compare models, say which you would pick and why.`;

/** Runs on our own open model, through the same gateway, limits and metering as everyone else. */
export async function* runAgent(ownerId: string, turns: Turn[], signal: AbortSignal): AsyncGenerator<AgentEvent> {
  const caller: Caller = { source: "agent", ownerId };
  let failure: GatewayError | undefined;

  const agent = new Agent({
    model: new OpenAIModel({
      api: "chat",
      modelId: AGENT_MODEL,
      temperature: 0.2,
      apiKey: "unused",
      clientConfig: {
        baseURL: "http://gateway/v1", // never dialled: fetch below hands the call to the gateway
        maxRetries: 0,
        fetch: (_url, init) =>
          chat(caller, JSON.parse(String(init?.body)), init?.signal ?? signal).catch((error) => {
            if (error instanceof GatewayError) failure = error;
            return errorResponse(error);
          }),
      },
    }),
    systemPrompt: PROMPT,
    messages: turns.slice(0, -1).map(({ role, content }) => ({ role, content: [{ text: content }] })),
    tools: TOOLS.map((t) =>
      tool({
        name: t.name,
        description: t.description,
        inputSchema: t.input,
        callback: async (input) => JSON.stringify(await t.run(input, { caller, ownerId, signal })),
      }),
    ),
    retryStrategy: null,
    printer: false,
    sandbox: false,
  });

  try {
    for await (const event of agent.stream(turns.at(-1)!.content, { cancelSignal: signal, limits: { turns: 6 } })) {
      if (event.type === "modelStreamUpdateEvent" && event.event.type === "modelContentBlockDeltaEvent" && event.event.delta.type === "textDelta") {
        yield { type: "text", text: event.event.delta.text };
      } else if (event.type === "beforeToolCallEvent") {
        yield { type: "tool", id: event.toolUse.toolUseId, name: event.toolUse.name, input: event.toolUse.input };
      } else if (event.type === "afterToolCallEvent") {
        const block = event.result.content[0];
        const output = block && "text" in block ? block.text : block;
        yield { type: "result", id: event.toolUse.toolUseId, ok: event.result.status === "success", output };
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    if (!failure) console.error(error);
    yield { type: "error", message: failure?.message ?? "The agent stopped unexpectedly. Try again." };
  }
}
