import { z } from "zod";
import { runAgent } from "@/lib/agent";
import { errorResponse, parse, readJson } from "@/lib/gateway";
import { toBody } from "@/lib/meter";
import { requireUserId } from "@/lib/session";

const body = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1) })).min(1).max(40),
});

/** Streams one JSON event per line. */
export async function POST(req: Request) {
  try {
    const ownerId = await requireUserId();
    const { messages } = parse(body, await readJson(req));
    const encoder = new TextEncoder();
    const lines = async function* () {
      for await (const event of runAgent(ownerId, messages, req.signal)) yield encoder.encode(`${JSON.stringify(event)}\n`);
    };
    return new Response(toBody(lines()), {
      headers: { "content-type": "application/x-ndjson", "cache-control": "no-cache, no-transform" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
