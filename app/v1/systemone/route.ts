import { decide, errorResponse, keyHashFrom, readJson } from "@/lib/gateway";

export async function POST(req: Request) {
  try {
    const keyHash = keyHashFrom(req);
    return Response.json(await decide({ source: "api", keyHash }, await readJson(req), req.signal));
  } catch (error) {
    return errorResponse(error);
  }
}
