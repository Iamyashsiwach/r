import { AGENT_MODEL, NAME } from "./catalog";

export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const apiSnippets = (site: string, key: string) => ({
  Python: `from openai import OpenAI

client = OpenAI(
    «base_url="${site}/v1"»,
    «api_key="${key}"»,
)

stream = client.chat.completions.create(
    «model="${AGENT_MODEL}"»,
    messages=[{"role": "user", "content": "Why is the sky blue?"}],
    stream=True,
)
for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")`,
  JavaScript: `import OpenAI from "openai";

const client = new OpenAI({
  «baseURL: "${site}/v1"»,
  «apiKey: "${key}"»,
});

const stream = await client.chat.completions.create({
  «model: "${AGENT_MODEL}"»,
  messages: [{ role: "user", content: "Why is the sky blue?" }],
  stream: true,
});
for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0].delta.content ?? "");
}`,
  curl: `curl «${site}/v1/chat/completions» \\
  -H "Authorization: Bearer «${key}»" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "«${AGENT_MODEL}»",
    "messages": [{"role": "user", "content": "Why is the sky blue?"}]
  }'`,
});

export const mcpSnippets = (site: string, key: string) => ({
  "Claude Code": `claude mcp add --transport http ${NAME.toLowerCase()} \\
  «${site}/mcp» \\
  --header "Authorization: Bearer «${key}»"`,
  "Any MCP client": `{
  "mcpServers": {
    "${NAME.toLowerCase()}": {
      "type": "http",
      "url": "«${site}/mcp»",
      "headers": { "Authorization": "Bearer «${key}»" }
    }
  }
}`,
});
