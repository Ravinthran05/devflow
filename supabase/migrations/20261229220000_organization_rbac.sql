create extension if not exists pgcrypto;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  updated_at timestamptz not null default now()
);

create table public.organization_memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'manager', 'team_lead', 'employee')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create unique index organization_one_active_owner
  on public.organization_memberships (organization_id)
  where role = 'owner' and status = 'active';

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.department_memberships (
  organization_id uuid not null,
  department_id uuid not null,
  user_id uuid not null,
  assignment_role text not null default 'member' check (assignment_role in ('manager', 'member')),
  primary key (organization_id, department_id, user_id),
  foreign key (organization_id, department_id) references public.departments(organization_id, id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships(organization_id, user_id) on delete cascade
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.departments(organization_id, id)
);

create table public.team_memberships (
  organization_id uuid not null,
  team_id uuid not null,
  user_id uuid not null,
  assignment_role text not null default 'member' check (assignment_role in ('lead', 'member')),
  primary key (organization_id, team_id, user_id),
  foreign key (organization_id, team_id) references public.teams(organization_id, id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships(organization_id, user_id) on delete cascade
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid,
  team_id uuid,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '',
  progress integer not null default 0 check (progress between 0 and 100),
  due_date date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.departments(organization_id, id),
  foreign key (organization_id, team_id) references public.teams(organization_id, id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid,
  department_id uuid,
  team_id uuid,
  assigned_to uuid,
  created_by uuid not null references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 200),
  description text not null default '',
  priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
  status text not null default 'To Do' check (status in ('To Do', 'In Progress', 'In Review', 'Completed')),
  is_project_kickoff boolean not null default false,
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, project_id) references public.projects(organization_id, id),
  foreign key (organization_id, department_id) references public.departments(organization_id, id),
  foreign key (organization_id, team_id) references public.teams(organization_id, id),
  foreign key (organization_id, assigned_to) references public.organization_memberships(organization_id, user_id)
);

create index tasks_org_assignee_due on public.tasks (organization_id, assigned_to, due_date);
create index tasks_org_team_status on public.tasks (organization_id, team_id, status);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  author_id uuid not null references auth.users(id),
  body text not null check (length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  foreign key (organization_id, task_id) references public.tasks(organization_id, id) on delete cascade
);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  uploaded_by uuid not null references auth.users(id),
  storage_path text not null unique,
  file_name text not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, task_id) references public.tasks(organization_id, id) on delete cascade
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  department_id uuid,
  team_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (organization_id, department_id) references public.departments(organization_id, id),
  foreign key (organization_id, team_id) references public.teams(organization_id, id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, user_id) references public.organization_memberships(organization_id, user_id) on delete cascade
);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  role text not null check (role in ('admin', 'manager', 'team_lead', 'employee')),
  invited_by uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

create or replace function public.log_organization_settings_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.name is distinct from new.name then
    insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, details)
    values (
      new.id, auth.uid(), 'organization.settings_changed', 'organization', new.id,
      jsonb_build_object('previous_name', old.name, 'name', new.name)
    );
  end if;
  return new;
end
$$;

create trigger organizations_log_settings
  after update of name on public.organizations
  for each row execute function public.log_organization_settings_change();

create table public.role_permission_overrides (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role text not null check (role in ('admin', 'manager', 'team_lead', 'employee')),
  permission text not null,
  enabled boolean not null,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key (organization_id, role, permission)
);

