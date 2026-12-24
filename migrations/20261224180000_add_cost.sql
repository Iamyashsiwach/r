-- Every call keeps the price it was made at (US dollars per million tokens), so a bill never
-- changes after the fact. The database works out the cost itself.
alter table public.requests
  add column price_in  numeric not null default 0,
  add column price_out numeric not null default 0,
  add column cost      numeric generated always as ((prompt_tokens * price_in + completion_tokens * price_out) / 1000000) stored;

drop function public.begin_request;
create function public.begin_request(
  p_key_hash text, p_owner_id text, p_model text, p_source text, p_price_in numeric, p_price_out numeric, p_per_minute int, p_daily_tokens int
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

  insert into public.requests (owner_id, key_id, model, source, price_in, price_out)
    values (v_owner, v_key, p_model, p_source, p_price_in, p_price_out) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function public.begin_request from public;
grant execute on function public.begin_request to service_role;

-- `free` is the cost of calls made before the promo code runs out.
create function public.bill(p_owner_id text, p_free_until date)
returns table (month date, model text, requests bigint, prompt_tokens bigint, completion_tokens bigint, cost numeric, free numeric)
language sql stable set search_path = '' as $$
  select date_trunc('month', r.created_at at time zone 'UTC')::date, r.model, count(*), sum(r.prompt_tokens), sum(r.completion_tokens),
    sum(r.cost), coalesce(sum(r.cost) filter (where r.created_at < p_free_until::timestamp at time zone 'UTC'), 0)
  from public.requests r
  where r.owner_id = p_owner_id and r.prompt_tokens + r.completion_tokens > 0
  group by 1, 2 order by 1 desc, 6 desc, 2
$$;
revoke execute on function public.bill from public;
grant execute on function public.bill to service_role;
