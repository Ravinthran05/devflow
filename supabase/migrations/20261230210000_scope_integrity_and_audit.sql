-- Tighten organization scope checks and audit hierarchy/membership changes.
-- Existing local-workspace behavior is unaffected by this Supabase-only migration.

create or replace function public.can_view_member_profile(
  p_organization_id uuid,
  p_target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_org_member(p_organization_id)
    and exists (
      select 1
      from public.organization_memberships target
      where target.organization_id = p_organization_id
        and target.user_id = p_target_user_id
        and target.status = 'active'
    )
    and (
      public.current_org_role(p_organization_id) in ('owner', 'admin')
      or (
        public.has_permission(p_organization_id, 'members.view')
        and (
          exists (
            select 1
            from public.department_memberships dm
            where dm.organization_id = p_organization_id
              and dm.user_id = p_target_user_id
              and public.has_department_scope(p_organization_id, dm.department_id)
          )
          or exists (
            select 1
            from public.team_memberships tm
            where tm.organization_id = p_organization_id
              and tm.user_id = p_target_user_id
              and public.has_team_scope(p_organization_id, tm.team_id)
          )
        )
      )
    )
$$;

revoke all on function public.can_view_member_profile(uuid, uuid) from public;
grant execute on function public.can_view_member_profile(uuid, uuid) to authenticated;

drop policy if exists profile_read_org_member on public.profiles;
create policy profile_read_org_member on public.profiles
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.organization_memberships target
      where target.user_id = profiles.user_id
        and target.status = 'active'
        and public.can_view_member_profile(target.organization_id, profiles.user_id)
    )
  );

-- Validate the new team/department relationship, not only the old row's scope.
create or replace function public.guard_team_department_scope_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
begin
  if tg_op = 'UPDATE'
    and new.department_id is distinct from old.department_id then
    actor_role := public.current_org_role(new.organization_id);

    if actor_role = 'team_lead' then
      raise exception 'Team leads cannot move a team between departments'
        using errcode = '42501';
    elsif actor_role = 'manager' and (
      old.department_id is null
      or new.department_id is null
      or not public.has_department_scope(new.organization_id, old.department_id)
      or not public.has_department_scope(new.organization_id, new.department_id)
    ) then
      raise exception 'Managers may only move teams between departments they manage'
        using errcode = '42501';
    end if;
  end if;

  return new;
end
$$;

drop trigger if exists teams_guard_department_scope on public.teams;
create trigger teams_guard_department_scope
  before update of department_id on public.teams
  for each row execute function public.guard_team_department_scope_change();

-- Keep a project's (and its tasks') department aligned with the selected team.
-- If the caller supplies only a team, derive its department rather than storing
-- an inconsistent null department. Existing unscoped teams remain supported.
create or replace function public.sync_team_department_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_team_department uuid;
begin
  if new.team_id is null then
    return new;
  end if;

  select t.department_id
    into selected_team_department
  from public.teams t
  where t.organization_id = new.organization_id
    and t.id = new.team_id;

  if not found then
    raise exception 'Selected team does not belong to this organization'
      using errcode = '23503';
  end if;

  if new.department_id is null then
    new.department_id := selected_team_department;
  elsif selected_team_department is distinct from new.department_id then
    raise exception 'Selected team must belong to the selected department'
      using errcode = '23514';
  end if;

  return new;
end
$$;

drop trigger if exists projects_sync_team_department on public.projects;
create trigger projects_sync_team_department
  before insert or update of team_id, department_id on public.projects
  for each row execute function public.sync_team_department_scope();

drop trigger if exists tasks_sync_team_department on public.tasks;
create trigger tasks_sync_team_department
  before insert or update of team_id, department_id on public.tasks
  for each row execute function public.sync_team_department_scope();

-- Audit hierarchy and scope-membership changes performed through either the UI
-- or direct authenticated database/API calls.
create or replace function public.log_org_scope_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_id uuid;
  dept_id uuid;
  team_id uuid;
  target_user_id uuid;
  before_name text;
  after_name text;
  before_department uuid;
  after_department uuid;
  before_assignment_role text;
  after_assignment_role text;
  operation_name text := lower(tg_op);