create or replace function public.current_org_role(p_organization_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = auth.uid()
    and m.status = 'active'
$$;

create or replace function public.is_org_member(p_organization_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  )
$$;

create or replace function public.default_role_permission(p_role text, p_permission text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select case
    when p_role = 'owner' then true
    when p_role = 'admin' then p_permission not in (
      'organization.delete', 'organization.transfer_ownership',
      'security.owner_controls', 'billing.manage'
    )
    when p_role = 'manager' then p_permission in (
      'members.view', 'departments.view', 'departments.manage', 'teams.view', 'projects.view',
      'projects.create', 'projects.manage', 'tasks.view', 'tasks.assign',
      'tasks.update', 'deadlines.view', 'analytics.department', 'activity.department',
      'profile.edit', 'notifications.view'
    )
    when p_role = 'team_lead' then p_permission in (
      'members.view', 'teams.view', 'teams.manage', 'projects.view', 'tasks.view', 'tasks.assign',
      'tasks.update', 'tasks.review', 'comments.create', 'deadlines.view',
      'analytics.team', 'activity.team', 'profile.edit', 'notifications.view'
    )
    when p_role = 'employee' then p_permission in (
      'tasks.view_assigned', 'tasks.update_assigned', 'comments.create_assigned',
      'attachments.upload_assigned', 'analytics.personal', 'activity.personal',
      'profile.edit', 'notifications.view'
    )
    else false
  end
$$;

create or replace function public.role_permission_ceiling(p_role text, p_permission text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select case
    when p_role = 'admin' then p_permission not in (
      'organization.delete', 'organization.transfer_ownership',
      'security.owner_controls', 'billing.manage'
    )
    when p_role = 'manager' then p_permission in (
      'members.view', 'departments.view', 'departments.manage', 'teams.view', 'teams.manage',
      'projects.view', 'projects.create', 'projects.manage', 'tasks.view',
      'tasks.assign', 'tasks.update', 'tasks.review', 'deadlines.view',
      'analytics.department', 'activity.department', 'profile.edit', 'notifications.view'
    )
    when p_role = 'team_lead' then p_permission in (
      'members.view', 'teams.view', 'teams.manage', 'projects.view', 'tasks.view',
      'tasks.assign', 'tasks.update', 'tasks.review', 'comments.create',
      'deadlines.view', 'analytics.team', 'activity.team', 'profile.edit',
      'notifications.view'
    )
    when p_role = 'employee' then p_permission in (
      'tasks.view_assigned', 'tasks.update_assigned', 'comments.create_assigned',
      'attachments.upload_assigned', 'analytics.personal', 'activity.personal',
      'profile.edit', 'notifications.view'
    )
    else false
  end
$$;

create or replace function public.has_permission(p_organization_id uuid, p_permission text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when m.role = 'owner' then true
      when o.enabled is not null then o.enabled
      else public.default_role_permission(m.role, p_permission)
    end
    from public.organization_memberships m
    left join public.role_permission_overrides o
      on o.organization_id = m.organization_id
      and o.role = m.role
      and o.permission = p_permission
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  ), false)
$$;

create or replace function public.has_department_scope(p_organization_id uuid, p_department_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_org_role(p_organization_id) in ('owner', 'admin')
    or exists (
      select 1 from public.department_memberships dm
      where dm.organization_id = p_organization_id
        and dm.department_id = p_department_id
        and dm.user_id = auth.uid()
        and dm.assignment_role = 'manager'
    )
$$;

create or replace function public.has_team_scope(p_organization_id uuid, p_team_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_org_role(p_organization_id) in ('owner', 'admin')
    or exists (
      select 1 from public.team_memberships tm
      where tm.organization_id = p_organization_id
        and tm.team_id = p_team_id
        and tm.user_id = auth.uid()
        and tm.assignment_role = 'lead'
    )
    or exists (
      select 1
      from public.teams t
      join public.department_memberships dm
        on dm.organization_id = t.organization_id
        and dm.department_id = t.department_id
      where t.organization_id = p_organization_id
        and t.id = p_team_id
        and dm.user_id = auth.uid()
        and dm.assignment_role = 'manager'
    )
$$;

create or replace function public.can_access_task(
  p_organization_id uuid,
  p_department_id uuid,
  p_team_id uuid,
  p_assigned_to uuid
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case public.current_org_role(p_organization_id)
    when 'owner' then true
    when 'admin' then true
    when 'manager' then p_department_id is not null and public.has_department_scope(p_organization_id, p_department_id)
    when 'team_lead' then p_team_id is not null and public.has_team_scope(p_organization_id, p_team_id)
    when 'employee' then p_assigned_to = auth.uid()
    else false
  end
$$;

create or replace function public.validate_org_assignment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  member_role text;
begin
  select role into member_role
  from public.organization_memberships
  where organization_id = new.organization_id
    and user_id = new.user_id
    and status = 'active';
  if member_role is null then
    raise exception 'Assignment requires an active organization member' using errcode = '23514';
  end if;
  if tg_table_name = 'department_memberships'
    and new.assignment_role = 'manager' and member_role <> 'manager' then
    raise exception 'Only a manager can be assigned department-manager scope' using errcode = '42501';
  end if;
  if tg_table_name = 'team_memberships'
    and new.assignment_role = 'lead' and member_role <> 'team_lead' then
    raise exception 'Only a team lead can be assigned team-lead scope' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger department_assignment_role_guard
  before insert or update on public.department_memberships
  for each row execute function public.validate_org_assignment();
create trigger team_assignment_role_guard
  before insert or update on public.team_memberships
  for each row execute function public.validate_org_assignment();

create or replace function public.create_organization(p_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  new_organization_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Organization name must be between 1 and 120 characters';
  end if;
  insert into public.organizations (name, created_by)
  values (trim(p_name), auth.uid())
  returning id into new_organization_id;
  insert into public.organization_memberships (organization_id, user_id, role)
  values (new_organization_id, auth.uid(), 'owner');
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id)
  values (new_organization_id, auth.uid(), 'organization.created', 'organization', new_organization_id);
  return new_organization_id;
end
$$;

create or replace function public.import_legacy_workspace(
  p_organization_id uuid,
  p_projects jsonb,
  p_tasks jsonb
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  project_source jsonb;
  task_source jsonb;
  new_project_id uuid;
  project_map jsonb := '{}'::jsonb;
  imported_projects integer := 0;
  imported_tasks integer := 0;
  old_project_id text;
  due_date_value date;
  status_value text;
begin
  if public.current_org_role(p_organization_id) <> 'owner' then
    raise exception 'Only the organization owner can import browser workspace data' using errcode = '42501';
  end if;
  if jsonb_typeof(p_projects) <> 'array' or jsonb_typeof(p_tasks) <> 'array'
    or jsonb_array_length(p_projects) > 5000 or jsonb_array_length(p_tasks) > 10000 then
    raise exception 'Invalid import payload or item limit exceeded';
  end if;
  for project_source in select value from jsonb_array_elements(p_projects)
  loop
    new_project_id := gen_random_uuid();
    old_project_id := project_source ->> 'id';
    due_date_value := null;
    if coalesce(project_source ->> 'dueDate', '') ~ '^\d{4}-\d{2}-\d{2}$' then
      begin
        due_date_value := (project_source ->> 'dueDate')::date;
      exception when others then
        due_date_value := null;
      end;
    end if;
    insert into public.projects (
      id, organization_id, name, description, progress, due_date, created_by
    )
    values (
      new_project_id,
      p_organization_id,
      left(coalesce(nullif(trim(project_source ->> 'name'), ''), 'Imported project'), 160),
      coalesce(project_source ->> 'description', ''),
      case
        when coalesce(project_source ->> 'progress', '') ~ '^-?\d+$'
          then greatest(0, least(100, (project_source ->> 'progress')::integer))
        else 0
      end,
      due_date_value,
      auth.uid()
    );
    if old_project_id is not null then
      project_map := project_map || jsonb_build_object(old_project_id, new_project_id::text);
    end if;
    imported_projects := imported_projects + 1;
  end loop;
  for task_source in select value from jsonb_array_elements(p_tasks)
  loop
    due_date_value := null;
    if coalesce(task_source ->> 'dueDate', '') ~ '^\d{4}-\d{2}-\d{2}$' then
      begin
        due_date_value := (task_source ->> 'dueDate')::date;
      exception when others then
        due_date_value := null;
      end;
    end if;
    status_value := case
      when task_source ->> 'status' in ('To Do', 'In Progress', 'In Review', 'Completed') then task_source ->> 'status'
      when task_source ->> 'done' = 'true' then 'Completed'
      else 'To Do'
    end;
    insert into public.tasks (
      organization_id, project_id, assigned_to, created_by, title, description,
      priority, status, due_date, completed_at
    )
    values (
      p_organization_id,
      nullif(project_map ->> coalesce(task_source ->> 'projectId', ''), '')::uuid,
      auth.uid(),
      auth.uid(),
      left(coalesce(nullif(trim(task_source ->> 'title'), ''), 'Imported task'), 200),
      coalesce(task_source ->> 'description', ''),
      case when task_source ->> 'priority' in ('Low', 'Medium', 'High') then task_source ->> 'priority' else 'Medium' end,
      status_value,
      due_date_value,
      case when status_value = 'Completed' then now() else null end
    );
    imported_tasks := imported_tasks + 1;
  end loop;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, details)
  values (p_organization_id, auth.uid(), 'workspace.legacy_data_imported', 'organization',
    jsonb_build_object('projects', imported_projects, 'tasks', imported_tasks));
  return jsonb_build_object('projects', imported_projects, 'tasks', imported_tasks);
end
$$;

create or replace function public.get_effective_permissions(p_organization_id uuid)
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(permission_name order by permission_name), '{}'::text[])
  from unnest(array[
    'members.view', 'members.invite', 'members.remove', 'roles.manage',
    'departments.view', 'departments.manage', 'teams.view', 'teams.manage',
    'projects.view', 'projects.create', 'projects.manage',
    'tasks.view', 'tasks.view_assigned', 'tasks.assign', 'tasks.update',
    'tasks.update_assigned', 'tasks.review', 'tasks.manage',
    'comments.create', 'comments.create_assigned', 'attachments.upload_assigned',
    'deadlines.view', 'analytics.organization', 'analytics.department',
    'analytics.team', 'analytics.personal', 'activity.organization',
    'activity.department', 'activity.team', 'activity.personal',
    'organization.settings', 'organization.delete', 'organization.transfer_ownership',
    'security.owner_controls', 'billing.manage', 'profile.edit',
    'notifications.view', 'notifications.manage'
  ]::text[]) as permission_name
  where public.has_permission(p_organization_id, permission_name)
$$;

create or replace function public.get_role_permission_matrix(p_organization_id uuid)
returns table (
  role_name text,
  permission_name text,
  default_enabled boolean,
  enabled boolean,
  can_enable boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.current_org_role(p_organization_id) <> 'owner' then
    raise exception 'Only the owner can inspect customizable role permissions' using errcode = '42501';
  end if;
  return query
    select roles.role_name,
      permissions.permission_name,
      public.default_role_permission(roles.role_name, permissions.permission_name),
      coalesce(overrides.enabled, public.default_role_permission(roles.role_name, permissions.permission_name)),
      public.role_permission_ceiling(roles.role_name, permissions.permission_name)
    from unnest(array['admin', 'manager', 'team_lead', 'employee']::text[]) as roles(role_name)
    cross join unnest(array[
      'members.view', 'members.invite', 'members.remove', 'roles.manage',
      'departments.view', 'departments.manage', 'teams.view', 'teams.manage',
      'projects.view', 'projects.create', 'projects.manage',
      'tasks.view', 'tasks.view_assigned', 'tasks.assign', 'tasks.update',
      'tasks.update_assigned', 'tasks.review', 'tasks.manage',
      'comments.create', 'comments.create_assigned', 'attachments.upload_assigned',
      'deadlines.view', 'analytics.organization', 'analytics.department',
      'analytics.team', 'analytics.personal', 'activity.organization',
      'activity.department', 'activity.team', 'activity.personal',
      'organization.settings', 'organization.delete', 'organization.transfer_ownership',
      'security.owner_controls', 'billing.manage', 'profile.edit',
      'notifications.view', 'notifications.manage'
    ]::text[]) as permissions(permission_name)
    left join public.role_permission_overrides overrides
      on overrides.organization_id = p_organization_id
      and overrides.role = roles.role_name
      and overrides.permission = permissions.permission_name;
end
$$;

create or replace function public.change_member_role(
  p_organization_id uuid, p_user_id uuid, p_new_role text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor_role text := public.current_org_role(p_organization_id);
  target_role text;
begin
  if not public.has_permission(p_organization_id, 'roles.manage') then
    raise exception 'Not authorized to manage roles' using errcode = '42501';
  end if;
  if p_new_role not in ('admin', 'manager', 'team_lead', 'employee') then
    raise exception 'Invalid role';
  end if;
  select role into target_role
  from public.organization_memberships
  where organization_id = p_organization_id and user_id = p_user_id and status = 'active';
  if target_role is null or target_role = 'owner' then
    raise exception 'Owner or unknown member cannot be changed here' using errcode = '42501';
  end if;
  if actor_role <> 'owner' and (target_role = 'admin' or p_new_role = 'admin') then
    raise exception 'Only the owner can manage admin roles' using errcode = '42501';
  end if;
  update public.organization_memberships
  set role = p_new_role
  where organization_id = p_organization_id and user_id = p_user_id;
  if p_new_role <> 'manager' then
    update public.department_memberships
    set assignment_role = 'member'
    where organization_id = p_organization_id and user_id = p_user_id and assignment_role = 'manager';
  end if;
  if p_new_role <> 'team_lead' then
    update public.team_memberships
    set assignment_role = 'member'
    where organization_id = p_organization_id and user_id = p_user_id and assignment_role = 'lead';
  end if;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, details)
  values (p_organization_id, auth.uid(), 'member.role_changed', 'membership', p_user_id,
    jsonb_build_object('from', target_role, 'to', p_new_role));
end
$$;

create or replace function public.remove_member(p_organization_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor_role text := public.current_org_role(p_organization_id);
  target_role text;
begin
  if not public.has_permission(p_organization_id, 'members.remove') then
    raise exception 'Not authorized to remove members' using errcode = '42501';
  end if;
  select role into target_role
  from public.organization_memberships
  where organization_id = p_organization_id and user_id = p_user_id and status = 'active';
  if target_role is null or target_role = 'owner' then
    raise exception 'Owner or unknown member cannot be removed' using errcode = '42501';
  end if;
  if actor_role <> 'owner' and target_role = 'admin' then
    raise exception 'Only the owner can remove an admin' using errcode = '42501';
  end if;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id)
  values (p_organization_id, auth.uid(), 'member.removed', 'membership', p_user_id);
  update public.tasks set assigned_to = null
  where organization_id = p_organization_id and assigned_to = p_user_id;
  delete from public.organization_memberships
  where organization_id = p_organization_id and user_id = p_user_id;
end
$$;

create or replace function public.transfer_organization_ownership(
  p_organization_id uuid, p_new_owner_id uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_owner_id uuid;
begin
  if public.current_org_role(p_organization_id) <> 'owner' then
    raise exception 'Only the owner can transfer ownership' using errcode = '42501';
  end if;
  if p_new_owner_id = auth.uid() or not exists (
    select 1 from public.organization_memberships
    where organization_id = p_organization_id and user_id = p_new_owner_id and status = 'active'
  ) then
    raise exception 'New owner must be a different active organization member';
  end if;
  select user_id into old_owner_id
  from public.organization_memberships
  where organization_id = p_organization_id and role = 'owner' and status = 'active';
  update public.organization_memberships set role = 'admin'
  where organization_id = p_organization_id and user_id = old_owner_id;
  update public.organization_memberships set role = 'owner'
  where organization_id = p_organization_id and user_id = p_new_owner_id;
  update public.department_memberships set assignment_role = 'member'
  where organization_id = p_organization_id and user_id in (old_owner_id, p_new_owner_id);
  update public.team_memberships set assignment_role = 'member'
  where organization_id = p_organization_id and user_id in (old_owner_id, p_new_owner_id);
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, details)
  values (p_organization_id, auth.uid(), 'organization.ownership_transferred', 'organization', p_organization_id,
    jsonb_build_object('new_owner_id', p_new_owner_id));
end
$$;

create or replace function public.delete_organization(p_organization_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.current_org_role(p_organization_id) <> 'owner' then
    raise exception 'Only the owner can delete an organization' using errcode = '42501';
  end if;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id)
  values (p_organization_id, auth.uid(), 'organization.deleted', 'organization', p_organization_id);
  delete from public.organizations where id = p_organization_id;
end
$$;

create or replace function public.create_task(
  p_organization_id uuid,
  p_title text,
  p_description text default '',
  p_priority text default 'Medium',
  p_status text default 'To Do',
  p_due_date date default null,
  p_assigned_to uuid default null,
  p_project_id uuid default null,
  p_department_id uuid default null,
  p_team_id uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  task_id uuid;
  actor_role text := public.current_org_role(p_organization_id);
  project_row public.projects%rowtype;
begin
  if not public.has_permission(p_organization_id, 'tasks.assign') then
    raise exception 'Not authorized to assign tasks' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 200
    or p_priority not in ('Low', 'Medium', 'High')
    or p_status not in ('To Do', 'In Progress', 'In Review', 'Completed') then
    raise exception 'Invalid task input';
  end if;
  if actor_role = 'manager' and (
    p_department_id is null or not public.has_department_scope(p_organization_id, p_department_id)
  ) then
    raise exception 'Manager task must be in an assigned department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and (
    p_team_id is null or not public.has_team_scope(p_organization_id, p_team_id)
  ) then
    raise exception 'Team lead task must be in an assigned team' using errcode = '42501';
  end if;
  if p_team_id is not null and not exists (
    select 1 from public.teams
    where organization_id = p_organization_id
      and id = p_team_id
      and (p_department_id is null or department_id = p_department_id)
  ) then
    raise exception 'Task team must belong to the selected department';
  end if;
  if p_project_id is not null then
    select * into project_row from public.projects
    where organization_id = p_organization_id and id = p_project_id;
    if not found
      or project_row.department_id is distinct from p_department_id
      or project_row.team_id is distinct from p_team_id then
      raise exception 'Task project and scope must match';
    end if;
  end if;
  if p_assigned_to is not null and not exists (
    select 1 from public.organization_memberships
    where organization_id = p_organization_id and user_id = p_assigned_to and status = 'active'
  ) then
    raise exception 'Assignee must be an active organization member';
  end if;
  if actor_role = 'manager' and p_assigned_to is not null and not exists (
    select 1 from public.department_memberships
    where organization_id = p_organization_id
      and department_id = p_department_id and user_id = p_assigned_to
  ) then
    raise exception 'Assignee is outside the manager department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and p_assigned_to is not null and not exists (
    select 1 from public.team_memberships
    where organization_id = p_organization_id
      and team_id = p_team_id and user_id = p_assigned_to
  ) then
    raise exception 'Assignee is outside the team lead team' using errcode = '42501';
  end if;
  insert into public.tasks (
    organization_id, project_id, department_id, team_id, assigned_to, created_by,
    title, description, priority, status, due_date, completed_at
  )
  values (
    p_organization_id, p_project_id, p_department_id, p_team_id, p_assigned_to, auth.uid(),
    trim(p_title), coalesce(p_description, ''), p_priority, p_status, p_due_date,
    case when p_status = 'Completed' then now() else null end
  )
  returning id into task_id;
  return task_id;
end
$$;

create or replace function public.create_project_with_kickoff(
  p_organization_id uuid,
  p_name text,
  p_description text default '',
  p_due_date date default null,
  p_progress integer default 0,
  p_department_id uuid default null,
  p_team_id uuid default null,
  p_assigned_to uuid default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  project_id uuid;
  actor_role text := public.current_org_role(p_organization_id);
begin
  if not public.has_permission(p_organization_id, 'projects.create')
    or not public.has_permission(p_organization_id, 'tasks.assign') then
    raise exception 'Project and task creation permissions are required' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 160
    or p_progress not between 0 and 100 then
    raise exception 'Invalid project input';
  end if;
  if actor_role = 'manager' and (
    p_department_id is null or not public.has_department_scope(p_organization_id, p_department_id)
  ) then
    raise exception 'Manager project must be in an assigned department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and (
    p_team_id is null or not public.has_team_scope(p_organization_id, p_team_id)
  ) then
    raise exception 'Team lead project must be in an assigned team' using errcode = '42501';
  end if;
  if p_team_id is not null and not exists (
    select 1 from public.teams
    where organization_id = p_organization_id
      and id = p_team_id
      and (p_department_id is null or department_id = p_department_id)
  ) then
    raise exception 'Project team must belong to the selected department';
  end if;
  if p_assigned_to is null then
    p_assigned_to := auth.uid();
  end if;
  if not exists (
    select 1 from public.organization_memberships
    where organization_id = p_organization_id and user_id = p_assigned_to and status = 'active'
  ) then
    raise exception 'Kickoff assignee must be an active organization member';
  end if;
  if actor_role = 'manager' and not exists (
    select 1 from public.department_memberships
    where organization_id = p_organization_id
      and department_id = p_department_id and user_id = p_assigned_to
  ) then
    raise exception 'Kickoff assignee is outside the manager department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and not exists (
    select 1 from public.team_memberships
    where organization_id = p_organization_id
      and team_id = p_team_id and user_id = p_assigned_to
  ) then
    raise exception 'Kickoff assignee is outside the team lead team' using errcode = '42501';
  end if;
  insert into public.projects (
    organization_id, department_id, team_id, name, description, progress, due_date, created_by
  )
  values (
    p_organization_id, p_department_id, p_team_id, trim(p_name),
    coalesce(p_description, ''), p_progress, p_due_date, auth.uid()
  )
  returning id into project_id;
  insert into public.tasks (
    organization_id, project_id, department_id, team_id, assigned_to, created_by,
    title, description, due_date, is_project_kickoff
  )
  values (
    p_organization_id, project_id, p_department_id, p_team_id, p_assigned_to, auth.uid(),
    'Project kickoff: ' || trim(p_name),
    'Initial tracking task for ' || trim(p_name) || '.',
    p_due_date, true
  );
  return project_id;
end
$$;

create or replace function public.update_task_status(
  p_organization_id uuid, p_task_id uuid, p_status text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  task_row public.tasks%rowtype;
  actor_role text := public.current_org_role(p_organization_id);
begin
  if p_status not in ('To Do', 'In Progress', 'In Review', 'Completed') then
    raise exception 'Invalid task status';
  end if;
  select * into task_row
  from public.tasks
  where organization_id = p_organization_id and id = p_task_id
  for update;
  if not found or not public.can_access_task(
    p_organization_id, task_row.department_id, task_row.team_id, task_row.assigned_to
  ) then
    raise exception 'Task access denied' using errcode = '42501';
  end if;
  if actor_role = 'employee' then
    if task_row.assigned_to <> auth.uid()
      or not public.has_permission(p_organization_id, 'tasks.update_assigned') then
      raise exception 'Task status update denied' using errcode = '42501';
    end if;
  elsif not public.has_permission(p_organization_id, 'tasks.update') then
    raise exception 'Task status update denied' using errcode = '42501';
  end if;
  update public.tasks
  set status = p_status,
      completed_at = case when p_status = 'Completed' then coalesce(completed_at, now()) else null end,
      updated_at = now()
  where organization_id = p_organization_id and id = p_task_id;
end
$$;

create or replace function public.reassign_task(
  p_organization_id uuid, p_task_id uuid, p_assigned_to uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  task_row public.tasks%rowtype;
  actor_role text := public.current_org_role(p_organization_id);
begin
  select * into task_row from public.tasks
  where organization_id = p_organization_id and id = p_task_id for update;
  if not found or not public.has_permission(p_organization_id, 'tasks.assign')
    or not public.can_access_task(p_organization_id, task_row.department_id, task_row.team_id, task_row.assigned_to) then
    raise exception 'Task reassignment denied' using errcode = '42501';
  end if;
  if p_assigned_to is not null and not exists (
    select 1 from public.organization_memberships
    where organization_id = p_organization_id and user_id = p_assigned_to and status = 'active'
  ) then
    raise exception 'Assignee must be an active organization member';
  end if;
  if actor_role = 'manager' and p_assigned_to is not null and not exists (
    select 1 from public.department_memberships
    where organization_id = p_organization_id
      and department_id = task_row.department_id and user_id = p_assigned_to
  ) then
    raise exception 'Assignee is outside the manager department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and p_assigned_to is not null and not exists (
    select 1 from public.team_memberships
    where organization_id = p_organization_id
      and team_id = task_row.team_id and user_id = p_assigned_to
  ) then
    raise exception 'Assignee is outside the team lead team' using errcode = '42501';
  end if;
  update public.tasks set assigned_to = p_assigned_to, updated_at = now()
  where organization_id = p_organization_id and id = p_task_id;
end
$$;

create or replace function public.delete_task(p_organization_id uuid, p_task_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  task_row public.tasks%rowtype;
begin
  select * into task_row from public.tasks
  where organization_id = p_organization_id and id = p_task_id for update;
  if not found or not public.has_permission(p_organization_id, 'tasks.manage')
    or not public.can_access_task(p_organization_id, task_row.department_id, task_row.team_id, task_row.assigned_to) then
    raise exception 'Task deletion denied' using errcode = '42501';
  end if;
  delete from public.tasks where organization_id = p_organization_id and id = p_task_id;
end
$$;

create or replace function public.authorize_invitation(
  p_organization_id uuid, p_email text, p_role text
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor_role text := public.current_org_role(p_organization_id);
  invitation_id uuid;
begin
  if not public.has_permission(p_organization_id, 'members.invite') then
    raise exception 'Not authorized to invite members' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_email, ''))) < 5
    or p_role not in ('admin', 'manager', 'team_lead', 'employee') then
    raise exception 'Invalid invitation';
  end if;
  if actor_role <> 'owner' and p_role = 'admin' then
    raise exception 'Only the owner can invite admins' using errcode = '42501';
  end if;
  if exists (
    select 1
    from auth.users u
    join public.organization_memberships m on m.user_id = u.id
    where m.organization_id = p_organization_id
      and m.status = 'active'
      and lower(u.email) = lower(trim(p_email))
  ) then
    raise exception 'This email is already an active organization member';
  end if;
  insert into public.organization_invitations (organization_id, email, role, invited_by)
  values (p_organization_id, lower(trim(p_email)), p_role, auth.uid())
  on conflict (organization_id, email)
  do update set role = excluded.role, invited_by = excluded.invited_by,
    status = 'pending', expires_at = now() + interval '7 days', created_at = now()
  returning id into invitation_id;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, details)
  values (p_organization_id, auth.uid(), 'member.invited', 'invitation', invitation_id,
    jsonb_build_object('email', lower(trim(p_email)), 'role', p_role));
  return invitation_id;
end
$$;

create or replace function public.accept_org_invitations()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  invitation public.organization_invitations%rowtype;
begin
  for invitation in
    update public.organization_invitations
    set status = 'accepted'
    where lower(email) = lower(new.email)
      and status = 'pending'
      and expires_at > now()
    returning *
  loop
    insert into public.organization_memberships (organization_id, user_id, role)
    values (invitation.organization_id, new.id, invitation.role)
    on conflict (organization_id, user_id) do nothing;
  end loop;
  return new;
end
$$;

create or replace function public.get_my_pending_invitations()
returns table (
  invitation_id uuid,
  organization_id uuid,
  organization_name text,
  invited_role text,
  expires_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select i.id, i.organization_id, o.name, i.role, i.expires_at
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  join auth.users u on u.id = auth.uid()
  where u.email_confirmed_at is not null
    and lower(i.email) = lower(u.email)
    and i.status = 'pending'
    and i.expires_at > now()
$$;

create or replace function public.accept_org_invitation(p_invitation_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  invitation public.organization_invitations%rowtype;
  verified_email text;
begin
  select lower(email) into verified_email
  from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if verified_email is null then
    raise exception 'A confirmed account is required to accept an invitation' using errcode = '42501';
  end if;
  select * into invitation
  from public.organization_invitations
  where id = p_invitation_id
    and lower(email) = verified_email
    and status = 'pending'
    and expires_at > now()
  for update;
  if not found then
    raise exception 'Invitation is invalid or expired' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role)
  values (invitation.organization_id, auth.uid(), invitation.role)
  on conflict (organization_id, user_id) do nothing;
  update public.organization_invitations set status = 'accepted' where id = invitation.id;
  insert into public.activity_logs (organization_id, actor_id, action, entity_type, entity_id)
  values (invitation.organization_id, auth.uid(), 'member.invitation_accepted', 'invitation', invitation.id);
  return invitation.organization_id;
end
$$;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end
$$;

create trigger auth_user_create_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();
create trigger auth_user_accepts_org_invitation
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.accept_org_invitations();

create or replace function public.guard_scope_assignment_role()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  member_role text;
begin
  select role into member_role
  from public.organization_memberships
  where organization_id = new.organization_id and user_id = new.user_id and status = 'active';
  if member_role is null then
    raise exception 'Assignment requires an active organization member' using errcode = '23514';
  end if;
  if tg_table_name = 'department_memberships'
    and new.assignment_role = 'manager' and member_role <> 'manager' then
    raise exception 'Department manager assignment requires the manager role' using errcode = '42501';
  end if;
  if tg_table_name = 'team_memberships'
    and new.assignment_role = 'lead' and member_role <> 'team_lead' then
    raise exception 'Team lead assignment requires the team_lead role' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger department_scope_role_guard
  before insert or update on public.department_memberships
  for each row execute function public.guard_scope_assignment_role();
create trigger team_scope_role_guard
  before insert or update on public.team_memberships
  for each row execute function public.guard_scope_assignment_role();

create or replace function public.log_task_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  log_action text;
  row_data public.tasks%rowtype;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  row_data := case when tg_op = 'DELETE' then old else new end;
  if tg_op = 'INSERT' then
    log_action := 'task.created';
  elsif tg_op = 'DELETE' then
    log_action := 'task.deleted';
  elsif old.status is distinct from new.status and new.status = 'Completed' then
    log_action := 'task.completed';
  elsif old.status is distinct from new.status then
    log_action := 'task.status_changed';
  elsif old.assigned_to is distinct from new.assigned_to then
    log_action := 'task.reassigned';
  else
    log_action := 'task.updated';
  end if;
  insert into public.activity_logs (organization_id, department_id, team_id, actor_id, action, entity_type, entity_id, details)
  values (row_data.organization_id, row_data.department_id, row_data.team_id, auth.uid(), log_action,
    'task', row_data.id, jsonb_build_object('title', row_data.title, 'status', row_data.status, 'assigned_to', row_data.assigned_to));
  if tg_op = 'INSERT' and row_data.assigned_to is not null then
    insert into public.notifications (organization_id, user_id, title, body)
    values (row_data.organization_id, row_data.assigned_to, 'Task assigned', row_data.title);
  elsif tg_op = 'UPDATE' and old.assigned_to is distinct from new.assigned_to and new.assigned_to is not null then
    insert into public.notifications (organization_id, user_id, title, body)
    values (row_data.organization_id, row_data.assigned_to, 'Task assigned to you', row_data.title);
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.assigned_to is not null then
    insert into public.notifications (organization_id, user_id, title, body)
    values (row_data.organization_id, row_data.assigned_to, 'Task status updated', row_data.title || ' · ' || new.status);
  end if;
  return row_data;
end
$$;

create trigger tasks_write_activity
  after insert or update or delete on public.tasks
  for each row execute function public.log_task_change();

create or replace function public.log_project_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  row_data public.projects%rowtype;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  row_data := case when tg_op = 'DELETE' then old else new end;
  insert into public.activity_logs (organization_id, department_id, team_id, actor_id, action, entity_type, entity_id, details)
  values (row_data.organization_id, row_data.department_id, row_data.team_id, auth.uid(),
    case when tg_op = 'INSERT' then 'project.created' when tg_op = 'DELETE' then 'project.deleted' else 'project.updated' end,
    'project', row_data.id, jsonb_build_object('name', row_data.name, 'due_date', row_data.due_date));
  return row_data;
end
$$;

create trigger projects_write_activity
  after insert or update or delete on public.projects
  for each row execute function public.log_project_change();

create or replace function public.log_task_comment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  task_row public.tasks%rowtype;
begin
  select * into task_row
  from public.tasks
  where organization_id = new.organization_id and id = new.task_id;
  insert into public.activity_logs (
    organization_id, department_id, team_id, actor_id, action, entity_type, entity_id, details
  )
  values (
    task_row.organization_id, task_row.department_id, task_row.team_id, new.author_id,
    'task.comment_added', 'task_comment', new.id,
    jsonb_build_object('task_id', task_row.id, 'title', task_row.title)
  );
  if task_row.assigned_to is not null and task_row.assigned_to <> new.author_id then
    insert into public.notifications (organization_id, user_id, title, body)
    values (task_row.organization_id, task_row.assigned_to, 'New task comment', task_row.title);
  end if;
  return new;
end
$$;

create trigger task_comments_write_activity
  after insert on public.task_comments
  for each row execute function public.log_task_comment();

create or replace function public.sync_project_kickoff()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.tasks
  set title = 'Project kickoff: ' || new.name,
      description = 'Initial tracking task for ' || new.name || '.',
      due_date = new.due_date,
      updated_at = now()
  where organization_id = new.organization_id
    and project_id = new.id
    and is_project_kickoff;
  return new;
end
$$;

create trigger projects_sync_kickoff
  after update of name, due_date on public.projects
  for each row execute function public.sync_project_kickoff();

create or replace function public.detach_project_tasks_before_delete()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  update public.tasks set project_id = null, is_project_kickoff = false
  where organization_id = old.organization_id and project_id = old.id;
  return old;
end
$$;

create trigger projects_detach_tasks
  before delete on public.projects
  for each row execute function public.detach_project_tasks_before_delete();

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.departments enable row level security;
alter table public.department_memberships enable row level security;
alter table public.teams enable row level security;
alter table public.team_memberships enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_attachments enable row level security;
alter table public.activity_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.role_permission_overrides enable row level security;

create policy org_read_member on public.organizations
  for select to authenticated using (public.is_org_member(id));
create policy org_update_admin on public.organizations
  for update to authenticated using (public.has_permission(id, 'organization.settings'))
  with check (public.has_permission(id, 'organization.settings'));
create policy org_delete_owner on public.organizations
  for delete to authenticated using (public.has_permission(id, 'organization.delete'));

create policy profile_read_org_member on public.profiles
  for select to authenticated using (
    user_id = auth.uid()
    or exists (
      select 1 from public.organization_memberships target
      join public.organization_memberships viewer
        on viewer.organization_id = target.organization_id
      where target.user_id = profiles.user_id
        and viewer.user_id = auth.uid()
        and target.status = 'active'
        and viewer.status = 'active'
        and public.has_permission(viewer.organization_id, 'members.view')
    )
  );
create policy profile_update_self on public.profiles
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy profile_insert_self on public.profiles
  for insert to authenticated with check (user_id = auth.uid());

create policy membership_read_org on public.organization_memberships
  for select to authenticated using (
    public.is_org_member(organization_id)
    and (
      user_id = auth.uid()
      or public.current_org_role(organization_id) in ('owner', 'admin')
      or (
        public.has_permission(organization_id, 'members.view')
        and exists (
          select 1 from public.department_memberships dm
          where dm.organization_id = organization_memberships.organization_id
            and dm.user_id = organization_memberships.user_id
            and public.has_department_scope(dm.organization_id, dm.department_id)
        )
      )
      or (
        public.has_permission(organization_id, 'members.view')
        and exists (
          select 1 from public.team_memberships tm
          where tm.organization_id = organization_memberships.organization_id
            and tm.user_id = organization_memberships.user_id
            and public.has_team_scope(tm.organization_id, tm.team_id)
        )
      )
    )
  );

create policy department_read_scope on public.departments
  for select to authenticated using (
    public.current_org_role(organization_id) in ('owner', 'admin')
    or public.has_department_scope(organization_id, id)
    or exists (
      select 1 from public.department_memberships dm
      where dm.organization_id = departments.organization_id
        and dm.department_id = departments.id and dm.user_id = auth.uid()
    )
  );
create policy department_insert_org_admin on public.departments
  for insert to authenticated with check (
    public.current_org_role(organization_id) in ('owner', 'admin')
    and public.has_permission(organization_id, 'departments.manage')
  );
create policy department_update_scope on public.departments
  for update to authenticated using (
    public.has_permission(organization_id, 'departments.manage')
    and public.has_department_scope(organization_id, id)
  ) with check (
    public.has_permission(organization_id, 'departments.manage')
    and public.has_department_scope(organization_id, id)
  );
create policy department_delete_scope on public.departments
  for delete to authenticated using (
    public.has_permission(organization_id, 'departments.manage')
    and public.has_department_scope(organization_id, id)
  );

create policy department_members_read_scope on public.department_memberships
  for select to authenticated using (
    public.current_org_role(organization_id) in ('owner', 'admin')
    or public.has_department_scope(organization_id, department_id)
    or user_id = auth.uid()
  );
create policy department_members_manage on public.department_memberships
  for all to authenticated
  using (
    public.has_permission(organization_id, 'departments.manage')
    and public.has_department_scope(organization_id, department_id)
  )
  with check (
    public.has_permission(organization_id, 'departments.manage')
    and public.has_department_scope(organization_id, department_id)
  );

create policy team_read_scope on public.teams
  for select to authenticated using (
    public.current_org_role(organization_id) in ('owner', 'admin')
    or public.has_team_scope(organization_id, id)
    or exists (
      select 1 from public.team_memberships tm
      where tm.organization_id = teams.organization_id
        and tm.team_id = teams.id and tm.user_id = auth.uid()
    )
  );
create policy team_insert_scope on public.teams
  for insert to authenticated with check (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.current_org_role(organization_id) in ('owner', 'admin')
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
    )
  );
create policy team_update_scope on public.teams
  for update to authenticated using (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.has_team_scope(organization_id, id)
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
    )
  ) with check (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.has_team_scope(organization_id, id)
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
    )
  );
