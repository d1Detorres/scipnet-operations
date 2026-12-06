
alter table ops.revisions add column guard jsonb not null default '{}';

create function ops.kind_permission(k text) returns text language sql immutable set search_path=pg_catalog,ops as $$
  select case k when 'incident' then 'operations.manage' when 'operation' then 'operations.manage'
    when 'event' then 'events.manage' when 'announcement' then 'announcements.send'
    when 'application' then 'applications.review' when 'proposal' then 'governance.manage'
    when 'directive' then 'governance.manage' when 'message' then 'moderation.manage' else 'record.edit' end
$$;

create function ops.kind_states(k text) returns text[] language sql immutable set search_path=pg_catalog,ops as $$
  select case k
    when 'document' then array['Draft','Under review','Approved','Published','Classified','Declassified','Archived','Superseded']
    when 'anomaly' then array['Contained','Under observation','Uncontained','Missing','Transferred','Neutralized','Pending classification','Containment breach','Unknown']
    when 'incident' then array['Active','Monitoring','Resolved']
    when 'event' then array['Scheduled','Live','Completed','Canceled']
    when 'operation' then array['Planned','Deployed','Complete','Canceled']
    when 'application' then array['Submitted','Under review','Interview requested','Approved','Rejected','Withdrawn']
    when 'proposal' then array['Open','Adopted','Rejected','Withdrawn']
    else array['Published']
  end
$$;

