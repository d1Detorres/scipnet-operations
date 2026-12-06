
-- Private relations are exposed only through the explicitly granted RPC surface.
create schema ops;
revoke all on schema ops from public, anon, authenticated;

create table ops.organizations (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 80),
  code text not null check (code ~ '^[A-Z0-9-]{2,12}$'),
  description text not null default '',
  rules text not null default '',
  template text not null default 'standard',
  visibility text not null default 'private' check (visibility in ('private','public')),
  approval boolean not null default true,
  accent text not null default '#ad4247' check (accent ~ '^#[0-9a-fA-F]{6}$'),
  default_clearance smallint not null default 0,
  default_department uuid,
  default_rank uuid,
  created_at timestamptz not null default now()
);

create table ops.clearances (
  org uuid not null references ops.organizations(id) on delete cascade,
  level smallint not null check (level between 0 and 1000),
  position integer not null,
  label text not null check (length(label) between 1 and 64),
  color text not null default '#9c6e60' check (color ~ '^#[0-9a-fA-F]{6}$'),
  primary key(org,level),
  unique(org,position) deferrable initially deferred
);

create table ops.units (
  id uuid primary key default gen_random_uuid(),
  org uuid not null references ops.organizations(id) on delete cascade,
  kind text not null check (kind in ('department','division','rank','facility','zone','task-force','channel','training')),
  name text not null check (length(name) between 1 and 100),
  code text not null default '',
  summary text not null default '',
  state text not null default 'Operational',
  parent uuid,
  clearance smallint not null default 0,
  position integer not null default 0,
  details jsonb not null default '{}',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique(org,id),
  foreign key(org,parent) references ops.units(org,id),
  foreign key(org,clearance) references ops.clearances(org,level)
);
create index units_listing on ops.units(org,kind,name,id) where not archived;

create table ops.members (
  org uuid not null references ops.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  personnel_id uuid not null default gen_random_uuid(),
  character text not null check (length(character) between 2 and 72),
  callsign text not null default '',
  status text not null default 'pending' check (status in ('pending','active','suspended','removed')),
  duty text not null default 'Off duty',
  clearance smallint not null default 0,
  department uuid,
  division uuid,
  rank uuid,
  facility uuid,
  task_force uuid,
  biography text not null default '',
  visibility text not null default 'roster' check (visibility in ('roster','private')),
  temporary_clearance smallint,
  clearance_until timestamptz,
  membership_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key(org,user_id),
  unique(org,personnel_id),
  foreign key(org,clearance) references ops.clearances(org,level),
  foreign key(org,temporary_clearance) references ops.clearances(org,level),
  foreign key(org,department) references ops.units(org,id),
  foreign key(org,division) references ops.units(org,id),
  foreign key(org,rank) references ops.units(org,id),
  foreign key(org,facility) references ops.units(org,id),
  foreign key(org,task_force) references ops.units(org,id)
);
create index members_account on ops.members(user_id,org);
create index members_roster on ops.members(org, status, character, personnel_id);
create index members_roster_page on ops.members(org,personnel_id);

create table ops.roles (
  id uuid primary key default gen_random_uuid(),
  org uuid not null references ops.organizations(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  permissions text[] not null default '{}',
  unique(org,id), unique(org,name)
);
create table ops.assignments (
  id uuid primary key default gen_random_uuid(),
  org uuid not null,
  user_id uuid not null,
  role uuid not null,
  scope uuid,
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade,
  foreign key(org,role) references ops.roles(org,id) on delete cascade,
  foreign key(org,scope) references ops.units(org,id),
  unique nulls not distinct (org,user_id,role,scope)
);
create index assignments_actor on ops.assignments(org,user_id,scope);

create table ops.invites (
  id uuid primary key default gen_random_uuid(),
  org uuid not null references ops.organizations(id) on delete cascade,
  digest text not null unique,
  label text not null,
  expires_at timestamptz,
  guest_hours integer check (guest_hours between 1 and 720),
  max_uses integer check(max_uses>0),
  uses integer not null default 0,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index invites_list on ops.invites(org,created_at desc);
create table ops.join_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null
);

create table ops.records (
  id uuid primary key default gen_random_uuid(),
  org uuid not null references ops.organizations(id) on delete cascade,
  kind text not null check (kind in ('document','anomaly','incident','event','operation','announcement','application','directive','proposal','message')),
  title text not null check (length(title) between 1 and 140),
  identifier text not null default '',
  template text not null default 'Custom document',
  body text not null default '',
  state text not null,
  clearance smallint not null default 0,
  department uuid,
  division uuid,
  facility uuid,
  rank uuid,
  task_force uuid,
  role uuid,
  channel uuid,
  author uuid references auth.users(id) on delete set null,
  subject uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}',
  starts_at timestamptz,
  ends_at timestamptz,
  version integer not null default 1,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  searchable tsvector generated always as (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(identifier,'') || ' ' || coalesce(body,''))) stored,
  unique(org,id),
  foreign key(org,clearance) references ops.clearances(org,level),
  foreign key(org,department) references ops.units(org,id),
  foreign key(org,division) references ops.units(org,id),
  foreign key(org,facility) references ops.units(org,id),
  foreign key(org,rank) references ops.units(org,id),
  foreign key(org,task_force) references ops.units(org,id),
  foreign key(org,channel) references ops.units(org,id),
  foreign key(org,role) references ops.roles(org,id),
  check (ends_at is null or starts_at is null or ends_at>=starts_at),
  check ((kind='message' and channel is not null) or (kind<>'message' and channel is null))
);
create index records_lookup on ops.records(org,kind,updated_at desc,id desc) where not archived;
create index records_search on ops.records using gin(searchable) where not archived;
create index records_channel on ops.records(org,channel,updated_at desc,id desc) where kind='message' and not archived;

