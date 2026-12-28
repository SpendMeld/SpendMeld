-- Dedicated Supabase project only. Install as project owner.
begin;
create schema if not exists sm_private;
revoke all on schema sm_private from public, anon, authenticated;
create table if not exists sm_private.rooms (
  gid uuid primary key,
  owner_id uuid not null references auth.users(id),
  epoch int not null default 1,
  revision int not null default 1,
  head bigint not null default 0,
  invite_hash bytea unique,
  expires timestamptz,
  candidate uuid references auth.users(id),
  proof text
);
create index if not exists sm_room_owner on sm_private.rooms(owner_id);
create index if not exists sm_room_candidate on sm_private.rooms(candidate);
create table if not exists sm_private.members (
  gid uuid references sm_private.rooms on delete cascade,
  member uuid references auth.users(id),
  envelope text,
  primary key(gid, member)
);
create index if not exists sm_member on sm_private.members(member);
create table if not exists sm_private.events (
  gid uuid references sm_private.rooms on delete cascade,
  seq bigint not null,
  eid uuid not null,
  actor uuid not null,
  epoch int not null,
  payload text not null check (octet_length(payload) between 64 and 16384),
  primary key(gid,seq),
  unique(gid,eid)
);
create table if not exists sm_private.traffic (
  member uuid primary key references auth.users(id) on delete cascade,
  bucket timestamptz not null,
  hits int not null
);
create or replace function sm_private.throttle(me uuid) returns void
language plpgsql set search_path='' as $$
declare n int;
begin
  insert into sm_private.traffic as t values(me,date_trunc('minute',now()),1)
  on conflict(member) do update set bucket=excluded.bucket,
    hits=case when t.bucket=excluded.bucket then t.hits+1 else 1 end returning hits into n;
  if n>180 then raise exception 'Retry next minute'; end if;
end $$;
revoke all on function sm_private.throttle(uuid) from public, anon, authenticated;
revoke all on all tables in schema sm_private from public, anon, authenticated;

-- Only a per-recipient wakeup is published. Clients pull through checked RPCs.
create table if not exists public.sm_wakes (
  recipient uuid primary key references auth.users(id) on delete cascade,
  stamp uuid not null default gen_random_uuid()
);
alter table public.sm_wakes enable row level security;
revoke all on public.sm_wakes from public, anon, authenticated;
grant select on public.sm_wakes to authenticated;
drop policy if exists sm_read_own on public.sm_wakes;
create policy sm_read_own on public.sm_wakes for select to authenticated
  using (recipient = (select auth.uid()));
do $$ begin
  if current_setting('spendmeld.backend', true) = 'postgres' then return; end if;
  if not exists (select from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='sm_wakes') then
    alter publication supabase_realtime add table public.sm_wakes;
  end if;
end $$;
create or replace function sm_private.wake(target uuid, extra uuid default null)
returns void language sql set search_path='' as $$
  insert into public.sm_wakes(recipient)
    select member from sm_private.members where gid=target and member<>auth.uid()
    union select extra where extra is not null and extra<>auth.uid()
    on conflict(recipient) do update set stamp=gen_random_uuid();
$$;
revoke all on function sm_private.wake(uuid,uuid) from public, anon, authenticated;