create policy team_delete_scope on public.teams
  for delete to authenticated using (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.has_team_scope(organization_id, id)
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
    )
  );

create policy team_members_read_scope on public.team_memberships
  for select to authenticated using (
    public.current_org_role(organization_id) in ('owner', 'admin')
    or public.has_team_scope(organization_id, team_id)
    or user_id = auth.uid()
  );
create policy team_members_manage on public.team_memberships
  for all to authenticated
  using (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.has_team_scope(organization_id, team_id)
      or exists (
        select 1 from public.teams t
        where t.organization_id = team_memberships.organization_id
          and t.id = team_memberships.team_id
          and t.department_id is not null
          and public.has_department_scope(t.organization_id, t.department_id)
      )
    )
  )
  with check (
    public.has_permission(organization_id, 'teams.manage')
    and (
      public.has_team_scope(organization_id, team_id)
      or exists (
        select 1 from public.teams t
        where t.organization_id = team_memberships.organization_id
          and t.id = team_memberships.team_id
          and t.department_id is not null
          and public.has_department_scope(t.organization_id, t.department_id)
      )
    )
  );

create policy project_read_scope on public.projects
  for select to authenticated using (
    public.current_org_role(organization_id) in ('owner', 'admin')
    or (department_id is not null and public.has_department_scope(organization_id, department_id))
    or (team_id is not null and public.has_team_scope(organization_id, team_id))
    or exists (
      select 1 from public.tasks t
      where t.organization_id = projects.organization_id
        and t.project_id = projects.id and t.assigned_to = auth.uid()
    )
  );
