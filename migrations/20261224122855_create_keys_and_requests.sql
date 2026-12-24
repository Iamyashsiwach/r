-- Only our server touches these tables, as service_role. anon and authenticated get no
-- grants, so a browser holding the publishable key or a user's JWT can't read or write them.

create table public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null references auth."user"(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  prefix       text not null,           -- shown in the console, e.g. hth_a1b2c3
  key_hash     text not null unique,    -- sha256; the key itself is never stored
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index api_keys_owner_idx on public.api_keys (owner_id);
alter table public.api_keys enable row level security;
grant select, insert, update on public.api_keys to service_role;

-- One row per model call. Counts and timings only: prompts and answers are never stored.
create table public.requests (
  id                uuid primary key default gen_random_uuid(),
  owner_id          text not null references auth."user"(id) on delete cascade,
  key_id            uuid references public.api_keys(id) on delete set null,
  model             text not null,
  source            text not null check (source in ('api', 'mcp', 'console', 'agent')),
  status            text not null default 'running' check (status in ('running', 'ok', 'error', 'cancelled')),
  prompt_tokens     integer not null default 0,
  completion_tokens integer not null default 0,
  first_token_ms    integer,
  duration_ms       integer,
  created_at        timestamptz not null default now()
);
create index requests_owner_created_idx on public.requests (owner_id, created_at desc);
alter table public.requests enable row level security;
grant select, insert, update on public.requests to service_role;

-- Admits or refuses a call in one transaction: resolve the key, check both limits, log the row.
-- The per-owner lock stops parallel calls from slipping past the limit together.
create function public.begin_request(
  p_key_hash text, p_owner_id text, p_model text, p_source text, p_per_minute int, p_daily_tokens int
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_key   uuid;
  v_owner text := p_owner_id;
  v_id    uuid;
begin
  if p_key_hash is not null then
    v_owner := null;
    update public.api_keys k set last_used_at = now()
      where k.key_hash = p_key_hash and k.revoked_at is null
      returning k.id, k.owner_id into v_key, v_owner;
  end if;
  if v_owner is null then
    return jsonb_build_object('denied', 'invalid_api_key');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner, 0));

  if (select count(*) from public.requests r
      where r.owner_id = v_owner and r.created_at > now() - interval '1 minute') >= p_per_minute then
    return jsonb_build_object('denied', 'rate_limit_exceeded');
  end if;
  if (select coalesce(sum(r.prompt_tokens + r.completion_tokens), 0) from public.requests r
      where r.owner_id = v_owner and r.created_at >= date_trunc('day', now())) >= p_daily_tokens then
    return jsonb_build_object('denied', 'daily_quota_exceeded');
  end if;

  insert into public.requests (owner_id, key_id, model, source)
    values (v_owner, v_key, p_model, p_source) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function public.begin_request from public;
grant execute on function public.begin_request to service_role;

create function public.usage_by_day(p_owner_id text, p_days int)
returns table (day date, model text, requests bigint, tokens bigint)
language sql stable set search_path = '' as $$
  select r.created_at::date, r.model, count(*), sum(r.prompt_tokens + r.completion_tokens)
  from public.requests r
  where r.owner_id = p_owner_id and r.created_at >= date_trunc('day', now()) - make_interval(days => p_days - 1)
  group by 1, 2 order by 1, 2
$$;
revoke execute on function public.usage_by_day from public;
grant execute on function public.usage_by_day to service_role;
