
create function ops.member_json(m ops.members) returns jsonb language sql stable set search_path=pg_catalog,ops as $$
  select jsonb_build_object('id',m.personnel_id,'character',m.character,'callsign',m.callsign,'status',m.status,'duty',m.duty,
    'clearance',m.clearance,'department',m.department,'division',m.division,'rank',m.rank,'facility',m.facility,
    'task_force',m.task_force,'visibility',m.visibility,'biography',m.biography,'joined_at',m.joined_at,
    'temporary_clearance',case when m.clearance_until>now() then m.temporary_clearance end,'clearance_until',m.clearance_until)
$$;
create function ops.record_json(r ops.records, u uuid) returns jsonb language sql stable set search_path=pg_catalog,ops as $$
  select to_jsonb(r)-'org'-'author'-'subject'-'searchable'-'archived'
    || jsonb_build_object('mine',coalesce(r.author=u,false),
      'personnel_id',(select m.personnel_id from members m where m.org=r.org and m.user_id=r.author and (m.visibility='roster' or m.user_id=u)),
      'byline',(select m.character from members m where m.org=r.org and m.user_id=r.author and (m.visibility='roster' or m.user_id=u)))
$$;
create function ops.unit_read(n ops.units, u uuid) returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select not n.archived and gate(n.org,u,n.clearance)
    and (n.kind<>'channel' or channel_read(n.org,n.id,u))
    and (n.kind<>'zone' or exists(select 1 from units parent where parent.org=n.org and parent.id=n.parent
      and not parent.archived and gate(n.org,u,parent.clearance)))
$$;
create function ops.member_visible(m ops.members,u uuid) returns boolean language sql stable set search_path=pg_catalog,ops as $$
  select m.user_id=u or permission(m.org,u,'members.manage',m.department,m.facility)
    or (m.visibility='roster' and active(m.org,m.user_id))
$$;

create function public.ops_query(p jsonb) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,ops as $$
declare
  u uuid:=actor(); a text:=p->>'action'; o uuid:=(p->>'org')::uuid;
  i uuid:=(p->>'id')::uuid; cursor_id uuid:=(p->>'after')::uuid; cursor_time timestamptz:=(p->>'afterTime')::timestamptz;
  n integer:=least(60,greatest(1,coalesce((p->>'limit')::int,25)));
  search_text text:=left(trim(coalesce(p->>'q','')),120); terms tsquery;
  target records; item attachments; config organizations; me members; result jsonb;