create policy project_insert_denied_direct on public.projects
  for insert to authenticated with check (false);
create policy project_update_scope on public.projects
  for update to authenticated using (
    public.has_permission(organization_id, 'projects.manage')
    and (
      public.current_org_role(organization_id) in ('owner', 'admin')
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
      or (team_id is not null and public.has_team_scope(organization_id, team_id))
    )
  ) with check (
    public.has_permission(organization_id, 'projects.manage')
    and (
      public.current_org_role(organization_id) in ('owner', 'admin')
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
      or (team_id is not null and public.has_team_scope(organization_id, team_id))
    )
  );
create policy project_delete_scope on public.projects
  for delete to authenticated using (
    public.has_permission(organization_id, 'projects.manage')
    and (
      public.current_org_role(organization_id) in ('owner', 'admin')
      or (department_id is not null and public.has_department_scope(organization_id, department_id))
      or (team_id is not null and public.has_team_scope(organization_id, team_id))
    )
  );

create policy task_read_scope on public.tasks
  for select to authenticated using (
    (
      public.has_permission(organization_id, 'tasks.view')
      and public.can_access_task(organization_id, department_id, team_id, assigned_to)
    )
    or (public.has_permission(organization_id, 'tasks.view_assigned') and assigned_to = auth.uid())
  );
