import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { LIMITS, NAME } from "@/lib/catalog";
import { ownerOfKey } from "@/lib/db";
import { errorResponse, GatewayError, keyHashFrom } from "@/lib/gateway";
import { TOOLS } from "@/lib/tools";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

const handler = createMcpHandler(
  ({ authInfo, requestInfo }) => {
    const { keyHash, ownerId } = authInfo!.extra as { keyHash: string; ownerId: string };
    const server = new McpServer({ name: NAME.toLowerCase(), version: "0.1.0" });
    for (const tool of TOOLS) {
      server.registerTool(tool.name, { description: tool.description, inputSchema: tool.input, annotations: READ_ONLY }, async (input) => {
        try {
          const output = await tool.run(input, { caller: { source: "mcp", keyHash }, ownerId, signal: requestInfo?.signal });
          return { content: [{ type: "text", text: JSON.stringify(output, null, 2) }] };
        } catch (error) {
          if (!(error instanceof GatewayError)) console.error(error);
          const message = error instanceof GatewayError ? error.message : "The tool failed on our side. Try again.";
          return { isError: true, content: [{ type: "text", text: message }] };
        }
      });
    }
    return server;
  },
  { maxRequestBodySize: LIMITS.bodyBytes, onerror: console.error },
);

async function serve(req: Request) {
  try {
    const keyHash = keyHashFrom(req);
    const ownerId = await ownerOfKey(keyHash);
    if (!ownerId) throw new GatewayError(401, "invalid_api_key", "That API key doesn't exist or was revoked.");
    return await handler.fetch(req, { authInfo: { token: keyHash, clientId: ownerId, scopes: [], extra: { keyHash, ownerId } } });
  } catch (error) {
    return errorResponse(error);
  }
}
export { serve as GET, serve as POST, serve as DELETE };
