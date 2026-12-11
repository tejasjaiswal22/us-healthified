-- Us, Healthified: paste into Supabase → SQL Editor → Run.
create table if not exists public.spaces (
  code text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
-- RLS on with no policies: the table is unreadable directly; only the functions below can touch it.
alter table public.spaces enable row level security;

-- Merge two {id: record} maps; the record with the newest updatedAt wins.
create or replace function public.uh_merge(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k,
    case when bv is null then av when av is null then bv
         when coalesce((bv->>'updatedAt')::numeric, 0) > coalesce((av->>'updatedAt')::numeric, 0) then bv else av end), '{}'::jsonb)
  from (select k, a->k as av, b->k as bv
        from (select jsonb_object_keys(coalesce(a, '{}'::jsonb)) as k
              union select jsonb_object_keys(coalesce(b, '{}'::jsonb))) keys) s;
$$;

create or replace function public.get_space(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select data from public.spaces where code = p_code;
$$;

-- Saves merge on the server too, so two phones saving at the same moment never wipe each other's entries.
create or replace function public.save_space(p_code text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  if p_code !~ '^[a-z0-9]{12}$' then raise exception 'bad code'; end if;
  if octet_length(p_data::text) > 5000000 then raise exception 'space too large'; end if;
  insert into public.spaces as s (code, data)
  values (p_code, jsonb_build_object('profiles', coalesce(p_data->'profiles', '{}'::jsonb), 'entries', coalesce(p_data->'entries', '{}'::jsonb)))
  on conflict (code) do update set
    data = jsonb_build_object('profiles', public.uh_merge(s.data->'profiles', excluded.data->'profiles'),
                              'entries',  public.uh_merge(s.data->'entries',  excluded.data->'entries')),
    -- only bump the version when something actually changed, so phones polling space_version stay quiet
    updated_at = case when jsonb_build_object('profiles', public.uh_merge(s.data->'profiles', excluded.data->'profiles'),
                                              'entries',  public.uh_merge(s.data->'entries',  excluded.data->'entries')) is distinct from s.data
                      then now() else s.updated_at end
  returning data into result;
  return result;
end $$;

-- Tiny check phones make every 10 s: has anything changed? (avoids downloading the whole space)
create or replace function public.space_version(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select updated_at::text from public.spaces where code = p_code;
$$;

revoke all on function public.get_space(text), public.save_space(text, jsonb), public.space_version(text) from public;
grant execute on function public.get_space(text), public.save_space(text, jsonb), public.space_version(text) to anon;
