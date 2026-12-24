import { MODELS } from "@/lib/models";
import { liveModels } from "@/lib/servers";

export const dynamic = "force-dynamic";

/** The models you can call right now. Add ?all=1 for the whole catalogue. */
export async function GET(req: Request) {
  const live = await liveModels();
  const all = new URL(req.url).searchParams.has("all");
  return Response.json({
    object: "list",
    data: MODELS.filter((m) => all || live.has(m.id)).map((m) => ({
      id: m.id, object: "model", owned_by: m.family, live: live.has(m.id), kind: m.kind, tools: m.tools ?? false, vision: m.vision ?? false,
      context_length: m.context, licence: m.licence, usd_per_million_tokens: { input: m.price.in, output: m.price.out },
    })),
  });
}