create policy task_insert_denied_direct on public.tasks
  for insert to authenticated with check (false);
create policy task_update_denied_direct on public.tasks
  for update to authenticated using (false) with check (false);
create policy task_delete_scope on public.tasks
  for delete to authenticated using (
    public.has_permission(organization_id, 'tasks.manage')
    and public.can_access_task(organization_id, department_id, team_id, assigned_to)
  );

create policy comments_read_scope on public.task_comments
  for select to authenticated using (
    exists (
      select 1 from public.tasks t
      where t.organization_id = task_comments.organization_id
        and t.id = task_comments.task_id
        and public.can_access_task(t.organization_id, t.department_id, t.team_id, t.assigned_to)
    )
  );
create policy comments_insert_scope on public.task_comments
  for insert to authenticated with check (
    author_id = auth.uid()
    and (
      public.has_permission(organization_id, 'comments.create')
      or (
        public.has_permission(organization_id, 'comments.create_assigned')
        and exists (
          select 1 from public.tasks t
          where t.organization_id = task_comments.organization_id
            and t.id = task_comments.task_id and t.assigned_to = auth.uid()
        )
      )
    )
    and exists (
      select 1 from public.tasks t
      where t.organization_id = task_comments.organization_id
        and t.id = task_comments.task_id
        and public.can_access_task(t.organization_id, t.department_id, t.team_id, t.assigned_to)
    )
  );

