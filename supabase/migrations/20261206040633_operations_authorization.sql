
create function ops.actor() returns uuid language sql stable set search_path=pg_catalog,ops as $$ select auth.uid() $$;

create function ops.active(o uuid, u uuid) returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select exists(select 1 from members m where m.org=o and m.user_id=u and m.status='active'
    and (m.membership_until is null or m.membership_until>now()))
$$;

create function ops.owner(o uuid, u uuid) returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select active(o,u) and exists(select 1 from organizations g where g.id=o and g.owner=u)
$$;

create function ops.permission(o uuid, u uuid, p text, department uuid default null, facility uuid default null)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select active(o,u) and (owner(o,u) or exists(
    select 1 from assignments a join roles r on r.org=a.org and r.id=a.role
    where a.org=o and a.user_id=u and p=any(r.permissions)
    and (a.scope is null or a.scope=department or a.scope=facility)
  ))
$$;

create function ops.effective(o uuid, u uuid) returns integer language sql stable set search_path=pg_catalog,ops as $$
  select greatest(c.position,case when m.clearance_until>now() then t.position end)
  from members m join clearances c on c.org=m.org and c.level=m.clearance
  left join clearances t on t.org=m.org and t.level=m.temporary_clearance
  where m.org=o and m.user_id=u
$$;

create function ops.gate(o uuid,u uuid,level smallint, dept uuid default null, div uuid default null,
  site uuid default null, rank_id uuid default null, unit_id uuid default null, role_id uuid default null)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select active(o,u) and exists(
    select 1 from members m join clearances c on c.org=m.org and c.level=$3
    where m.org=o and m.user_id=u and effective(o,u)>=c.position
    and (dept is null or m.department=dept) and (div is null or m.division=div)
    and (site is null or m.facility=site) and (rank_id is null or m.rank=rank_id)
    and (unit_id is null or m.task_force=unit_id)
    and (role_id is null or exists(select 1 from assignments a where a.org=o and a.user_id=u and a.role=role_id
       and (a.scope is null or a.scope=m.department or a.scope=m.facility)))
  )
$$;

create function ops.channel_read(o uuid,i uuid,u uuid)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select exists(select 1 from units n where n.org=o and n.id=i and n.kind='channel' and not n.archived
    and gate(o,u,n.clearance)
    and (n.details->>'visibility' is distinct from 'private'
      or exists(select 1 from channel_members c where c.org=o and c.channel=i and c.user_id=u)))
$$;

create function ops.can_read(r ops.records,u uuid)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select active(r.org,u) and not r.archived
    and (r.kind<>'application' or r.subject=u or permission(r.org,u,'applications.review',r.department,r.facility))
    and (r.kind<>'message' or (channel_read(r.org,r.channel,u)
      and not exists(select 1 from mutes m where m.org=r.org and m.viewer=u and m.muted=r.author)))
    and not exists(select 1 from access x where x.org=r.org and x.record=r.id and x.user_id=u and x.effect='deny'
      and (x.expires_at is null or x.expires_at>now()))
    and (r.state not in ('Draft','Under review') or r.author=u or permission(r.org,u,'record.publish',r.department,r.facility))
    and (exists(select 1 from access x where x.org=r.org and x.record=r.id and x.user_id=u and x.effect='allow'
      and (x.expires_at is null or x.expires_at>now()))
      or gate(r.org,u,r.clearance,r.department,r.division,null,r.rank,r.task_force,r.role)
        and (coalesce((r.details->>'require_facility')::boolean,false)=false
          or exists(select 1 from members m where m.org=r.org and m.user_id=u and m.facility=r.facility)))
$$;

create function ops.section_read(s ops.sections,u uuid)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select not s.archived and gate(s.org,u,s.clearance,s.department,null,null,null,null,s.role)
    and exists(select 1 from records r where r.org=s.org and r.id=s.record and can_read(r,u))
$$;

create function ops.audit_event(o uuid, u uuid, action_name text, target_id uuid default null,
  why text default '', delta jsonb default '{}') returns void language sql set search_path=pg_catalog,ops as $$
  insert into audit(org,actor,action,target,reason,change)
  values(o,u,action_name,target_id,left(coalesce(why,''),500),delta)
$$;

create function ops.emit(o uuid, r_id uuid default null, only_user uuid default null)
returns void language sql set search_path=pg_catalog,ops as $$
  update public.ops_signals s set revision=s.revision+1
  where s.org=o and (only_user is null or s.user_id=only_user)
    and active(o,s.user_id)
    and (r_id is null or exists(select 1 from records r where r.org=o and r.id=r_id and can_read(r,s.user_id)))
$$;

create function ops.notify(o uuid, u uuid, category_name text, content text, r_id uuid default null)
returns void language sql set search_path=pg_catalog,ops as $$
  insert into notifications(org,user_id,record,category,message)
  select o,u,r_id,category_name,content where active(o,u)
    and (r_id is null or exists(select 1 from records r where r.org=o and r.id=r_id and can_read(r,u)))
$$;

create function ops.require(flag boolean, detail text default 'Access denied') returns void
language plpgsql set search_path=pg_catalog,ops as $$
begin
  if flag is not true then raise exception '%',detail using errcode='42501'; end if;
end $$;

create function ops.check_ref(o uuid, i uuid, k text) returns void language plpgsql stable set search_path=pg_catalog,ops as $$
begin
  if i is not null and not exists(select 1 from units n where n.org=o and n.id=i and n.kind=k and not n.archived) then
    raise exception 'Invalid organization assignment' using errcode='22023';
  end if;
end $$;

create function ops.allowed_permissions() returns text[] language sql immutable set search_path=pg_catalog,ops as $$
  select array['members.manage','hierarchy.manage','facilities.manage','record.create','record.edit','record.publish',
    'record.access','operations.manage','events.manage','announcements.send','taskforces.manage','applications.review',
    'training.manage','governance.manage','channels.manage','moderation.manage','invitations.manage','audit.read']
$$;

create function public.ops_signal_allowed(o uuid) returns boolean language sql stable security definer
set search_path=pg_catalog,ops as $$ select active(o,auth.uid()) $$;
revoke all on function public.ops_signal_allowed(uuid) from public,anon,authenticated;
grant execute on function public.ops_signal_allowed(uuid) to authenticated;
create policy own_signal on public.ops_signals for select to authenticated using (
  user_id=auth.uid() and public.ops_signal_allowed(org)
);

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.ops_signals;
  end if;
end $$;