begin
  if tg_op = 'DELETE' then
    org_id := old.organization_id;
  else
    org_id := new.organization_id;
  end if;

  if tg_table_name = 'departments' then
    if tg_op = 'DELETE' then
      dept_id := old.id;
      before_name := old.name;
    elsif tg_op = 'UPDATE' then
      dept_id := new.id;
      before_name := old.name;
      after_name := new.name;
    else
      dept_id := new.id;
      after_name := new.name;
    end if;
  elsif tg_table_name = 'teams' then
    if tg_op = 'DELETE' then
      team_id := old.id;
      dept_id := old.department_id;
      before_name := old.name;
      before_department := old.department_id;
    elsif tg_op = 'UPDATE' then
      team_id := new.id;
      dept_id := new.department_id;
      before_name := old.name;
      after_name := new.name;
      before_department := old.department_id;
      after_department := new.department_id;
    else
      team_id := new.id;
      dept_id := new.department_id;
      after_name := new.name;
      after_department := new.department_id;
    end if;
  elsif tg_table_name = 'department_memberships' then
    if tg_op = 'DELETE' then
      dept_id := old.department_id;
      target_user_id := old.user_id;
      before_assignment_role := old.assignment_role;
    elsif tg_op = 'UPDATE' then
      dept_id := new.department_id;
      target_user_id := new.user_id;
      before_assignment_role := old.assignment_role;
      after_assignment_role := new.assignment_role;
    else
      dept_id := new.department_id;
      target_user_id := new.user_id;
      after_assignment_role := new.assignment_role;
    end if;
  elsif tg_table_name = 'team_memberships' then
    if tg_op = 'DELETE' then
      team_id := old.team_id;
      target_user_id := old.user_id;
      before_assignment_role := old.assignment_role;
    elsif tg_op = 'UPDATE' then
      team_id := new.team_id;
      target_user_id := new.user_id;
      before_assignment_role := old.assignment_role;
      after_assignment_role := new.assignment_role;
    else
      team_id := new.team_id;
      target_user_id := new.user_id;
      after_assignment_role := new.assignment_role;
    end if;

    select t.department_id into dept_id
    from public.teams t
    where t.organization_id = org_id
      and t.id = team_id;
  end if;

  insert into public.activity_logs (
    organization_id, department_id, team_id, actor_id,
    action, entity_type, entity_id, details
  )
  values (
    org_id,
    dept_id,
    team_id,
    auth.uid(),
    tg_table_name || '.' || operation_name,
    case
      when tg_table_name like '%memberships' then 'membership'
      else case when tg_table_name = 'departments' then 'department' else 'team' end
    end,
    case
      when tg_table_name = 'departments' then dept_id
      when tg_table_name = 'teams' then team_id
      when tg_table_name = 'department_memberships' then dept_id
      else team_id
    end,
    jsonb_strip_nulls(jsonb_build_object(
      'user_id', target_user_id,
      'previous_name', before_name,
      'name', after_name,
      'previous_department_id', before_department,
      'department_id', after_department,
      'previous_assignment_role', before_assignment_role,
      'assignment_role', after_assignment_role
    ))
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

drop trigger if exists departments_audit_scope_changes on public.departments;
create trigger departments_audit_scope_changes
  after insert or update or delete on public.departments
  for each row execute function public.log_org_scope_change();

drop trigger if exists teams_audit_scope_changes on public.teams;
create trigger teams_audit_scope_changes
  after insert or update or delete on public.teams
  for each row execute function public.log_org_scope_change();

drop trigger if exists department_memberships_audit_scope_changes on public.department_memberships;
create trigger department_memberships_audit_scope_changes
  after insert or update or delete on public.department_memberships
  for each row execute function public.log_org_scope_change();

drop trigger if exists team_memberships_audit_scope_changes on public.team_memberships;
create trigger team_memberships_audit_scope_changes
  after insert or update or delete on public.team_memberships
  for each row execute function public.log_org_scope_change();
