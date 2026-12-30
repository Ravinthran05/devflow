create or replace function public.update_task_details(
  p_organization_id uuid,
  p_task_id uuid,
  p_title text,
  p_description text,
  p_priority text,
  p_due_date date,
  p_project_id uuid,
  p_department_id uuid,
  p_team_id uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  task_row public.tasks%rowtype;
  project_row public.projects%rowtype;
  actor_role text := public.current_org_role(p_organization_id);
begin
  if not public.has_permission(p_organization_id, 'tasks.update') then
    raise exception 'Not authorized to edit task details' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 200
    or p_priority is null or p_priority not in ('Low', 'Medium', 'High') then
    raise exception 'Invalid task input';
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
  if actor_role = 'manager' and (
    p_department_id is null or not public.has_department_scope(p_organization_id, p_department_id)
  ) then
    raise exception 'Manager task must remain in an assigned department' using errcode = '42501';
  end if;
  if actor_role = 'team_lead' and (
    p_team_id is null or not public.has_team_scope(p_organization_id, p_team_id)
  ) then
    raise exception 'Team lead task must remain in an assigned team' using errcode = '42501';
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
    select * into project_row
    from public.projects
    where organization_id = p_organization_id and id = p_project_id;
    if not found
      or project_row.department_id is distinct from p_department_id
      or project_row.team_id is distinct from p_team_id then
      raise exception 'Task project and scope must match';
    end if;
  end if;
  update public.tasks
  set title = trim(p_title),
      description = coalesce(p_description, ''),
      priority = p_priority,
      due_date = p_due_date,
      project_id = p_project_id,
      department_id = p_department_id,
      team_id = p_team_id,
      updated_at = now()
  where organization_id = p_organization_id and id = p_task_id;
end
$$;

revoke all on function public.update_task_details(uuid, uuid, text, text, text, date, uuid, uuid, uuid) from public, anon;
grant execute on function public.update_task_details(uuid, uuid, text, text, text, date, uuid, uuid, uuid) to authenticated;
