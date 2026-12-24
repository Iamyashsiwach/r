# Modelwell

Open-source models behind one API, for people who don't have the hardware to run them.

What's here, all running locally:

- **Model API** that speaks the OpenAI format: `/v1/chat/completions` (streaming, tool calling, images), `/v1/embeddings`, `/v1/models`, plus `/v1/systemone` for decision models
- **Catalogue** of 389 open models whose licences allow hosting, each with a break-even price per million tokens, at `/models`
- **Billing** per model and token, with a promo code that makes it free until 1 July 2027
- **MCP server** at `/mcp`, so Claude Code, Cursor and other MCP clients can call the same models
- **Agent** built with [Strands](https://strandsagents.com), running on our own open model with the same tools as the MCP server
- **Console** with a playground, API keys, usage and the bill
- **Landing page** animated with anime.js

[ARCHITECTURE.md](ARCHITECTURE.md) explains how this grows from one laptop to a GPU farm.

## Run it

You need Node 22.18 or later, Docker, [Ollama](https://ollama.com/download) (optional, but on a Mac it's what lets models use the GPU), and the [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), latest version. No AWS account is needed to run locally.

```sh
npm install
npm run local                # downloads five small models, about 8 GB, and checks that each one runs
aws amplifygen3 local run    # starts Postgres, sign-in and the app
```

Open http://localhost:3000, create an account, then a key.

Start the app with `aws amplifygen3 local run`, not `npm run dev`: it passes the backend's address to the app, and the backend only trusts the dev server it started. To run other models, pass their ids: `npm run local gpt-oss:20b`.

## Use it

```sh
curl http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $MODELWELL_API_KEY" -H "Content-Type: application/json" \
  -d '{"model": "qwen3.5:2b", "messages": [{"role": "user", "content": "Hello"}]}'

claude mcp add --transport http modelwell http://localhost:3000/mcp --header "Authorization: Bearer $MODELWELL_API_KEY"
```

Qwen models can think before answering. That's off by default; send `"reasoning_effort": "low"` or higher to turn it on.

## How it fits together

Every model call, whichever door it came in by, goes through `lib/gateway.ts`. It asks Postgres to admit the call, sends it to a server that has the model, and records the outcome and the cost.

| File | What it does |
| --- | --- |
| `lib/catalog.ts` | Product name, limits, promo code and starter models |
| `lib/models.json` | The catalogue. Rebuild it with `npm run catalog`, which also checks licences |
| `lib/pricing.ts` | What a token costs us, and so what it costs customers |
| `lib/servers.ts` | Finds a server for each call |
| `lib/gateway.ts` | Validates, admits, forwards and records every call |
| `lib/meter.ts` | Counts tokens while a stream passes through |
| `lib/tools.ts` | The tools, shared by the MCP server and the agent |
| `lib/agent.ts` | The Strands agent |
| `lib/db.ts` | All database access |
| `migrations/` | Tables, plus `begin_request`, which checks the key and limits in one transaction |

Keys are stored as hashes. Prompts and answers are never stored, only the model, token counts and timing.

| Variable | Default | |
| --- | --- | --- |
| `MODEL_SERVER_URL` | `http://localhost:11434` | Anything OpenAI-compatible: Ollama, vLLM, llama.cpp. Separate several with commas |
| `MODEL_SERVER_KEY` | none | Sent to those servers as a bearer token |
| `MODEL_SECONDS_A_MONTH` | none | Stops everyone's calls for the month once models have worked this long, so a hosted server can't outgrow its free time |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Address shown in the code samples |

## Check it

```sh
npm test && npm run typecheck && npm run lint
MODELWELL_API_KEY=mdw_... node scripts/check.mjs    # calls the running API and MCP server
```

## Before going live

- Follow [Online for free](ARCHITECTURE.md#online-for-free-until-people-come) or phase 2 in ARCHITECTURE.md.
- Send the sign-up emails through your own mail server. AWS sends at most 100 a day for you. Online, people must confirm their email address; on your own machine they don't.
- Get a lawyer to check the licences you rely on. `scripts/catalog.mjs` sorts them by their wording and leaves out any it doesn't recognise, but it isn't legal advice. Some are only free below a yearly revenue, noted next to each rule.
- Replace the estimates in `lib/pricing.ts` with a real quote and your own measurements.
- Set the end date of the free period in `lib/catalog.ts`, and connect payments before it.