create function ops.record_action(o uuid,u uuid,p jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,ops as $$
declare
  a text:=p->>'action'; i uuid:=(p->>'id')::uuid; r records; s sections;
  part uuid:=(p->>'section')::uuid; f attachments; person members;
  dep uuid; division_id uuid; site uuid; force_id uuid; rank_id uuid; role_id uuid; channel_id uuid;
  k text:=p->>'kind'; lvl smallint; next_state text; requested_state text:=p->>'state'; format text;
  member_target uuid; name text; raw jsonb:=coalesce(p->'details','{}'); d jsonb;
  text_body text:=coalesce(p->>'body',''); note text:=left(coalesce(p->>'reason',''),500);
  version_number integer; mime_type text; packet bytea; reference records; old_row revisions;
  site_status text;
begin
  if i is not null then
    select * into r from records x where x.org=o and x.id=i for update;
    perform require(found,'Record unavailable');
    k:=r.kind;
  end if;
  if a='record_recover' then
    perform require(i is not null and owner(o,u));
    delete from access x where x.org=o and x.record=i and x.user_id=u and x.effect='deny';
    perform audit_event(o,u,'record.recovery',i,note);
    perform emit(o,null,u);
    return jsonb_build_object('ok',true);
  end if;
  if i is not null then perform require(can_read(r,u),'Record unavailable'); end if;

  if a='record_save' then
    perform require(k in ('document','anomaly','incident','event','operation','announcement','application','directive','proposal','message'),'Invalid record type');
    dep:=case when p ? 'department' then (p->>'department')::uuid else r.department end;
    division_id:=case when p ? 'division' then (p->>'division')::uuid else r.division end;
    site:=case when p ? 'facility' then (p->>'facility')::uuid else r.facility end;
    force_id:=case when p ? 'task_force' then (p->>'task_force')::uuid else r.task_force end;
    rank_id:=case when p ? 'rank' then (p->>'rank')::uuid else r.rank end;
    role_id:=case when p ? 'role' then (p->>'role')::uuid else r.role end;
    channel_id:=case when i is null then (p->>'channel')::uuid else r.channel end;
    lvl:=coalesce((p->>'clearance')::smallint,r.clearance,0);
    perform check_ref(o,dep,'department'); perform check_ref(o,division_id,'division'); perform check_ref(o,site,'facility');
    perform check_ref(o,force_id,'task-force'); perform check_ref(o,rank_id,'rank'); perform check_ref(o,channel_id,'channel');
    perform require(role_id is null or exists(select 1 from roles rb where rb.org=o and rb.id=role_id),'Invalid role filter');
    perform require(exists(select 1 from clearances c where c.org=o and c.level=lvl and c.position<=effective(o,u)),'Clearance outside your authority');
    if i is null then
      if k='application' then
        member_target:=u;
      elsif k='message' then
        perform require(channel_read(o,channel_id,u),'Channel unavailable');
        if exists(select 1 from records m join units h on h.org=o and h.id=channel_id where m.org=o and m.channel=channel_id
          and m.author=u and m.created_at>clock_timestamp()-make_interval(secs=>greatest(2,coalesce((h.details->>'slow')::integer,0)))) then
          raise exception 'Wait before sending another message' using errcode='22023';
        end if;
        perform require(length(trim(text_body)) between 1 and 3000,'Enter a message up to 3000 characters');
      else
        perform require(permission(o,u,case when k in ('document','anomaly') then 'record.create' else kind_permission(k) end,dep,site));
      end if;
      if k in ('application','message') then
        perform require(lvl=0 and dep is null and division_id is null and site is null and force_id is null and rank_id is null and role_id is null);
      else
        perform require(gate(o,u,lvl,dep,division_id,null,rank_id,force_id,role_id),'You must satisfy the access requirements to create this record');
      end if;
    else
      perform require((p->>'version')::integer=r.version,'Another editor changed this record. Reload the current revision.');
      if k='application' then
        perform require(r.author=u and requested_state='Withdrawn' or permission(o,u,'applications.review',r.department,r.facility));
      elsif k='message' then
        perform require(r.author=u);
        perform require(length(trim(text_body)) between 1 and 3000 or not (p ? 'body'),'Enter a message up to 3000 characters');
      else
        perform require((r.author=u and k in ('document','anomaly') and permission(o,u,'record.create',r.department,r.facility) and permission(o,u,'record.create',dep,site))
          or (permission(o,u,kind_permission(k),r.department,r.facility) and permission(o,u,kind_permission(k),dep,site)));
      end if;
      if (lvl,dep,division_id,force_id,rank_id,role_id,site) is distinct from (r.clearance,r.department,r.division,r.task_force,r.rank,r.role,r.facility)
        or (p ? 'details' and coalesce((raw->>'require_facility')::boolean,false) is distinct from coalesce((r.details->>'require_facility')::boolean,false)) then
        perform require(permission(o,u,'record.access',r.department,r.facility) and permission(o,u,'record.access',dep,site)
          and gate(o,u,lvl,dep,division_id,null,rank_id,force_id,role_id),'Cannot change the access policy');
      end if;
      member_target:=r.subject;
    end if;
    name:=coalesce(nullif(trim(p->>'title'),''),r.title,case when k='message' then 'Channel message' end);
    format:=coalesce(p->>'template',r.template,'Custom document');
    next_state:=coalesce(requested_state,r.state,(kind_states(k))[1]);
    if not(next_state=any(kind_states(k))) then raise exception 'Invalid record state' using errcode='22023'; end if;
    if k='document' and next_state is distinct from r.state and next_state not in ('Draft','Under review') then
      perform require(permission(o,u,'record.publish',dep,site));
    end if;
    if k='application' then
      if i is null then perform require(next_state='Submitted');
      elsif r.details->>'membership'='true' then perform require(next_state=r.state,'Review membership from the roster'); end if;
    end if;
    if k='directive' and next_state='Published' then perform require(permission(o,u,'governance.manage',dep,site)); end if;
    if length(text_body)>60000 or length(coalesce(format,''))>80 then raise exception 'Record text exceeds the field limit' using errcode='22023'; end if;
    d:=jsonb_build_object('object_class',left(raw->>'object_class',60),'containment',left(raw->>'containment',60),
      'risk',left(raw->>'risk',60),'disruption',left(raw->>'disruption',60),'severity',left(raw->>'severity',30),
      'phase',left(raw->>'phase',80),'type',left(raw->>'type',80),
      'threshold',least(100,greatest(1,coalesce((raw->>'threshold')::int,51))),
      'require_facility',coalesce((raw->>'require_facility')::boolean,false));
    if raw->>'source' is not null then
      perform require(k='anomaly' and raw->>'source' ~ '^https://(scp-wiki\.wikidot\.com|scpwiki\.com)/[a-z0-9:-]+$'
        and raw->>'license'='CC BY-SA 3.0' and length(coalesce(raw->>'author_credit','')) between 1 and 300,'Valid SCP attribution required');
      d:=d||jsonb_build_object('source',raw->>'source','license',raw->>'license','author_credit',left(raw->>'author_credit',300),
        'modifications','Private roleplay adaptation');
    end if;
    if i is not null and (k='application' and r.details->>'membership'='true' or not(p ? 'details')) then d:=r.details; end if;
    if coalesce((d->>'require_facility')::boolean,false) then
      perform require(site is not null and exists(select 1 from members m where m.org=o and m.user_id=u and m.facility=site),'Select your assigned facility for this access rule');
    end if;
    if k='proposal' and i is not null and next_state='Adopted' and next_state is distinct from r.state then
      perform require((select coalesce(count(*) filter(where choice='yes')*100.0/nullif(count(*) filter(where choice<>'abstain'),0),0)
        from votes v where v.org=o and v.record=i)>=coalesce((r.details->>'threshold')::int,51),'Voting threshold not met');
    end if;
    if i is null then
      insert into records(org,kind,title,identifier,template,body,state,clearance,department,division,facility,rank,task_force,role,channel,author,subject,
        details,starts_at,ends_at)
      values(o,k,name,left(coalesce(p->>'identifier',''),36),format,text_body,next_state,lvl,dep,division_id,site,rank_id,force_id,role_id,channel_id,u,member_target,
        d,(p->>'starts_at')::timestamptz,(p->>'ends_at')::timestamptz) returning id,version into i,version_number;
    else
      insert into revisions(org,record,version,authored_by,title,body,state,guard)
        values(o,i,r.version,u,r.title,r.body,r.state,to_jsonb(r)-'searchable'-'title'-'body');
      update records x set title=name,identifier=left(coalesce(p->>'identifier',r.identifier),36),template=format,
        body=case when p ? 'body' then text_body else r.body end,state=next_state,clearance=lvl,department=dep,division=division_id,
        facility=site,rank=rank_id,task_force=force_id,role=role_id,details=d,
        starts_at=case when p ? 'starts_at' then (p->>'starts_at')::timestamptz else r.starts_at end,
        ends_at=case when p ? 'ends_at' then (p->>'ends_at')::timestamptz else r.ends_at end,
        updated_at=clock_timestamp(),version=r.version+1 where x.org=o and x.id=i returning version into version_number;
    end if;
    site_status:=p->>'facility_state';
    if site_status is not null then
      perform require(k='incident' and site is not null and site_status in ('Operational','Lockdown','Restricted','Evacuated')
        and permission(o,u,'facilities.manage',null,site),'Facility status change unavailable');
      perform require(exists(select 1 from members m where m.org=o and m.user_id=u and gate(o,u,lvl)
        and lvl=0 and dep is null and division_id is null and force_id is null and rank_id is null and role_id is null
        and not coalesce((d->>'require_facility')::boolean,false)),'Change facility status from the facility page for classified incidents');
      update units x set state=site_status where x.org=o and x.id=site and x.kind='facility';
      perform audit_event(o,u,'unit.status',site,note,jsonb_build_object('state',site_status));
    end if;
    if (k in ('incident','operation','announcement','event','directive') and (r.id is null or r.state is distinct from next_state)) then
      insert into notifications(org,user_id,record,category,message)
      select o,m.user_id,i,k,'An authorized operations record was updated.'
      from members m join records y on y.org=o and y.id=i where m.org=o and m.user_id<>u and can_read(y,m.user_id);
    end if;
    if k='application' and i=r.id and r.state is distinct from next_state then
      perform notify(o,member_target,'Applications','Your application status was updated.',i);
      perform emit(o,null,member_target);
    end if;
    perform audit_event(o,u,'record.save',i,note,jsonb_build_object('version',version_number));
    perform emit(o,i);
    return jsonb_build_object('id',i,'version',version_number);
  elsif a in ('section_save','section_archive','attachment_save','attachment_remove','record_archive','record_restore','record_access','rsvp','vote','report','report_resolve') then
    perform require(i is not null,'Record unavailable');
    if a='rsvp' then
      perform require(k='event' and r.state in ('Scheduled','Live') and requested_state in ('going','declined'));
      insert into participants(org,record,user_id,state) values(o,i,u,requested_state)
      on conflict(org,record,user_id) do update set state=excluded.state;
      perform emit(o,i);
      return jsonb_build_object('ok',true);
    elsif a='vote' then
      perform require(k='proposal' and r.state='Open' and requested_state in ('yes','no','abstain'));
      insert into votes(org,record,voter,choice) values(o,i,u,requested_state)
      on conflict(org,record,voter) do update set choice=excluded.choice,cast_at=now();
      perform emit(o,i);
      return jsonb_build_object('ok',true);
    elsif a='report' then
      perform require(length(trim(note))>=3,'Include a reason for the report');
      insert into reports(org,reporter,record,reason) values(o,u,i,note);
      perform audit_event(o,u,'record.report',i,'');
      return jsonb_build_object('ok',true);
    elsif a='report_resolve' then
      perform require(permission(o,u,'moderation.manage'));
      update reports x set state='Reviewed' where x.org=o and x.record=i and x.id=(p->>'report_id')::uuid;
      perform require(found,'Report unavailable');
    elsif a='record_access' then
      perform require(permission(o,u,'record.access',r.department,r.facility));
      select * into person from members m where m.org=o and m.personnel_id=(p->>'personnel')::uuid;
      perform require(found and requested_state in ('allow','deny'),'Invalid access exception');
      if coalesce((p->>'remove')::boolean,false) then
        delete from access z where z.org=o and z.user_id=person.user_id and z.record=i and z.effect=requested_state;
      else
        insert into access(org,record,user_id,effect,expires_at) values(o,i,person.user_id,requested_state,(p->>'expires_at')::timestamptz)
        on conflict(org,record,user_id,effect) do update set expires_at=excluded.expires_at;
      end if;
      perform emit(o,null,person.user_id);
    else
      perform require(permission(o,u,kind_permission(k),r.department,r.facility)
        or (k in ('document','anomaly') and r.author=u and permission(o,u,'record.create',r.department,r.facility))
        or (a='record_archive' and k='message' and r.author=u));
      if a='record_archive' then
        perform emit(o,i);
        update records x set archived=true,updated_at=now(),version=version+1 where x.org=o and x.id=i;
      elsif a='record_restore' then
        perform require(owner(o,u));
        select * into old_row from revisions v where v.org=o and v.record=i and v.version=(p->>'version')::integer;
        perform require(found and can_read(jsonb_populate_record(null::records,old_row.guard),u),'Revision unavailable');
        insert into revisions(org,record,version,authored_by,title,body,state,guard)
          values(o,i,r.version,u,r.title,r.body,r.state,to_jsonb(r)-'searchable'-'title'-'body');
        update records x set title=old_row.title,body=old_row.body,updated_at=now(),version=r.version+1 where x.org=o and x.id=i;
      else
        if part is not null then
          select * into s from sections x where x.org=o and x.record=i and x.id=part for update;
          perform require(found and section_read(s,u),'Section unavailable');
        end if;
        if a='section_save' then
          lvl:=coalesce((p->>'clearance')::smallint,s.clearance,r.clearance);
          dep:=(p->>'department')::uuid; role_id:=(p->>'role')::uuid;
          perform check_ref(o,dep,'department');
          perform require(gate(o,u,lvl,dep,null,null,null,null,role_id),'You must satisfy the section requirements');
          perform require(length(text_body)<=40000);
          if part is null then
            insert into sections(org,record,heading,body,position,clearance,department,role) values(o,i,trim(p->>'title'),text_body,
              coalesce((p->>'position')::int,0),lvl,dep,role_id) returning id into part;
          else
            update sections x set heading=trim(p->>'title'),body=text_body,position=coalesce((p->>'position')::int,x.position),
              clearance=lvl,department=dep,role=role_id where x.org=o and x.id=part;
          end if;
        elsif a='section_archive' then
          perform require(part is not null,'Section unavailable');
          update sections x set archived=true where x.org=o and x.id=part;
        elsif a='attachment_save' then
          perform require(length(coalesce(p->>'data','')) between 4 and 1400000,'Choose a file under 1 MiB');
          packet:=decode(p->>'data','base64'); mime_type:=p->>'mime';
          perform require(mime_type='text/plain' or (mime_type='image/png' and encode(substring(packet from 1 for 8),'hex')='89504e470d0a1a0a')
            or (mime_type='image/jpeg' and encode(substring(packet from 1 for 3),'hex')='ffd8ff'),'Select a PNG, JPEG, or plain-text file');
          if mime_type='text/plain' then perform convert_from(packet,'UTF8'); end if;
          insert into attachments(org,record,section,file_name,mime,payload) values(o,i,part,left(regexp_replace(p->>'file_name','[[:cntrl:]/\\]','_','g'),120),mime_type,packet);
        elsif a='attachment_remove' then
          select * into f from attachments x where x.org=o and x.record=i and x.id=(p->>'file')::uuid;
          perform require(found and (f.section is null or exists(select 1 from sections x where x.org=o and x.id=f.section and section_read(x,u))));
          delete from attachments x where x.org=o and x.id=f.id;
        end if;
      end if;
    end if;
    perform audit_event(o,u,'record.'||a,i,note);
    perform emit(o,i);
    return jsonb_build_object('id',i,'section',part);
  end if;
  raise exception 'Unknown record operation' using errcode='22023';
end $$;

create function public.ops_command(p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,ops as $$
declare
  u uuid:=actor(); o uuid:=(p->>'org')::uuid; a text:=p->>'action'; i uuid:=(p->>'id')::uuid;
begin
  perform require(active(o,u));
  if a='inbox_read' then
    update notifications t set read_at=clock_timestamp()
    where t.org=o and (i is null or t.id=i) and t.user_id=u and t.read_at is null
    and (t.record is null or exists(select 1 from records r where r.org=o and r.id=t.record and can_read(r,u)));
    perform emit(o,null,u);
    return jsonb_build_object('ok',true);
  elsif a in ('org_update','invite_create','invite_revoke','self_update','member_update','transfer','role_assign','qualify','mute','unmute',
    'role_save','role_delete','clearance_save','clearance_delete','unit_save','unit_archive','channel_member') then
    -- Serializes ownership, permission changes, and scoped writes within a tenant.
    perform id from organizations where id=o for update;
    perform require(active(o,u));
    return admin_action(o,u,p);
  end if;
  perform id from organizations where id=o for key share;
  perform require(active(o,u));
  return record_action(o,u,p);
end $$;

revoke all on function public.ops_command(jsonb) from public,anon,authenticated;
grant execute on function public.ops_command(jsonb) to authenticated;
