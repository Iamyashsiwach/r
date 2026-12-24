# From one laptop to a GPU farm

The app never knows where a model runs. It has a list of addresses, `MODEL_SERVER_URL`, asks each one which models it has, and sends every call to one that can answer. Growing means adding addresses, not rewriting code.

```mermaid
flowchart LR
  C[API clients, MCP clients, playground] --> G[Gateway: key, limits, price, metering]
  G <--> P[(Postgres: keys, usage, costs)]
  G --> R{Who has this model?}
  R --> S1[Phase 1: this computer]
  R --> S2[Phase 2: a rented GPU server]
  R --> S3[Phase 3: our own farm, many servers]
```

| | Phase 1: local | Phase 2: rented server | Phase 3: own farm |
| --- | --- | --- | --- |
| Where models run | Ollama on your computer | vLLM or Ollama on one rented GPU | vLLM on our own servers |
| `MODEL_SERVER_URL` | not needed | `https://gpu1.example.com` | `https://gpu1...,https://gpu2...` |
| `MODEL_SERVER_KEY` | not needed | the server's key | the farm's key |
| Cost | electricity | $1.56 to $3.39 an hour for one RTX PRO 6000 | about $1.44 an hour for the same card, after buying it |
| Move on when | it works | one GPU stays busy | renting costs more than owning, on measured numbers |

## Phase 1: this computer

```sh
npm run local                        # five small models, downloaded, run and measured
npm run local gpt-oss:20b qwen4      # any other model from the catalogue
```

It uses the Ollama you have installed, or starts one in Docker. It says how many catalogue models fit in your memory, skips the ones that don't, and prints tokens a second for each one it ran.

## Online for free, until people come

`model-server/` packs llama.cpp and three small models for AWS Lambda, which runs only while someone is asking. Nothing is billed while it's idle.

| | |
| --- | --- |
| Free every month | 400,000 GB-seconds, about 37 hours of answering with 3 GB of memory |
| Always billed | storing the package, about $0.30 a month |
| Speed, measured in the same limits on our machine | Qwen3.5 0.8B 19 tokens a second, Qwen3.5 2B 7 |
| First answer after a quiet spell | slower, because the model has to load |

1. Build `model-server/` and push it to a private ECR repository. AWS CodeBuild does it within its free minutes.
2. Create a Lambda function from it: x86, 3,008 MB, 150 seconds, `MODEL_SERVER_KEY` set to a long random value, and a function URL with response streaming.
3. On the app, set `MODEL_SERVER_URL` to that URL, the same `MODEL_SERVER_KEY`, and `MODEL_SECONDS_A_MONTH=100000`.

The last one is the brake. It stops calls for the month before the free time runs out, and leaves a quarter of it for loading. The function's 150 seconds is also what `begin_request` counts for a call that was stopped halfway, so change both together.

Move to phase 2 when people reach the brake.

## Phase 2: one rented GPU

On the server, start each model under the id the catalogue uses for it:

```sh
vllm serve openai/gpt-oss-120b --served-model-name gpt-oss:120b --api-key "$KEY"
```

Then set `MODEL_SERVER_URL` and `MODEL_SERVER_KEY` on the app. vLLM checks the key. Ollama doesn't, so keep an Ollama server on a private network. The app itself goes live with `aws amplifygen3 deploy`.

vLLM serves one model per process. Run several on one machine by giving each its own port and listing every address.

## Phase 3: our own GPUs

Every new server is one more address in the list. If two servers have the same model, calls are spread between them, and a call moves on by itself when a server is down.

What one GPU costs, and how that turns into a price per token, is in [`lib/pricing.ts`](lib/pricing.ts) with a source for every figure. The [models page](app/models/page.tsx) shows the same sums to customers. In short:

| | Small models | Big models |
| --- | --- | --- |
| GPU | RTX PRO 6000, 96 GB | B200, 180 GB, with a fast link between GPUs |
| Runs | the 353 models that fit on one card, often several to a card | the other 36, on 1 to 16 GPUs for each copy |
| An 8-GPU server | about $198,000 | about $497,000 |
| A month, paid off over three years with power, rack space and repairs | $8,400 | $20,600 |
| Usage it has to bring in to pay for itself | $8,900 a month | $21,900 a month |

- Start with one small server. Buy the big one only when people are asking for the big models.
- Keeping every model in the catalogue loaded at once would take 54 small cards and 171 big GPUs, about $497,000 a month. Pick a small set, and let `/console` usage decide what to add.

The estimates to replace first: the price of the server around the small cards (get a quote), the speed of models split over several GPUs (public figures vary threefold), and how busy the farm is (40% assumed).

## Billing

Each call stores the price it was made at, and Postgres works out its cost. Code `FIRST6` then takes off everything used before the date in `PROMO` in `lib/catalog.ts`. The console shows the list price, the code and what's left to pay.

Nothing charges a card yet, because nothing is owed yet. Before the code runs out, connect a payment provider to the `bill` function and decide what happens to an account that doesn't pay.

## Left out on purpose

- **Loading models on demand.** Servers run what you start on them. Add a scheduler when there are more popular models than GPUs.
- **Least-busy routing.** Calls go to a random server that has the model. `lib/servers.ts` is the place to change that.
