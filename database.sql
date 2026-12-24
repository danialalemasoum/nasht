-- روی هم: the shared picture. Run once in a new Supabase project (SQL Editor).
-- Visitors never touch the tables. They can only call the six functions at the bottom.
create schema if not exists rooye;
revoke all on schema rooye from public;

create table if not exists rooye.layers (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  photo  bytea not null,
  sound  bytea,
  seed   bigint not null,
  lat    numeric(5,2),
  lng    numeric(5,2),
  code   bytea not null unique,           -- a hash; the code itself is never stored
  hidden boolean not null default false,  -- set by a report; untick it to bring the photo back
  kept   boolean not null default false   -- tick it and reports no longer hide this photo
);
create table if not exists rooye.hits (who bytea not null, what text not null, at timestamptz not null default now());
create index if not exists hits_who on rooye.hits (who, what, at);
create table if not exists rooye.secret (one boolean primary key default true check (one), salt uuid not null default gen_random_uuid());
insert into rooye.secret default values on conflict do nothing;
alter table rooye.layers enable row level security;
alter table rooye.hits   enable row level security;
alter table rooye.secret enable row level security;

-- Counts tries per person. The address is only kept as a hash that changes daily, for one day.
create or replace function rooye.allow(what text, per interval, most int) returns void
language plpgsql security definer set search_path = '' as $$
declare h json := nullif(current_setting('request.headers', true), '')::json; me bytea;
begin
  me := sha256(convert_to(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), '?') || current_date || (select s.salt from rooye.secret s), 'UTF8'));
  delete from rooye.hits x where x.at < now() - interval '1 day';
  if (select count(*) from rooye.hits x where x.who = me and x.what = allow.what and x.at > now() - per) >= most then
    raise exception 'slow down' using errcode = 'P0001', hint = 'slow';
  end if;
  insert into rooye.hits (who, what) values (me, allow.what);
end $$;

-- The newest twelve photos make the picture; older ones have been eaten completely.
create or replace function public.rooye_wall() returns table (id bigint, seed bigint, lat numeric, lng numeric, sound boolean, total bigint)
language sql stable security definer set search_path = '' as $$
  select * from (
    select l.id, l.seed, l.lat, l.lng, l.sound is not null, count(*) over () from rooye.layers l where not l.hidden order by l.id desc limit 12
  ) t order by 1
$$;

create or replace function public.rooye_photos(ids bigint[]) returns table (id bigint, photo text)
language sql stable security definer set search_path = '' as $$
  select l.id, encode(l.photo, 'base64') from rooye.layers l where l.id = any (ids[1:12]) and not l.hidden
$$;

create or replace function public.rooye_sound(layer bigint) returns text
language sql stable security definer set search_path = '' as $$
  select encode(l.sound, 'base64') from rooye.layers l where l.id = layer and not l.hidden
$$;

create or replace function public.rooye_add(photo text, seed bigint, code text, sound text default null, lat numeric default null, lng numeric default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare p bytea; s bytea; new_id bigint;
begin
  if length(photo) > 560000 or length(coalesce(sound, '')) > 1700000 then raise exception 'too big'; end if;
  if code !~ '^[A-Z2-9]{6}$' or seed < 0 or seed > 4294967295 then raise exception 'bad request'; end if;
  perform rooye.allow('add', interval '1 hour', 20);
  p := decode(photo, 'base64'); s := decode(sound, 'base64');
  if substr(p, 1, 3) <> '\xffd8ff'::bytea then raise exception 'not a jpeg'; end if;
  if s is not null and substr(s, 1, 4) <> 'RIFF'::bytea then raise exception 'not a wav'; end if;
  if (lat is null) <> (lng is null) or abs(lat) > 90 or abs(lng) > 180 then lat := null; lng := null; end if;
  if pg_total_relation_size('rooye.layers') > 420000000 then raise exception 'full' using hint = 'full'; end if;
  insert into rooye.layers (photo, sound, seed, lat, lng, code) values (p, s, seed, round(lat, 2), round(lng, 2), sha256(convert_to(code, 'UTF8'))) returning layers.id into new_id;
  return new_id;
end $$;

create or replace function public.rooye_take_back(code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform rooye.allow('code', interval '1 hour', 12);
  delete from rooye.layers l where l.code = sha256(convert_to(upper(rooye_take_back.code), 'UTF8'));
  return found;
end $$;

create or replace function public.rooye_report(layer bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform rooye.allow('report', interval '1 day', 5);
  update rooye.layers l set hidden = true where l.id = layer and not l.kept;
end $$;

revoke execute on all functions in schema rooye from public;
revoke execute on function public.rooye_wall(), public.rooye_photos(bigint[]), public.rooye_sound(bigint), public.rooye_add(text, bigint, text, text, numeric, numeric), public.rooye_take_back(text), public.rooye_report(bigint) from public;
grant  execute on function public.rooye_wall(), public.rooye_photos(bigint[]), public.rooye_sound(bigint), public.rooye_add(text, bigint, text, text, numeric, numeric), public.rooye_take_back(text), public.rooye_report(bigint) to anon, authenticated;