create table ops.sections (
  id uuid primary key default gen_random_uuid(),
  org uuid not null,
  record uuid not null,
  heading text not null check (length(heading) between 1 and 120),
  body text not null,
  position integer not null default 0,
  clearance smallint not null,
  department uuid,
  role uuid,
  archived boolean not null default false,
  unique(org,id),
  foreign key(org,record) references ops.records(org,id) on delete cascade,
  foreign key(org,clearance) references ops.clearances(org,level),
  foreign key(org,department) references ops.units(org,id),
  foreign key(org,role) references ops.roles(org,id)
);
create index sections_record on ops.sections(org,record,position,id) where not archived;

create table ops.access (
  org uuid not null, record uuid not null, user_id uuid not null,
  effect text not null check(effect in ('allow','deny')),
  expires_at timestamptz,
  primary key(org,record,user_id,effect),
  foreign key(org,record) references ops.records(org,id) on delete cascade,
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade
);

create table ops.revisions (
  org uuid not null, record uuid not null, version integer not null,
  authored_by uuid references auth.users(id) on delete set null,
  captured_at timestamptz not null default now(),
  title text not null, body text not null, state text not null,
  primary key(org,record,version),
  foreign key(org,record) references ops.records(org,id) on delete cascade
);

create table ops.attachments (
  id uuid primary key default gen_random_uuid(),
  org uuid not null, record uuid not null, section uuid,
  file_name text not null,
  mime text not null check (mime in ('text/plain','image/png','image/jpeg')),
  payload bytea not null check(octet_length(payload) between 1 and 1048576),
  created_at timestamptz not null default now(),
  foreign key(org,record) references ops.records(org,id) on delete cascade,
  foreign key(org,section) references ops.sections(org,id) on delete cascade
);
create index attachments_record on ops.attachments(org,record);

create table ops.participants (
  org uuid not null, record uuid not null, user_id uuid not null,
  state text not null default 'going' check (state in ('going','declined','attended')),
  primary key(org,record,user_id),
  foreign key(org,record) references ops.records(org,id) on delete cascade,
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade
);
create table ops.channel_members (
  org uuid not null, channel uuid not null, user_id uuid not null,
  primary key(org,channel,user_id),
  foreign key(org,channel) references ops.units(org,id) on delete cascade,
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade
);
create table ops.qualifications (
  id uuid primary key default gen_random_uuid(), org uuid not null, user_id uuid not null, training uuid not null,
  issued_at timestamptz not null default now(), expires_at timestamptz, revoked boolean not null default false,
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade,
  foreign key(org,training) references ops.units(org,id) on delete cascade
);
create index qualifications_member on ops.qualifications(org,user_id,issued_at desc);
create table ops.votes (
  org uuid not null, record uuid not null, voter uuid not null, choice text not null check(choice in ('yes','no','abstain')),
  cast_at timestamptz not null default now(), primary key(org,record,voter),
  foreign key(org,record) references ops.records(org,id) on delete cascade,
  foreign key(org,voter) references ops.members(org,user_id) on delete cascade
);
create table ops.reports (
  id uuid primary key default gen_random_uuid(), org uuid not null references ops.organizations(id),
  reporter uuid references auth.users(id) on delete set null, record uuid, reason text not null, state text not null default 'Open',
  created_at timestamptz not null default now(),
  foreign key(org,record) references ops.records(org,id) on delete cascade
);
create table ops.mutes (
  org uuid not null, viewer uuid not null, muted uuid not null,
  primary key(org,viewer,muted),
  foreign key(org,viewer) references ops.members(org,user_id) on delete cascade,
  foreign key(org,muted) references ops.members(org,user_id) on delete cascade
);
create table ops.notifications (
  id uuid primary key default gen_random_uuid(), org uuid not null,
  user_id uuid not null, record uuid, category text not null, message text not null,
  read_at timestamptz, created_at timestamptz not null default now(),
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade,
  foreign key(org,record) references ops.records(org,id) on delete cascade
);
create index notifications_inbox on ops.notifications(org,user_id,created_at desc,id desc);
create table ops.audit (
  id uuid primary key default gen_random_uuid(),
  org uuid not null references ops.organizations(id),
  actor uuid references auth.users(id) on delete set null,
  target uuid,
  action text not null,
  reason text not null default '',
  change jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_order on ops.audit(org,created_at desc,id desc);

-- Realtime publication contains invalidations only. Private data is fetched by RPC and reauthorized.
create table public.ops_signals (
  org uuid not null, user_id uuid not null, revision bigint not null default 0,
  primary key(org,user_id),
  foreign key(org,user_id) references ops.members(org,user_id) on delete cascade
);
alter table public.ops_signals enable row level security;
revoke all on public.ops_signals from public, anon, authenticated;
grant select on public.ops_signals to authenticated;

do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname='ops' loop
    execute format('alter table ops.%I enable row level security',r.tablename);
  end loop;
end $$;
revoke all on all tables in schema ops from public, anon, authenticated;