create policy attachment_read_scope on public.task_attachments
  for select to authenticated using (
    exists (
      select 1 from public.tasks t
      where t.organization_id = task_attachments.organization_id
        and t.id = task_attachments.task_id
        and public.can_access_task(t.organization_id, t.department_id, t.team_id, t.assigned_to)
    )
  );
create policy attachment_insert_scope on public.task_attachments
  for insert to authenticated with check (
    uploaded_by = auth.uid()
    and public.has_permission(organization_id, 'attachments.upload_assigned')
    and storage_path like auth.uid()::text || '/' || organization_id::text || '/' || task_id::text || '/%'
    and exists (
      select 1 from public.tasks t
      where t.organization_id = task_attachments.organization_id
        and t.id = task_attachments.task_id and t.assigned_to = auth.uid()
    )
  );

create policy activity_read_scope on public.activity_logs
  for select to authenticated using (
    public.has_permission(organization_id, 'activity.organization')
    or (
      public.has_permission(organization_id, 'activity.department')
      and department_id is not null
      and public.has_department_scope(organization_id, department_id)
    )
    or (
      public.has_permission(organization_id, 'activity.team')
      and team_id is not null
      and public.has_team_scope(organization_id, team_id)
    )
    or (
      public.has_permission(organization_id, 'activity.personal')
      and (
        actor_id = auth.uid()
        or (
          entity_type = 'task'
          and exists (
            select 1 from public.tasks t
            where t.organization_id = activity_logs.organization_id
              and t.id = activity_logs.entity_id
              and t.assigned_to = auth.uid()
          )
        )
        or (
          entity_type = 'task_comment'
          and exists (
            select 1 from public.tasks t
            where t.organization_id = activity_logs.organization_id
              and t.id::text = activity_logs.details ->> 'task_id'
              and t.assigned_to = auth.uid()
          )
        )
      )
    )
  );

