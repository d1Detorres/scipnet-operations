
create function public.ops_create(p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,ops as $$
declare
  u uuid:=actor(); o uuid; site uuid; dept uuid; rank_id uuid;
  template_name text:=coalesce(nullif(p->>'template',''),'standard');
  team text; short_code text; default_level smallint:=coalesce((p->>'clearance')::smallint,0);
  org_code text:=upper(trim(p->>'code'));
  teams text[];
begin
  perform require(u is not null);
  if default_level not between 0 and 5 or template_name not in ('standard','research','military','single','global','goc','chaos','blank')
    or length(coalesce(p->>'description',''))>1000 or length(coalesce(p->>'rules',''))>4000 then
    raise exception 'Invalid organization settings' using errcode='22023';
  end if;
  insert into organizations(owner,name,code,description,rules,template,visibility,approval,default_clearance)
  values(u,trim(p->>'name'),org_code,coalesce(p->>'description',''),coalesce(p->>'rules',''),template_name,
    coalesce(p->>'visibility','private'),coalesce((p->>'approval')::boolean,true),default_level)
  returning id into o;

  insert into clearances(org,level,position,label,color) values
    (o,0,0,'Official Use Only','#8b99a5'),(o,1,1,'Confidential','#71969c'),(o,2,2,'Restricted','#8da774'),
    (o,3,3,'Secret','#c39d61'),(o,4,4,'Top Secret','#d38069'),(o,5,5,'Thaumiel','#c25857');

  if nullif(trim(p->>'facility'),'') is not null then
    insert into units(org,kind,name,code,summary,details) values
    (o,'facility',trim(p->>'facility'),'HQ','Primary facility',jsonb_build_object('type','Containment and research')) returning id into site;
  elsif template_name<>'blank' then
    insert into units(org,kind,name,code,summary) values(o,'facility','Primary Site','HQ','Initial operations facility') returning id into site;
  end if;
  if template_name='global' then
    insert into units(org,kind,name,code) values(o,'facility','Regional Operations Center','ROC');
  end if;
  if site is not null and template_name<>'blank' then
    insert into units(org,kind,name,code,parent,details) values
       (o,'zone','Administration','A',site,jsonb_build_object('x',.1,'y',.14,'w',.34,'h',.29)),
       (o,'zone','Research Wing','B',site,jsonb_build_object('x',.51,'y',.14,'w',.36,'h',.29)),
       (o,'zone','Containment Wing','C',site,jsonb_build_object('x',.1,'y',.51,'w',.77,'h',.32));
  end if;
  teams:=case template_name
    when 'research' then array['Scientific Department','Medical Department','Ethics Committee','Records and Information Security Administration']
    when 'military' then array['Security Department','Mobile Task Forces','Logistics Department','Medical Department']
    when 'single' then array['Site Administration','Scientific Department','Security Department']
    when 'goc' then array['Assessment Division','Psychotronics Division','Strike Coordination','Council Secretariat']
    when 'chaos' then array['Logistics Cell','Research Cell','Liaison Cell']
    when 'blank' then array[]::text[]
    else array['Administrative Department','O5 Council','Ethics Committee','Scientific Department','Security Department','Mobile Task Forces',
         'Medical Department','Intelligence Agency','Internal Security Department','Engineering and Technical Services',
         'Logistics Department','Records and Information Security Administration','Department of External Affairs','Class-D Personnel Administration']
  end;
  foreach team in array teams loop
    short_code:=upper(array_to_string(array(select left(word,1) from unnest(string_to_array(team,' ')) word where lower(word) not in ('and','of')), ''));
    insert into units(org,kind,name,code) values(o,'department',team,short_code);
  end loop;
  select id into dept from units where org=o and kind='department' order by (name='Scientific Department') desc,name limit 1;
  if template_name<>'blank' then
    insert into units(org,kind,name,code,position) values(o,'rank','Personnel','PERS',10) returning id into rank_id;
    insert into units(org,kind,name,code,position) values(o,'rank','Supervisor','SUPV',20),(o,'rank','Director','DIR',30);
    if template_name in ('standard','global','research','military') then
      insert into units(org,kind,name,code,parent,position)
      select o,'rank',v.label,v.code,n.id,v.position from units n cross join
      (values ('Research Intern','RI',10),('Junior Researcher','JR',20),('Researcher','RE',30),('Senior Researcher','SR',40),('Lead Researcher','LR',50),('Research Supervisor','RS',60),('Scientific Director','SD',70)) v(label,code,position)
      where n.org=o and n.kind='department' and n.name='Scientific Department';
      insert into units(org,kind,name,code,parent,position)
      select o,'rank',v.label,v.code,n.id,v.position from units n cross join
      (values ('Security Cadet','SC',10),('Security Officer','SO',20),('Senior Security Officer','SSO',30),('Security Sergeant','SS',40),('Security Lieutenant','SL',50),('Security Captain','SCP',60),('Security Director','SCD',70)) v(label,code,position)
      where n.org=o and n.kind='department' and n.name='Security Department';
    end if;
    insert into units(org,kind,name,code,summary) values(o,'channel','General','GENERAL','Organization-wide roleplay coordination');
    insert into roles(org,name,permissions) values 
       (o,'Organization Administrator',allowed_permissions()),
       (o,'Personnel Manager',array['members.manage','applications.review','training.manage']),
       (o,'Document Administrator',array['record.create','record.edit','record.publish','record.access']),
       (o,'Event Coordinator',array['events.manage','announcements.send','operations.manage']),
       (o,'Site Director',array['facilities.manage','operations.manage','events.manage']),
       (o,'Moderator',array['moderation.manage','channels.manage']),
       (o,'Standard Personnel',array[]::text[]);
  end if;
  if template_name in ('standard','military','global') then
    insert into units(org,kind,name,code,summary,state) values
       (o,'task-force','Survey and Recovery','MTF SR-1','Fictional recovery and site survey','Ready');
  end if;
  update organizations set default_department=dept,default_rank=rank_id where id=o;
  insert into members(org,user_id,character,status,clearance,department,rank,facility)
     values(o,u,trim(p->>'character'),'active',5,dept,rank_id,site);
  insert into public.ops_signals(org,user_id) values(o,u);
  perform audit_event(o,u,'organization.create',o,'',jsonb_build_object('template',template_name));
  return jsonb_build_object('id',o);
end $$;

create function public.ops_join(p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,ops as $$
declare
  u uuid:=actor(); c text:=regexp_replace(upper(coalesce(p->>'code','')),'[^A-Z0-9]','','g');
  tick integer; ticket invites; config organizations; roster members;
  joined_status text; character_name text:=trim(coalesce(p->>'character',''));
begin
  perform require(u is not null);
  insert into join_limits(user_id,window_start,attempts) values(u,clock_timestamp(),1)
  on conflict(user_id) do update set
      attempts=case when join_limits.window_start>clock_timestamp()-interval '10 minutes' then least(join_limits.attempts+1,100) else 1 end,
      window_start=case when join_limits.window_start>clock_timestamp()-interval '10 minutes' then join_limits.window_start else clock_timestamp() end
  returning attempts into tick;
  if tick>12 then return jsonb_build_object('error','Too many attempts. Try again in ten minutes.'); end if;
  if length(c)<>12 or length(character_name) not between 2 and 72 then
    return jsonb_build_object('error','Enter a valid access code and character name.'); end if;
  select * into ticket from invites where digest=encode(sha256(convert_to(c,'UTF8')),'hex') for update;
  if not found or ticket.revoked or ticket.expires_at<=now() or ticket.uses>=ticket.max_uses then
    return jsonb_build_object('error','Access code unavailable.'); end if;
  select * into config from organizations where id=ticket.org for update;
  select * into roster from members where org=config.id and user_id=u;
  if found then
    if roster.status in ('active','pending') and (roster.membership_until is null or roster.membership_until>now()) then
      return jsonb_build_object('id',config.id,'status',roster.status);
    end if;
    return jsonb_build_object('error','Contact an organization administrator about membership.');
  end if;
  joined_status:=case when config.approval then 'pending' else 'active' end;
  insert into members(org,user_id,character,status,clearance,department,rank,membership_until)
    values(config.id,u,character_name,joined_status,config.default_clearance,config.default_department,config.default_rank,
      case when ticket.guest_hours is not null and not config.approval then now()+make_interval(hours=>ticket.guest_hours) end);
  insert into public.ops_signals(org,user_id) values(config.id,u);
  update invites set uses=uses+1 where id=ticket.id;
  perform audit_event(config.id,u,'membership.join',null,'',jsonb_build_object('status',joined_status));
  if config.approval then
    insert into records(org,kind,title,body,state,clearance,author,subject,details) values
      (config.id,'application','Organization membership',left(coalesce(p->>'application',''),2000),'Submitted',0,u,u,
       jsonb_build_object('membership',true,'guest_hours',ticket.guest_hours));
  end if;
  perform emit(config.id);
  return jsonb_build_object('id',config.id,'status',joined_status);
end $$;

create function public.ops_can_delete() returns boolean language sql stable security definer set search_path=pg_catalog,ops as $$
  select actor() is not null and not exists(select 1 from organizations where owner=actor())
$$;

revoke all on function public.ops_create(jsonb),public.ops_join(jsonb),public.ops_can_delete() from public,anon,authenticated;
grant execute on function public.ops_create(jsonb),public.ops_join(jsonb),public.ops_can_delete() to authenticated;
