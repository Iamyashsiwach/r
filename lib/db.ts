import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { LIMITS, PROMO } from "./catalog";

// Signs in as service_role, which bypasses row level security: every query below must
// filter by owner. Locally the SDK signs with placeholder credentials.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: ReturnType<typeof createClient<any>> | undefined;
const db = () => (client ??= createClient(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: fromNodeProviderChain() }));

function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`database: ${error.message}`);
  return data;
}

/** Who is calling a model: an API key, or a signed-in user. */
export type Caller = { source: "api" | "mcp"; keyHash: string } | { source: "console" | "agent"; ownerId: string };
export type Denied = "invalid_api_key" | "rate_limit_exceeded" | "daily_quota_exceeded" | "monthly_capacity_used";

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** `price` is stored with the call, so later price changes never touch an old bill. */
export async function beginRequest(caller: Caller, model: string, price: { in: number; out: number }) {
  return must(
    await db().rpc("begin_request", {
      p_key_hash: "keyHash" in caller ? caller.keyHash : null,
      p_owner_id: "ownerId" in caller ? caller.ownerId : null,
      p_model: model,
      p_source: caller.source,
      p_price_in: price.in,
      p_price_out: price.out,
      p_per_minute: LIMITS.perMinute,
      p_daily_tokens: LIMITS.dailyTokens,
      p_monthly_seconds: Number(process.env.MODEL_SECONDS_A_MONTH) || null,
    }),
  ) as { id: string; denied?: undefined } | { id?: undefined; denied: Denied };
}

export type Outcome = {
  status: "ok" | "error" | "cancelled";
  prompt_tokens?: number;
  completion_tokens?: number;
  first_token_ms?: number;
  duration_ms: number;
};
export async function finishRequest(id: string, outcome: Outcome) {
  must(await db().from("requests").update(outcome).eq("id", id));
}

export async function ownerOfKey(keyHash: string): Promise<string | null> {
  const row = must(await db().from("api_keys").select("owner_id").eq("key_hash", keyHash).is("revoked_at", null).maybeSingle());
  return row?.owner_id ?? null;
}

export type ApiKey = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null };
export async function listKeys(ownerId: string): Promise<ApiKey[]> {
  return must(
    await db()
      .from("api_keys")
      .select("id, name, prefix, created_at, last_used_at")
      .eq("owner_id", ownerId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
  ) as ApiKey[];
}

/** Returns the key itself. This is the only time it exists outside the caller's hands. */
export async function createKey(ownerId: string, name: string) {
  const key = `mdw_${randomBytes(32).toString("base64url")}`;
  must(await db().from("api_keys").insert({ owner_id: ownerId, name, prefix: key.slice(0, 10), key_hash: hashKey(key) }));
  return key;
}

export async function revokeKey(ownerId: string, id: string) {
  must(await db().from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("owner_id", ownerId).eq("id", id));
}

export type UsageDay = { day: string; model: string; requests: number; tokens: number };
export async function usageByDay(ownerId: string, days: number): Promise<UsageDay[]> {
  return must(await db().rpc("usage_by_day", { p_owner_id: ownerId, p_days: days })) as UsageDay[];
}

export type BillLine = { month: string; model: string; requests: number; prompt_tokens: number; completion_tokens: number; cost: number; free: number };
/** What each model cost, month by month, newest first. `free` is the part the promo code takes off. */
export async function billOf(ownerId: string): Promise<BillLine[]> {
  return must(await db().rpc("bill", { p_owner_id: ownerId, p_free_until: PROMO.until })) as BillLine[];
}

export type RequestRow = Outcome & { id: string; model: string; source: string; created_at: string; cost: number };
export async function recentRequests(ownerId: string, limit = 25): Promise<RequestRow[]> {
  return must(
    await db()
      .from("requests")
      .select("id, model, source, status, prompt_tokens, completion_tokens, first_token_ms, duration_ms, created_at, cost")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .limit(limit),
  ) as RequestRow[];
}
