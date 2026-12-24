import { MODELS } from "@/lib/catalog";
import { liveModels } from "@/lib/gateway";

export const dynamic = "force-dynamic";

export async function GET() {
  const live = await liveModels();
  return Response.json({
    object: "list",
    data: MODELS.map((m) => ({ id: m.id, object: "model", owned_by: m.maker, name: m.name, kind: m.kind, tools: m.tools, live: live.has(m.id) })),
  });
}
