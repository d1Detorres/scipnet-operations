
create function ops.admin_action(o uuid,u uuid,p jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,ops as $$
declare
  a text:=p->>'action'; i uuid:=(p->>'id')::uuid; config organizations;
  person members; owner_member members; n units; kind_name text:=p->>'kind'; need text;
  dep uuid; site uuid; division_id uuid; rank_id uuid; force_id uuid; role_id uuid:=(p->>'role')::uuid;
  t uuid; sid uuid; lvl smallint; temp smallint; until_at timestamptz; hold_until timestamptz;
  role_names text[]; access_code text; returned jsonb; guest integer; was_status text; next_status text;
  raw jsonb; fields jsonb; reason text:=left(coalesce(p->>'reason',''),500);
begin
  select * into config from organizations g where g.id=o;
  if a='org_update' then
    perform require(owner(o,u));
    if length(coalesce(p->>'description',''))>1000 or length(coalesce(p->>'rules',''))>4000 then
      raise exception 'Organization description or rules are too long' using errcode='22023';
    end if;
    dep:=(p->>'default_department')::uuid; rank_id:=(p->>'default_rank')::uuid;
    perform check_ref(o,dep,'department'); perform check_ref(o,rank_id,'rank');
    if rank_id is not null and exists(select 1 from units r where r.id=rank_id and r.org=o and r.parent is not null and r.parent is distinct from dep) then
      raise exception 'Select a rank that belongs to the default department' using errcode='22023';
    end if;
    lvl:=coalesce((p->>'default_clearance')::smallint,config.default_clearance);
    perform require(exists(select 1 from clearances c where c.org=o and c.level=lvl),'Invalid clearance');
    update organizations set name=coalesce(trim(p->>'name'),name), code=coalesce(upper(trim(p->>'code')),code),
      description=coalesce(p->>'description',description),rules=coalesce(p->>'rules',rules),
      visibility=coalesce(p->>'visibility',visibility),approval=coalesce((p->>'approval')::boolean,approval),
      accent=coalesce(p->>'accent',accent),default_department=dep,default_rank=rank_id,default_clearance=lvl where id=o;
    perform audit_event(o,u,'organization.update',o,reason);
    perform emit(o);
  elsif a='invite_create' then
    perform require(permission(o,u,'invitations.manage'));
    until_at:=(p->>'expires_at')::timestamptz; guest:=(p->>'guest_hours')::integer;
    perform require(until_at is null or until_at>now(),'Expiry must be in the future');
    access_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
    insert into invites(org,digest,label,expires_at,guest_hours,max_uses)
      values(o,encode(sha256(convert_to(access_code,'UTF8')),'hex'),left(coalesce(nullif(trim(p->>'label'),''),'Group access'),80),
        until_at,guest,(p->>'max_uses')::integer) returning id into sid;
    perform audit_event(o,u,'invitation.create',sid,reason);
    return jsonb_build_object('id',sid,'code',substr(access_code,1,6)||'-'||substr(access_code,7));
  elsif a='invite_revoke' then
    perform require(permission(o,u,'invitations.manage'));
    update invites set revoked=true where org=o and id=i and not revoked;
    perform require(found,'Invitation unavailable');
    perform audit_event(o,u,'invitation.revoke',i,reason);
  elsif a='self_update' then
    if p ? 'duty' and coalesce(p->>'duty','') not in ('On duty','Off duty','Available','Busy','Deployed','In training','On leave','Missing','Deceased in roleplay')
      and not exists(select 1 from units n1 where n1.org=o and n1.kind='department' and n1.details->'duty_labels' ? (p->>'duty')) then
      raise exception 'Invalid duty status' using errcode='22023';
    end if;
    update members set character=coalesce(trim(p->>'character'),character),callsign=coalesce(left(trim(p->>'callsign'),36),callsign),
      duty=coalesce(p->>'duty',duty),biography=coalesce(left(p->>'biography',4000),biography),
      visibility=coalesce(p->>'visibility',visibility) where org=o and user_id=u;
    perform emit(o);
  elsif a in ('member_update','transfer','role_assign','qualify','mute','unmute') then
    select * into person from members m where m.org=o and m.personnel_id=i for update;
    perform require(found,'Personnel record unavailable');
    if a in ('mute','unmute') then
      perform require(member_visible(person,u) and person.user_id<>u);
      if a='mute' then insert into mutes(org,viewer,muted) values(o,u,person.user_id) on conflict do nothing;
      else delete from mutes m where m.org=o and m.viewer=u and m.muted=person.user_id; end if;
      perform emit(o,null,u);
    elsif a='transfer' then
      perform require(owner(o,u) and person.user_id<>u and active(o,person.user_id)
        and person.membership_until is null,'Eligible active, permanent personnel required');
      perform require((p->>'confirm')=config.code,'Enter the organization abbreviation to confirm ownership transfer');
      select * into owner_member from members m where m.org=o and m.user_id=u for update;
      update organizations set owner=person.user_id where id=o;
      perform audit_event(o,u,'organization.transfer',i,reason,jsonb_build_object('from',owner_member.personnel_id,'to',i));
      perform notify(o,person.user_id,'Administration','Organization ownership transferred to you.');
      perform emit(o);
    elsif a='role_assign' then
      perform require(owner(o,u) and person.user_id<>u and active(o,person.user_id));
      dep:=(p->>'scope')::uuid;
      perform require(dep is null or exists(select 1 from units n1 where n1.org=o and n1.id=dep
        and n1.kind in ('department','facility') and not n1.archived),'Invalid delegation scope');
      perform require(exists(select 1 from roles b where b.org=o and b.id=role_id),'Invalid role');
      if coalesce((p->>'remove')::boolean,false) then
        delete from assignments b where b.org=o and b.user_id=person.user_id and b.role=role_id and b.scope is not distinct from dep;
      else
        insert into assignments(org,user_id,role,scope) values(o,person.user_id,role_id,dep) on conflict do nothing;
      end if;
      perform audit_event(o,u,'role.assignment',i,reason,jsonb_build_object('role',role_id,'scope',dep,'revoke',coalesce((p->>'remove')::boolean,false)));
      perform notify(o,person.user_id,'Administration','Your administrative role assignments were changed.');
      perform emit(o,null,person.user_id);
    elsif a='qualify' then
      perform require(permission(o,u,'training.manage',person.department,person.facility) and person.user_id<>u);
      t:=(p->>'training')::uuid; perform check_ref(o,t,'training'); perform require(t is not null);
      if coalesce((p->>'remove')::boolean,false) then
        update qualifications q set revoked=true where q.org=o and q.user_id=person.user_id and q.training=t and not q.revoked;
      else
        insert into qualifications(org,user_id,training,expires_at) values(o,person.user_id,t,(p->>'expires_at')::timestamptz);
      end if;
      perform audit_event(o,u,'personnel.qualification',i,reason,jsonb_build_object('training',t));
      perform notify(o,person.user_id,'Training','Your qualifications were updated.');
      perform emit(o,null,person.user_id);
    else
      perform require(person.user_id<>u and person.user_id<>config.owner,'You cannot administer yourself or the owner');
      perform require(permission(o,u,'members.manage',person.department,person.facility)
        or (person.status='pending' and permission(o,u,'applications.review',person.department,person.facility)));
      perform require(owner(o,u) or not exists(select 1 from assignments x join roles b on b.org=x.org and b.id=x.role
        where x.org=o and x.user_id=person.user_id and cardinality(b.permissions)>0),'Owner review is required for delegated personnel');
      dep:=case when p ? 'department' then (p->>'department')::uuid else person.department end;
      division_id:=case when p ? 'division' then (p->>'division')::uuid else person.division end;
      site:=case when p ? 'facility' then (p->>'facility')::uuid else person.facility end;
      rank_id:=case when p ? 'rank' then (p->>'rank')::uuid else person.rank end;
      force_id:=case when p ? 'task_force' then (p->>'task_force')::uuid else person.task_force end;
      lvl:=coalesce((p->>'clearance')::smallint,person.clearance);
      temp:=case when p ? 'temporary_clearance' then (p->>'temporary_clearance')::smallint else person.temporary_clearance end;
      until_at:=case when p ? 'clearance_until' then (p->>'clearance_until')::timestamptz else person.clearance_until end;
      next_status:=coalesce(p->>'status',person.status); was_status:=person.status;
      perform require(owner(o,u) or permission(o,u,'members.manage',dep,site)
        or (person.status='pending' and (p-ARRAY['action','org','id','status','reason'])='{}' and permission(o,u,'applications.review',person.department,person.facility)));
      perform require(owner(o,u) or (lvl=person.clearance and temp is not distinct from person.temporary_clearance and
        until_at is not distinct from person.clearance_until),'Only the owner can change clearance');
      perform require(temp is null or until_at>now(),'Set a future expiry for temporary clearance');
      if next_status not in ('pending','active','suspended','removed') then raise exception 'Invalid membership state' using errcode='22023'; end if;
      perform check_ref(o,dep,'department'); perform check_ref(o,division_id,'division'); perform check_ref(o,site,'facility');
      perform check_ref(o,rank_id,'rank'); perform check_ref(o,force_id,'task-force');
      if exists(select 1 from units x where x.org=o and (x.id=division_id or x.id=rank_id)
        and x.parent is not null and x.parent is distinct from dep) then
        raise exception 'Rank and division must belong to the selected department' using errcode='22023';
      end if;
      if rank_id is distinct from person.rank and rank_id is not null then
        select * into n from units x where x.org=o and x.id=rank_id;
        t:=(n.details->>'required_training')::uuid;
        if t is not null and not exists(select 1 from qualifications q where q.org=o and q.user_id=person.user_id
          and q.training=t and not q.revoked and (q.expires_at is null or q.expires_at>now())) then
          perform require(owner(o,u) and coalesce((p->>'override')::boolean,false) and length(reason)>0,'Rank requires an active qualification');
        end if;
      end if;
      hold_until:=person.membership_until;
      if was_status='pending' and next_status='active' then
        select (r.details->>'guest_hours')::integer into guest from records r where r.org=o and r.kind='application' and r.subject=person.user_id
           and r.details->>'membership'='true' order by r.created_at desc limit 1;
        if guest is not null then hold_until:=now()+make_interval(hours=>guest); end if;
      end if;
      if was_status='pending' and next_status in ('active','removed') then
        update records set state=case when next_status='active' then 'Approved' else 'Rejected' end,updated_at=now(),version=version+1
          where org=o and kind='application' and subject=person.user_id and details->>'membership'='true';
      end if;
      update members set department=dep,division=division_id,facility=site,rank=rank_id,task_force=force_id,clearance=lvl,
        temporary_clearance=temp,clearance_until=case when temp is null then null else until_at end,
        status=next_status,membership_until=hold_until
      where org=o and user_id=person.user_id;
      if next_status in ('removed','suspended') then delete from assignments x where x.org=o and x.user_id=person.user_id; end if;
      perform audit_event(o,u,'personnel.update',i,reason,jsonb_build_object('before',
        jsonb_build_object('status',was_status,'rank',person.rank,'clearance',person.clearance,'department',person.department,'facility',person.facility),
        'after',jsonb_build_object('status',next_status,'rank',rank_id,'clearance',lvl,'department',dep,'facility',site)));
      perform notify(o,person.user_id,'Personnel','Your personnel assignment or access was updated.');
      perform emit(o);
    end if;
  elsif a in ('role_save','role_delete') then
    perform require(owner(o,u));
    if a='role_save' then
      select coalesce(array_agg(distinct entry),'{}') into role_names from jsonb_array_elements_text(coalesce(p->'permissions','[]')) entry;
      perform require(role_names<@allowed_permissions(),'Invalid permission');
      if i is null then insert into roles(org,name,permissions) values(o,trim(p->>'name'),role_names) returning id into i;
      else update roles set name=trim(p->>'name'),permissions=role_names where org=o and id=i; perform require(found,'Role unavailable'); end if;
    else
      delete from roles b where b.org=o and b.id=i; perform require(found,'Role unavailable or in use');
    end if;
    perform audit_event(o,u,a,i,reason); perform emit(o);
    return jsonb_build_object('id',i);
  elsif a in ('clearance_save','clearance_delete') then
    perform require(owner(o,u));
    lvl:=(p->>'level')::smallint;
    if a='clearance_delete' then
      perform require(lvl<>0 and config.default_clearance<>lvl,'The baseline and default clearances are required');
      delete from clearances c where c.org=o and c.level=lvl; perform require(found,'Clearance not found or in use');
    else
      insert into clearances(org,level,position,label,color) values(o,lvl,(p->>'position')::int,trim(p->>'label'),p->>'color')
      on conflict(org,level) do update set position=excluded.position,label=excluded.label,color=excluded.color;
    end if;
    perform audit_event(o,u,a,null,reason,jsonb_build_object('level',lvl)); perform emit(o);
  elsif a in ('unit_save','unit_archive','channel_member') then
    if i is not null then
      select * into n from units k where k.org=o and k.id=i for update;
      perform require(found,'Unit unavailable'); kind_name:=n.kind;
    end if;
    need:=case kind_name when 'facility' then 'facilities.manage' when 'zone' then 'facilities.manage'
      when 'task-force' then 'taskforces.manage' when 'channel' then 'channels.manage' when 'training' then 'training.manage'
      when 'department' then 'hierarchy.manage' when 'division' then 'hierarchy.manage' when 'rank' then 'hierarchy.manage' end;
    perform require(need is not null and (i is null or unit_read(n,u) or owner(o,u)));
    raw:=coalesce(p->'details','{}');
    fields:=jsonb_build_object('type',left(raw->>'type',90),'location',left(raw->>'location',120),'visibility',case when raw->>'visibility'='private' then 'private' else 'open' end,
      'x',coalesce((raw->>'x')::numeric,.15),'y',coalesce((raw->>'y')::numeric,.18),'w',coalesce((raw->>'w')::numeric,.36),'h',coalesce((raw->>'h')::numeric,.3),
      'required_training',nullif(raw->>'required_training','')::uuid,'slow',least(90,greatest(0,coalesce((raw->>'slow')::integer,0))));
    perform check_ref(o,(fields->>'required_training')::uuid,'training');
    t:=case when a='unit_save' and p ? 'parent' then (p->>'parent')::uuid else n.parent end;
    if kind_name='zone' then perform check_ref(o,t,'facility'); perform require(t is not null,'Assign the zone to a facility');
    elsif kind_name in ('rank','division') then perform check_ref(o,t,'department'); end if;
    if kind_name in ('facility','zone') then
      sid:=case when kind_name='facility' then i else t end;
      perform require(permission(o,u,need,null,sid));
      if kind_name='zone' and n.parent is distinct from t and n.parent is not null then perform require(permission(o,u,need,null,n.parent)); end if;
    else
      dep:=case when kind_name='department' then i when kind_name in ('rank','division') then t end;
      perform require(permission(o,u,need,dep,null));
      if kind_name in ('rank','division') and n.parent is distinct from t and n.parent is not null then perform require(permission(o,u,need,n.parent,null)); end if;
    end if;
    if a='channel_member' then
      perform require(kind_name='channel');
      select * into person from members m where m.org=o and m.personnel_id=(p->>'personnel')::uuid and active(o,m.user_id);
      perform require(found,'Eligible personnel required');
      if coalesce((p->>'remove')::boolean,false) then
        delete from channel_members c where c.org=o and c.channel=i and c.user_id=person.user_id;
      else
        insert into channel_members(org,channel,user_id) values(o,i,person.user_id) on conflict do nothing;
      end if;
      perform emit(o,null,person.user_id);
    elsif a='unit_archive' then
      perform require(i is not null);
      update units set archived=true where id=i and org=o;
      if kind_name='facility' then update units set archived=true where org=o and parent=i and kind='zone'; end if;
    elsif i is null then
      insert into units(org,kind,name,code,summary,state,parent,clearance,position,details)
      values(o,kind_name,trim(p->>'name'),left(coalesce(p->>'code',''),36),left(coalesce(p->>'summary',''),1500),
        left(coalesce(p->>'state','Operational'),60),t,coalesce((p->>'clearance')::smallint,0),coalesce((p->>'position')::int,0),fields) returning id into i;
      if kind_name='channel' and fields->>'visibility'='private' then insert into channel_members values(o,i,u); end if;
    else
      perform require(not n.archived);
      update units set name=coalesce(trim(p->>'name'),name),code=left(coalesce(p->>'code',code),36),summary=left(coalesce(p->>'summary',summary),1500),
        state=left(coalesce(p->>'state',state),60),parent=t,clearance=coalesce((p->>'clearance')::smallint,clearance),
        position=coalesce((p->>'position')::int,position),details=case when p ? 'details' then fields else n.details end
      where org=o and id=i;
    end if;
    perform audit_event(o,u,'unit.'||a,i,reason,jsonb_build_object('kind',kind_name));
    update public.ops_signals b set revision=b.revision+1
      where b.org=o and exists(select 1 from units x where x.org=o and x.id=i and unit_read(x,b.user_id));
    return jsonb_build_object('id',i);
  else raise exception 'Unknown administration action' using errcode='22023';
  end if;
  return coalesce(returned,jsonb_build_object('ok',true));
end $$;