create policy notification_read_self on public.notifications
  for select to authenticated using (user_id = auth.uid() and public.is_org_member(organization_id));
create policy notification_update_self on public.notifications
  for update to authenticated using (user_id = auth.uid() and public.is_org_member(organization_id))
  with check (user_id = auth.uid() and public.is_org_member(organization_id));

create policy invitation_read_admin on public.organization_invitations
  for select to authenticated using (public.has_permission(organization_id, 'members.invite'));
create policy permission_override_read on public.role_permission_overrides
  for select to authenticated using (public.current_org_role(organization_id) = 'owner');
create policy permission_override_owner_write on public.role_permission_overrides
  for all to authenticated
  using (public.current_org_role(organization_id) = 'owner')
  with check (
    public.current_org_role(organization_id) = 'owner'
    and public.role_permission_ceiling(role, permission)
    and updated_by = auth.uid()
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('task-attachments', 'task-attachments', false, 10485760)
on conflict (id) do nothing;

create policy storage_task_attachment_read on storage.objects
  for select to authenticated using (
    bucket_id = 'task-attachments'
    and exists (
      select 1 from public.task_attachments a
      where a.storage_path = storage.objects.name
        and public.can_access_task(a.organization_id,
          (select t.department_id from public.tasks t where t.id = a.task_id),
          (select t.team_id from public.tasks t where t.id = a.task_id),
          (select t.assigned_to from public.tasks t where t.id = a.task_id))
    )
  );
create policy storage_task_attachment_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'task-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.tasks t
      where t.id = nullif((storage.foldername(name))[3], '')::uuid
        and t.organization_id::text = (storage.foldername(name))[2]
        and t.assigned_to = auth.uid()
        and public.has_permission(t.organization_id, 'attachments.upload_assigned')
    )
  );
