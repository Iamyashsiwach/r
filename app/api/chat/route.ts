import { chat, errorResponse, readJson } from "@/lib/gateway";
import { requireUserId } from "@/lib/session";

export async function POST(req: Request) {
  try {
    const ownerId = await requireUserId();
    return await chat({ source: "console", ownerId }, await readJson(req), req.signal);
  } catch (error) {
    return errorResponse(error);
  }
}
