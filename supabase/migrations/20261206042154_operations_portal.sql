
create or replace function ops.can_read(r ops.records,u uuid)
returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select active(r.org,u) and not r.archived
    and (r.kind<>'application' or r.subject=u or permission(r.org,u,'applications.review',r.department,r.facility))
    and (r.kind<>'message' or (channel_read(r.org,r.channel,u)
      and not exists(select 1 from mutes m where m.org=r.org and m.viewer=u and m.muted=r.author)))
    and not exists(select 1 from access x where x.org=r.org and x.record=r.id and x.user_id=u and x.effect='deny'
      and (x.expires_at is null or x.expires_at>now()))
    and (r.state not in ('Draft','Under review') or r.author=u
      or permission(r.org,u,case when r.kind='application' then 'applications.review' else 'record.publish' end,r.department,r.facility))
    and (exists(select 1 from access x where x.org=r.org and x.record=r.id and x.user_id=u and x.effect='allow'
      and (x.expires_at is null or x.expires_at>now()))
      or gate(r.org,u,r.clearance,r.department,r.division,null,r.rank,r.task_force,r.role)
        and (coalesce((r.details->>'require_facility')::boolean,false)=false
          or exists(select 1 from members m where m.org=r.org and m.user_id=u and m.facility=r.facility)))
$$;

create index public_directory_order on ops.organizations(id) where visibility='public';

create function public.ops_directory(p jsonb) returns jsonb language sql stable security definer set search_path=pg_catalog,ops as $$
  select coalesce(jsonb_agg(to_jsonb(g)),'[]') from (
    select x.id,x.code,x.name,x.description from organizations x
    where x.visibility='public' and (p->>'after' is null or x.id>(p->>'after')::uuid)
      and (coalesce(trim(p->>'q'),'')='' or position(lower(left(trim(p->>'q'),120)) in lower(x.name||' '||x.code))>0)
    order by x.id limit 26
  ) g
$$;

create function public.ops_messages(p jsonb) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,ops as $$
declare o uuid:=(p->>'org')::uuid; c uuid:=(p->>'id')::uuid; u uuid:=actor();
begin
  perform require(active(o,u) and channel_read(o,c,u),'Channel unavailable');
  return coalesce((select jsonb_agg(x) from (
    select record_json(r,u)-'details' x from records r where r.org=o and r.channel=c and r.kind='message' and can_read(r,u)
    and (p->>'afterTime' is null or (r.updated_at,r.id)<((p->>'afterTime')::timestamptz,(p->>'after')::uuid))
    order by r.updated_at desc,r.id desc limit 16
  ) q),'[]');
end $$;

revoke all on function public.ops_messages(jsonb),public.ops_directory(jsonb) from public,anon,authenticated;
grant execute on function public.ops_messages(jsonb) to authenticated;
grant execute on function public.ops_directory(jsonb) to anon,authenticated;