-- A device can authorize its own move. No Supabase sessions are exported.
create table if not exists sm_private.transfers (
  member uuid primary key references auth.users(id) on delete cascade,
  destination text not null,
  digest text unique not null
);
revoke all on sm_private.transfers from public, anon, authenticated;
create or replace function sm_private.sm_groups(cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  g uuid := (cmd->>'gid')::uuid;
  op text := cmd->>'op';
  target uuid := (cmd->>'member')::uuid;
  r sm_private.rooms;
  boxes jsonb := cmd->'boxes';
begin
  if me is null or g is null or octet_length(cmd::text)>524288 then raise exception 'Invalid request'; end if;
  perform sm_private.throttle(me);
  if op='prepare' then
    if not exists (select from sm_private.members where member=me and gid=g)
      or coalesce(cmd->>'digest','') !~ '^[0-9a-f]{64}$'
      or coalesce(length(cmd->>'destination'),0) not between 8 and 255
      then raise exception 'Invalid transfer'; end if;
    insert into sm_private.transfers(member,destination,digest)
      values(me,cmd->>'destination',cmd->>'digest')
      on conflict(member) do update set destination=excluded.destination,digest=excluded.digest;
    return jsonb_build_object('prepared',true);
  end if;
  if op='create' then
    if (select count(*) from sm_private.rooms where owner_id=me)>=20 then raise exception 'Group limit'; end if;
    insert into sm_private.rooms(gid,owner_id) values(g,me) on conflict do nothing;
    if not exists (select from sm_private.rooms where gid=g and owner_id=me) then raise exception 'Unavailable'; end if;
    insert into sm_private.members(gid,member) values(g,me) on conflict do nothing;
    return '{}'::jsonb;
  end if;
  select * into r from sm_private.rooms where gid=g for update;
  if not found then raise exception 'Unavailable'; end if;
  if op='join' then
    if r.expires is null or r.expires<=now() or r.candidate is not null or r.invite_hash is null
      or r.invite_hash is distinct from sha256(convert_to(cmd->>'token','UTF8'))
      or coalesce(octet_length(cmd->>'proof'),0) not between 64 and 2048
      or exists(select from sm_private.members where gid=g and member=me)
      then raise exception 'Invite unavailable'; end if;
    update sm_private.rooms set candidate=me,proof=cmd->>'proof',invite_hash=null where gid=g;
    perform sm_private.wake(g);
    return '{}'::jsonb;
  end if;
  if r.owner_id<>me then raise exception 'Unavailable'; end if;
  if op='invite' or op='cancel' then
    if op='invite' and coalesce(length(cmd->>'token'),0)<>44 then raise exception 'Invalid invite'; end if;
    update sm_private.rooms set candidate=null,proof=null,
      invite_hash=case when op='invite' then sha256(convert_to(cmd->>'token','UTF8')) end,
      expires=case when op='invite' then now()+interval '24 hours' end where gid=g;
    if r.candidate is not null then perform sm_private.wake(g,r.candidate); end if;
    return '{}'::jsonb;
  end if;
  if (cmd->>'revision')::int is distinct from r.revision or target is null or target=me
    or jsonb_typeof(boxes) is distinct from 'object' then raise exception 'Refresh group'; end if;
  if op='approve' then
    if r.candidate is distinct from target or r.expires<=now()
      or (select count(*) from sm_private.members where gid=g)>=32 then raise exception 'Invite unavailable'; end if;
    insert into sm_private.members(gid,member) values(g,target);
  elsif op='remove' then
    delete from sm_private.members where gid=g and member=target;
    if not found then raise exception 'Unavailable'; end if;
  else raise exception 'Unknown action';
  end if;
  update sm_private.members set envelope=boxes->>member::text where gid=g and member<>me;
  if exists(select from sm_private.members where gid=g and member<>me
      and coalesce(octet_length(envelope),0) not between 64 and 65536)
    then raise exception 'Missing member keys'; end if;
  update sm_private.rooms set revision=revision+1, epoch=epoch+case when op='remove' then 1 else 0 end,
    candidate=null,proof=null,expires=null,invite_hash=null where gid=g;
  perform sm_private.wake(g,target);
  return '{}'::jsonb;
end $$;

create or replace function sm_private.sm_sync(cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  g uuid := (cmd->>'gid')::uuid;
  pos bigint := coalesce((cmd->>'cursor')::bigint,0);
  r sm_private.rooms;
  packet jsonb;
  previous uuid;
  wrapped text;
  dirty boolean := false;
begin
  if me is null or g is null or pos<0 or octet_length(cmd::text)>262144 or jsonb_array_length(cmd->'push')>16
    then raise exception 'Invalid batch'; end if;
  perform sm_private.throttle(me);
  select * into r from sm_private.rooms where gid=g for update;
  if not found then return '{"status":"unavailable"}'; end if;
  select envelope into wrapped from sm_private.members where gid=g and member=me;
  if not found then
    if r.candidate=me and r.expires>now() then return '{"status":"waiting"}'; end if;
    return '{"status":"unavailable"}';
  end if;
  if (cmd->>'revision')::int = r.revision then
    for packet in select * from jsonb_array_elements(cmd->'push') loop
      select actor into previous from sm_private.events where gid=g and eid=(packet->>'id')::uuid;
      if found then
        if previous<>me then raise exception 'Conflicting event'; end if;
        continue;
      end if;
      r.head:=r.head+1;
      insert into sm_private.events(gid,seq,eid,actor,epoch,payload)
        values(g,r.head,(packet->>'id')::uuid,me,r.epoch,packet->>'payload');
      dirty:=true;
    end loop;
    if dirty then
      update sm_private.rooms set head=r.head where gid=g;
      perform sm_private.wake(g);
    end if;
  end if;
  return jsonb_build_object('status','active','owner',r.owner_id,'epoch',r.epoch,
    'revision',r.revision,'head',r.head,'box',wrapped,
    'candidate',case when me=r.owner_id and r.expires>now() then r.candidate end,
    'proof',case when me=r.owner_id and r.expires>now() then r.proof end,
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by seq) from
      (select seq,eid,actor,epoch,payload from sm_private.events
        where gid=g and seq>pos order by seq limit 64) e),'[]'::jsonb));
end $$;
-- Resolve the private routines at definition time. The authenticated role
-- can use only the two checked entry points, with no schema or table grants.
revoke all on function sm_private.sm_groups(jsonb), sm_private.sm_sync(jsonb) from public, anon, authenticated;
grant execute on function sm_private.sm_groups(jsonb), sm_private.sm_sync(jsonb) to authenticated;
create or replace function public.sm_groups(cmd jsonb)
returns jsonb language sql security invoker set search_path=''
return sm_private.sm_groups(cmd);
create or replace function public.sm_sync(cmd jsonb)
returns jsonb language sql security invoker set search_path=''
return sm_private.sm_sync(cmd);
revoke all on function public.sm_groups(jsonb), public.sm_sync(jsonb) from public, anon, authenticated;
grant execute on function public.sm_groups(jsonb), public.sm_sync(jsonb) to authenticated;
commit;