create policy storage_task_attachment_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'task-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.tasks t
      where t.id = nullif((storage.foldername(name))[3], '')::uuid
        and t.organization_id::text = (storage.foldername(name))[2]
        and t.assigned_to = auth.uid()
        and public.has_permission(t.organization_id, 'attachments.upload_assigned')
    )
  );

grant select, insert, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select on public.organization_memberships to authenticated;
grant select, insert, update, delete on public.departments to authenticated;
grant select, insert, update, delete on public.department_memberships to authenticated;
grant select, insert, update, delete on public.teams to authenticated;
grant select, insert, update, delete on public.team_memberships to authenticated;
grant select, update, delete on public.projects to authenticated;
grant select, delete on public.tasks to authenticated;
grant select, insert on public.task_comments to authenticated;
grant select, insert on public.task_attachments to authenticated;
grant select on public.activity_logs to authenticated;
grant select on public.notifications to authenticated;
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select on public.organization_invitations to authenticated;
grant select, insert, update, delete on public.role_permission_overrides to authenticated;

revoke insert, update, delete on public.organization_memberships from anon, authenticated;
revoke insert, update, delete on public.tasks from anon, authenticated;
revoke insert on public.projects from anon, authenticated;
revoke insert, update, delete on public.activity_logs from anon, authenticated;
revoke insert, update, delete on public.organization_invitations from anon, authenticated;
revoke all on public.organizations, public.profiles, public.organization_memberships,
  public.departments, public.department_memberships, public.teams, public.team_memberships,
  public.projects, public.tasks, public.task_comments, public.task_attachments,
  public.activity_logs, public.notifications, public.organization_invitations,
  public.role_permission_overrides from anon;

revoke all on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;
revoke all on function public.import_legacy_workspace(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.import_legacy_workspace(uuid, jsonb, jsonb) to authenticated;
revoke all on function public.get_effective_permissions(uuid) from public, anon;
grant execute on function public.get_effective_permissions(uuid) to authenticated;
revoke all on function public.get_role_permission_matrix(uuid) from public, anon;
grant execute on function public.get_role_permission_matrix(uuid) to authenticated;
revoke all on function public.change_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.change_member_role(uuid, uuid, text) to authenticated;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke all on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated;
revoke all on function public.delete_organization(uuid) from public, anon;
grant execute on function public.delete_organization(uuid) to authenticated;
revoke all on function public.create_task(uuid, text, text, text, text, date, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_task(uuid, text, text, text, text, date, uuid, uuid, uuid, uuid) to authenticated;
revoke all on function public.create_project_with_kickoff(uuid, text, text, date, integer, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_project_with_kickoff(uuid, text, text, date, integer, uuid, uuid, uuid) to authenticated;
revoke all on function public.update_task_status(uuid, uuid, text) from public, anon;
grant execute on function public.update_task_status(uuid, uuid, text) to authenticated;
revoke all on function public.reassign_task(uuid, uuid, uuid) from public, anon;
grant execute on function public.reassign_task(uuid, uuid, uuid) to authenticated;
revoke all on function public.delete_task(uuid, uuid) from public, anon;
grant execute on function public.delete_task(uuid, uuid) to authenticated;
revoke all on function public.authorize_invitation(uuid, text, text) from public, anon;
grant execute on function public.authorize_invitation(uuid, text, text) to authenticated;
revoke all on function public.get_my_pending_invitations() from public, anon;
grant execute on function public.get_my_pending_invitations() to authenticated;
revoke all on function public.accept_org_invitation(uuid) from public, anon;
grant execute on function public.accept_org_invitation(uuid) to authenticated;
revoke all on function public.current_org_role(uuid) from public, anon;
grant execute on function public.current_org_role(uuid) to authenticated;
revoke all on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
revoke all on function public.has_permission(uuid, text) from public, anon;
grant execute on function public.has_permission(uuid, text) to authenticated;
revoke all on function public.has_department_scope(uuid, uuid) from public, anon;
grant execute on function public.has_department_scope(uuid, uuid) to authenticated;
revoke all on function public.has_team_scope(uuid, uuid) from public, anon;
grant execute on function public.has_team_scope(uuid, uuid) to authenticated;
revoke all on function public.can_access_task(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.can_access_task(uuid, uuid, uuid, uuid) to authenticated;
