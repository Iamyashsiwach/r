# Hearth

Open-source models behind one API, for people who don't have the hardware to run them. "Hearth" is a working name; change it in `lib/catalog.ts`.

What's here in MVP 0, all running locally:

- **Model API** that speaks the OpenAI format: `/v1/chat/completions` (streaming, tool calling), `/v1/embeddings`, `/v1/models`
- **MCP server** at `/mcp`, so Claude Code, Cursor and other MCP clients can call the same models
- **Agent** built with [Strands](https://strandsagents.com), running on our own open model with the same tools as the MCP server
- **Console** with a playground, API keys and usage
- **Landing page** animated with anime.js

## Run it

You need Node 22 or later, Docker, and the [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), latest version. No AWS account is needed to run locally.

```sh
npm install
npm run models               # starts Ollama and downloads five models, about 8 GB the first time
aws amplifygen3 local run    # starts Postgres, sign-in and the app
```

Open http://localhost:3000, create an account, then a key.

Start the app with `aws amplifygen3 local run`, not `npm run dev`: it passes the backend's address to the app, and the backend only trusts the dev server it started. Already running Ollama? Skip `npm run models` and pull the models listed in `compose.yaml` yourself.

## Use it

```sh
curl http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $HEARTH_API_KEY" -H "Content-Type: application/json" \
  -d '{"model": "qwen3.5:2b", "messages": [{"role": "user", "content": "Hello"}]}'

claude mcp add --transport http hearth http://localhost:3000/mcp --header "Authorization: Bearer $HEARTH_API_KEY"
```

Qwen models can think before answering. That's off by default; send `"reasoning_effort": "low"` or higher to turn it on.

## How it fits together

Every model call, whichever door it came in by, goes through `lib/gateway.ts`. It asks Postgres to admit the call, sends it to the model server, and records the outcome.

| File | What it does |
| --- | --- |
| `lib/catalog.ts` | Models, limits and the product name |
| `lib/gateway.ts` | Validates, admits, forwards and records every call |
| `lib/meter.ts` | Counts tokens while a stream passes through |
| `lib/tools.ts` | The tools, shared by the MCP server and the agent |
| `lib/agent.ts` | The Strands agent |
| `lib/db.ts` | All database access |
| `migrations/` | Tables, plus `begin_request`, which checks the key and limits in one transaction |

Keys are stored as hashes. Prompts and answers are never stored, only the model, token counts and timing.

| Variable | Default | |
| --- | --- | --- |
| `MODEL_SERVER_URL` | `http://localhost:11434` | Anything OpenAI-compatible: Ollama, vLLM, llama.cpp |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Address shown in the code samples |

## Check it

```sh
npm test && npm run typecheck && npm run lint
HEARTH_API_KEY=hth_... node scripts/check.mjs    # calls the running API and MCP server
```

## Before going live

`aws amplifygen3 deploy` puts the app, database and sign-in on AWS. The models need their own machine, which Amplify doesn't provide: run `compose.yaml` on a GPU instance, keep its port private, and set `MODEL_SERVER_URL`. Also turn on email verification, so one person can't collect free allowances with many accounts.
