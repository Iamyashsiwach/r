-- A hosted model server is paid for by the second. `p_monthly_seconds` stops everyone together before
-- the month's free time runs out; null means no stop, which is right on your own computer.
drop function public.begin_request;
create function public.begin_request(
  p_key_hash text, p_owner_id text, p_model text, p_source text, p_price_in numeric, p_price_out numeric, p_per_minute int, p_daily_tokens int, p_monthly_seconds int default null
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
  -- A call the user stops keeps running on the server, so until it's known to have finished it counts
  -- as the longest it can take: the server's own time limit, 150 seconds.
  if p_monthly_seconds is not null and (
      select coalesce(sum(case when r.status in ('ok', 'error') then r.duration_ms else 150000 end), 0) from public.requests r
      where r.created_at >= date_trunc('month', now())) >= p_monthly_seconds * 1000::bigint then
    return jsonb_build_object('denied', 'monthly_capacity_used');
  end if;

  insert into public.requests (owner_id, key_id, model, source, price_in, price_out)
    values (v_owner, v_key, p_model, p_source, p_price_in, p_price_out) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function public.begin_request from public;
grant execute on function public.begin_request to service_role;