begin
  perform require(u is not null);
  if a='organizations' then
    return coalesce((select jsonb_agg(x order by x->>'name') from (
      select jsonb_build_object('id',g.id,'name',g.name,'code',g.code,'description',g.description,'status',
        case when m.membership_until<=now() then 'expired' else m.status end,'owner',g.owner=u) x
      from members m join organizations g on g.id=m.org where m.user_id=u and m.status<>'removed'
    ) q),'[]');
  end if;
  perform require(active(o,u));
  select * into config from organizations g where g.id=o;
  select * into me from members m where m.org=o and m.user_id=u;
  if a='config' then
    return jsonb_build_object(
      'org',to_jsonb(config)-'owner','roleCatalog',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'permissions',b.permissions)) from roles b where b.org=o and owner(o,u)),'[]'),
      'owner',owner(o,u),'me',member_json(me),'permissions',(select coalesce(jsonb_agg(k),'[]') from unnest(allowed_permissions()) k where permission(o,u,k)
        or exists(select 1 from assignments t join roles b on b.org=t.org and b.id=t.role where t.org=o and t.user_id=u and k=any(b.permissions))),
      'clearances',coalesce((select jsonb_agg(to_jsonb(c)-'org' order by c.position) from clearances c where c.org=o),'[]'),
      'units',coalesce((select jsonb_agg(to_jsonb(n1)-'org' order by n1.kind,n1.position,n1.name) from units n1 where n1.org=o and unit_read(n1,u)),'[]'));
  elsif a='signal' then
    return coalesce((select to_jsonb(revision) from public.ops_signals s where s.org=o and s.user_id=u),'0');
  elsif a='dashboard' then
    return jsonb_build_object('members',(select count(*) from members m where m.org=o and active(o,m.user_id) and member_visible(m,u)),
      'onDuty',(select count(*) from members m where m.org=o and active(o,m.user_id) and member_visible(m,u) and m.duty='On duty'),
      'incidents',(select count(*) from records r where r.org=o and r.kind='incident' and r.state not in ('Resolved','Archived') and can_read(r,u)),
      'facilities',(select count(*) from units f where f.org=o and f.kind='facility' and unit_read(f,u)),
      'events',(select count(*) from records r where r.org=o and r.kind='event' and r.state in ('Scheduled','Live') and can_read(r,u)),
      'unread',(select count(*) from notifications t where t.org=o and t.user_id=u and t.read_at is null and
        (t.record is null or exists(select 1 from records r where r.org=o and r.id=t.record and can_read(r,u)))),
      'recent',coalesce((select jsonb_agg(x) from (select record_json(r,u)-'body'-'details' x from records r
        where r.org=o and r.kind in ('announcement','incident','event','operation','directive','document') and can_read(r,u)
        order by r.updated_at desc,r.id desc limit 8) recent),'[]'));
  elsif a='roster' then
    return coalesce((select jsonb_agg(x) from (
      select member_json(m) x from members m where m.org=o and member_visible(m,u) and (cursor_id is null or m.personnel_id>cursor_id)
        and (i is null or m.personnel_id=i)
        and (search_text='' or position(lower(search_text) in lower(m.character||' '||m.callsign))>0)
      order by m.personnel_id limit n
    ) roster),'[]');
  elsif a='profile_history' then
    return coalesce((select jsonb_agg(x) from (
      select to_jsonb(q)-'org'-'user_id' x from qualifications q join members m on m.org=q.org and m.user_id=q.user_id
      where q.org=o and m.personnel_id=i and (m.user_id=u or permission(o,u,'members.manage',m.department,m.facility))
      order by q.issued_at desc limit n
    ) history),'[]');
  elsif a='assignments' then
    perform require(owner(o,u));
    return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'personnel',m.personnel_id,'role',t.role,'scope',t.scope))
      from assignments t join members m on m.org=t.org and m.user_id=t.user_id where t.org=o),'[]');
  elsif a='invites' then
    perform require(permission(o,u,'invitations.manage'));
    return coalesce((select jsonb_agg(to_jsonb(t)-'org'-'digest') from (
      select * from invites x where x.org=o and (cursor_time is null or (x.created_at,x.id)<(cursor_time,cursor_id)) 
      order by x.created_at desc,x.id desc limit n
    ) t),'[]');
  elsif a='records' then
    return coalesce((select jsonb_agg(x) from (
      select record_json(r,u)-'body'-'details' x from records r where r.org=o and can_read(r,u)
      and (p->>'kind' is null or r.kind=p->>'kind') and (p->>'state' is null or r.state=p->>'state')
      and (i is null or r.channel=i)
      and (cursor_time is null or (r.updated_at,r.id)<(cursor_time,cursor_id))
      and (search_text='' or position(lower(search_text) in lower(r.title||' '||r.identifier))>0)
      order by r.updated_at desc,r.id desc limit n
    ) list),'[]');
  elsif a='search' then
    if length(search_text)<2 then return '[]'; end if;
    terms:=websearch_to_tsquery('simple',search_text);
    return coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from (
        select r.id,r.title,r.kind as kind,r.identifier as code,
          case when lower(r.title)=lower(search_text) then 4.0 else 2+ts_rank(r.searchable,terms) end score
        from records r where r.org=o and not r.archived and can_read(r,u)
          and (r.searchable@@terms or position(lower(search_text) in lower(r.title||' '||r.identifier))>0)
        union all
        select n1.id,n1.name,n1.kind,n1.code,1.5 from units n1 where n1.org=o and unit_read(n1,u)
          and position(lower(search_text) in lower(n1.name||' '||n1.code))>0
        union all
        select m.personnel_id,m.character,'personnel',m.callsign,1.0 from members m where m.org=o and member_visible(m,u)
          and position(lower(search_text) in lower(m.character||' '||m.callsign))>0
      ) ranked where p->>'kind' is null or ranked.kind=p->>'kind' order by score desc,title,id limit n
    ) x),'[]');
  elsif a='detail' then
    select * into target from records r where r.org=o and r.id=i and can_read(r,u);
    perform require(found,'Record unavailable');
    return record_json(target,u)||jsonb_build_object(
      'sections',coalesce((select jsonb_agg(to_jsonb(s)-'org'-'record'-'archived' order by s.position,s.id)
        from sections s where s.org=o and s.record=i and section_read(s,u)),'[]'),
      'attachments',coalesce((select jsonb_agg(to_jsonb(f)-'org'-'record'-'payload') from attachments f where f.org=o and f.record=i and
        (f.section is null or exists(select 1 from sections s where s.org=o and s.id=f.section and section_read(s,u)))),'[]'),
      'versions',coalesce((select jsonb_agg(v.version order by v.version desc) from
         (select rev.version from revisions rev where rev.org=o and rev.record=i
          and permission(o,u,'record.edit',target.department,target.facility) order by rev.version desc limit 20) v),'[]'),
      'rsvp',(select j.state from participants j where j.org=o and j.record=i and j.user_id=u),
      'rsvpCount',case when target.kind='event' then (select count(*) from participants j where j.org=o and j.record=i and j.state='going') end,
      'votes',case when target.kind='proposal' then (select jsonb_object_agg(v.choice,v.total) from
        (select v1.choice,count(*) total from votes v1 where v1.org=o and v1.record=i group by v1.choice) v) end);
  elsif a='attachment' then
    select * into item from attachments f where f.org=o and f.id=i and
      exists(select 1 from records r where r.org=o and r.id=f.record and can_read(r,u))
      and (f.section is null or exists(select 1 from sections s where s.org=o and s.id=f.section and s.record=f.record and section_read(s,u)));
    perform require(found,'Attachment unavailable');
    return jsonb_build_object('file_name',item.file_name,'mime',item.mime,'data',encode(item.payload,'base64'));
  elsif a='version' then
    select * into target from records r where r.org=o and r.id=i and can_read(r,u);
    perform require(found and owner(o,u),'Revision unavailable');
    select jsonb_build_object('version',v.version,'title',v.title,'body',v.body,'state',v.state,'captured_at',v.captured_at)
      into result from revisions v where v.org=o and v.record=i and v.version=(p->>'version')::integer and
      can_read(jsonb_populate_record(null::records,v.guard),u);
    return coalesce(result,'{}');
  elsif a='inbox' then
    return coalesce((select jsonb_agg(x) from (
      select to_jsonb(t)-'org'-'user_id' x from notifications t where t.org=o and t.user_id=u
      and (t.record is null or exists(select 1 from records r where r.org=o and r.id=t.record and can_read(r,u)))
      and (cursor_time is null or (t.created_at,t.id)<(cursor_time,cursor_id))
      order by t.created_at desc,t.id desc limit n
    ) q),'[]');
  elsif a='audit' then
    perform require(permission(o,u,'audit.read'));
    return coalesce((select jsonb_agg(x) from (
      select to_jsonb(t)-'org'-'actor' || jsonb_build_object('byline',
        (select m.character from members m where m.org=o and m.user_id=t.actor)) x
      from audit t where t.org=o and (search_text='' or position(lower(search_text) in lower(t.action))>0)
        and (t.action not like 'record.%' or exists(select 1 from records r where r.org=o and r.id=t.target and can_read(r,u)))
        and (t.action not like 'unit.%' or exists(select 1 from units x where x.org=o and x.id=t.target and unit_read(x,u)))
        and (cursor_time is null or (t.created_at,t.id)<(cursor_time,cursor_id))
      order by t.created_at desc,t.id desc limit n
    ) q),'[]');
  elsif a='reports' then
    perform require(permission(o,u,'moderation.manage'));
    return coalesce((select jsonb_agg(x) from (
      select to_jsonb(t)-'org'-'reporter' x from reports t where t.org=o and
        (t.record is null or exists(select 1 from records r where r.org=o and r.id=t.record and can_read(r,u)))
      order by t.created_at desc,t.id desc limit n
    ) q),'[]');
  end if;
  raise exception 'Unknown query' using errcode='22023';
end $$;

revoke all on function public.ops_query(jsonb) from public,anon,authenticated;
grant execute on function public.ops_query(jsonb) to authenticated;
