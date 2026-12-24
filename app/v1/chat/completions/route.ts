import { chat, errorResponse, keyHashFrom, readJson } from "@/lib/gateway";

export async function POST(req: Request) {
  try {
    const keyHash = keyHashFrom(req);
    return await chat({ source: "api", keyHash }, await readJson(req), req.signal);
  } catch (error) {
    return errorResponse(error);
  }
}
