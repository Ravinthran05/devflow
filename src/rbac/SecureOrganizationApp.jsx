import { useCallback, useEffect, useMemo, useState } from 'react'
import { canAccessPage, visiblePages } from './permissions.js'
import { supabase } from './supabaseClient.js'
import './SecureOrganizationApp.css'

const roleNames = {
  owner: 'Owner / Super Admin',
  admin: 'Admin',
  manager: 'Manager',
  team_lead: 'Team Lead',
  employee: 'Employee',
}
const taskStatuses = ['To Do', 'In Progress', 'In Review', 'Completed']
const priorities = ['Low', 'Medium', 'High']
const inviteRoles = ['admin', 'manager', 'team_lead', 'employee']
const icons = {
  overview: '⌂', members: '♧', departments: '▦', teams: '♧',
  projects: '▧', tasks: '☷', calendar: '◷', analytics: '▥',
  activity: '◌', roles: '⚿', notifications: '♢', settings: '⚙', github: '⌘',
}

const dateLabel = value => value
  ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  : 'No deadline'

function dateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function storedTheme() {
  try {
    return JSON.parse(localStorage.getItem('devflow-theme') || '"dark"') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function Avatar({ name, url }) {
  const initials = (name || 'U').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <span className="rbac-member-avatar">{url ? <img src={url} alt="" /> : initials || 'U'}</span>
}

function Empty({ children }) {
  return <div className="rbac-empty"><span>◌</span><p>{children}</p></div>
}

function Metric({ label, value, note, alert }) {
  return <article className={`rbac-metric ${alert ? 'is-alert' : ''}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>
}

function GitHubLookup() {
  const [username, setUsername] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function lookup(event) {
    event.preventDefault()
    const handle = username.trim()
    if (!handle) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const headers = { Accept: 'application/vnd.github+json' }
      const [profileResponse, reposResponse] = await Promise.all([
        fetch(`https://api.github.com/users/${encodeURIComponent(handle)}`, { headers }),
        fetch(`https://api.github.com/users/${encodeURIComponent(handle)}/repos?per_page=6&sort=updated`, { headers }),
      ])
      if (!profileResponse.ok) {
        throw new Error(profileResponse.status === 404 ? 'GitHub user not found.' : 'Unable to reach GitHub right now.')
      }
      if (!reposResponse.ok) throw new Error('Unable to load public repositories.')
      setResult({ profile: await profileResponse.json(), repos: await reposResponse.json() })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load this GitHub profile.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="rbac-card rbac-span-full">
    <div className="rbac-card-heading"><div><h2>GitHub integration</h2><p>Look up public developer profiles and recently updated repositories.</p></div></div>
    <form className="rbac-inline-form" onSubmit={lookup}>
      <label>GitHub username<input value={username} onChange={event => setUsername(event.target.value)} placeholder="octocat" required /></label>
      <button className="rbac-primary" disabled={busy}>{busy ? 'Loading…' : 'Look up profile'}</button>
    </form>
    {error && <p className="rbac-error" role="alert">{error}</p>}
    {result && <div className="github-result">
      <div className="github-profile"><img src={result.profile.avatar_url} alt="" /><div><strong>{result.profile.name || result.profile.login}</strong><p>@{result.profile.login}</p></div><a href={result.profile.html_url} target="_blank" rel="noreferrer">View on GitHub ↗</a></div>
      {result.profile.bio && <p className="github-bio">{result.profile.bio}</p>}
      <div className="github-stats"><span><strong>{result.profile.public_repos}</strong>Repositories</span><span><strong>{result.profile.followers}</strong>Followers</span><span><strong>{result.profile.following}</strong>Following</span></div>
      <div className="github-repos">{result.repos.map(repo => <a key={repo.id} href={repo.html_url} target="_blank" rel="noreferrer"><strong>{repo.name}</strong><small>{repo.description || 'No description'}</small><span>{repo.language || 'No language'} · ★ {repo.stargazers_count}</span></a>)}</div>
    </div>}
    <small className="rbac-security-note">Read-only public GitHub API lookup. No GitHub token is stored or sent.</small>
  </section>
}

export default function SecureOrganizationApp() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authMode, setAuthMode] = useState('sign_in')
  const [authForm, setAuthForm] = useState({ email: '', password: '', name: '' })
  const [organizations, setOrganizations] = useState([])
  const [organizationId, setOrganizationId] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [organizationInput, setOrganizationInput] = useState('')
  const [page, setPage] = useState('overview')
  const [profile, setProfile] = useState({ display_name: '', avatar_url: '' })
  const [permissions, setPermissions] = useState(new Set())
  const [memberships, setMemberships] = useState([])
  const [departments, setDepartments] = useState([])
  const [departmentMembers, setDepartmentMembers] = useState([])
  const [teams, setTeams] = useState([])
  const [teamMembers, setTeamMembers] = useState([])
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [comments, setComments] = useState([])
  const [activity, setActivity] = useState([])
  const [notifications, setNotifications] = useState([])
  const [invitations, setInvitations] = useState([])
  const [permissionMatrix, setPermissionMatrix] = useState([])
  const [newDepartment, setNewDepartment] = useState('')
  const [newTeam, setNewTeam] = useState({ name: '', department_id: '' })
  const [taskForm, setTaskForm] = useState({ title: '', description: '', priority: 'Medium', status: 'To Do', due_date: '', assigned_to: '', department_id: '', team_id: '', project_id: '' })
  const [editingTask, setEditingTask] = useState('')
  const [taskEdit, setTaskEdit] = useState({ title: '', description: '', priority: 'Medium', due_date: '', department_id: '', team_id: '', project_id: '' })
  const [projectForm, setProjectForm] = useState({ name: '', description: '', due_date: '', department_id: '', team_id: '', assigned_to: '' })
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'employee' })
  const [editingProject, setEditingProject] = useState('')
  const [projectEdit, setProjectEdit] = useState({ name: '', description: '', due_date: '' })
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [deadlineFilter, setDeadlineFilter] = useState('All deadlines')
  const [memberFilter, setMemberFilter] = useState('All members')
  const [projectFilter, setProjectFilter] = useState('All projects')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [theme, setTheme] = useState(storedTheme)
  const [clockNow] = useState(() => Date.now())

  const clearOrganizationData = useCallback(() => {
    setMemberships([])
    setDepartments([])
    setDepartmentMembers([])
    setTeams([])
    setTeamMembers([])
    setProjects([])
    setTasks([])
    setComments([])
    setActivity([])
    setNotifications([])
    setPermissions(new Set())
    setPermissionMatrix([])
  }, [])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError(sessionError.message)
      setSession(data.session)
      setAuthLoading(false)
    }).catch(caught => {
      if (!active) return
      setError(caught instanceof Error ? caught.message : 'Unable to restore your Supabase session.')
      setAuthLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthLoading(false)
      if (!nextSession) {
        setOrganizations([])
        setOrganizationId('')
        setProfile({ display_name: '', avatar_url: '' })
        setInvitations([])
        setBusy(false)
        clearOrganizationData()
      }
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [clearOrganizationData])

  useEffect(() => {
    localStorage.setItem('devflow-theme', JSON.stringify(theme))
  }, [theme])

  useEffect(() => {
    if (!session?.user) return
    let active = true
    async function loadOrganizations() {
      setBusy(true)
      try {
        const [membershipResult, profileResult, invitationResult] = await Promise.all([
          supabase.from('organization_memberships').select('organization_id, role').eq('user_id', session.user.id).eq('status', 'active'),
          supabase.from('profiles').select('display_name, avatar_url').eq('user_id', session.user.id).maybeSingle(),
          supabase.rpc('get_my_pending_invitations'),
        ])
        for (const result of [membershipResult, profileResult, invitationResult]) {
          if (result.error) throw result.error
        }
        const ids = membershipResult.data.map(item => item.organization_id)
        const orgResult = ids.length
          ? await supabase.from('organizations').select('id, name').in('id', ids)
          : { data: [], error: null }
        if (orgResult.error) throw orgResult.error
        if (!active) return
        const roleByOrganization = new Map(membershipResult.data.map(item => [item.organization_id, item.role]))
        const nextOrganizations = (orgResult.data || []).map(org => ({ ...org, role: roleByOrganization.get(org.id) }))
        setOrganizations(nextOrganizations)
        setInvitations(invitationResult.data || [])
        if (!nextOrganizations.some(org => org.id === organizationId)) setOrganizationId(nextOrganizations[0]?.id || '')
        setProfile(profileResult.data || { display_name: session.user.user_metadata?.display_name || '', avatar_url: '' })
        setError('')
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load your organizations.')
      } finally {
        if (active) setBusy(false)
      }
    }
    loadOrganizations()
    return () => { active = false }
  }, [session, organizationId, reload])

  useEffect(() => {
    if (!session?.user || !organizationId) return
    let active = true
    async function loadOrganization() {
      setBusy(true)
      try {
        const results = await Promise.all([
          supabase.from('organizations').select('id,name').eq('id', organizationId).single(),
          supabase.from('organization_memberships').select('organization_id,user_id,role,status,created_at').eq('organization_id', organizationId).eq('status', 'active'),
          supabase.from('departments').select('*').eq('organization_id', organizationId).order('name'),
          supabase.from('department_memberships').select('*').eq('organization_id', organizationId),
          supabase.from('teams').select('*').eq('organization_id', organizationId).order('name'),
          supabase.from('team_memberships').select('*').eq('organization_id', organizationId),
          supabase.from('projects').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }),
          supabase.from('tasks').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }),
          supabase.from('activity_logs').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(100),
          supabase.from('notifications').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(100),
          supabase.rpc('get_effective_permissions', { p_organization_id: organizationId }),
        ])
        for (const result of results) if (result.error) throw result.error
        const memberRows = results[1].data || []
        const memberIds = memberRows.map(item => item.user_id)
        const [profileResult, commentResult, invitationResult] = await Promise.all([
          memberIds.length
            ? supabase.from('profiles').select('user_id,display_name,avatar_url').in('user_id', memberIds)
            : Promise.resolve({ data: [], error: null }),
          supabase.from('task_comments').select('*').eq('organization_id', organizationId).order('created_at').limit(500),
          supabase.from('organization_invitations').select('*').eq('organization_id', organizationId).eq('status', 'pending').order('created_at', { ascending: false }),
        ])
        if (profileResult.error) throw profileResult.error
        if (commentResult.error) throw commentResult.error
        if (invitationResult.error) throw invitationResult.error
        const role = memberRows.find(item => item.user_id === session.user.id)?.role
        const matrixResult = role === 'owner'
          ? await supabase.rpc('get_role_permission_matrix', { p_organization_id: organizationId })
          : { data: [], error: null }
        if (matrixResult.error) throw matrixResult.error
        if (!active) return
        const org = results[0].data
        setOrganizationName(org.name)
        setMemberships(memberRows.map(item => ({
          ...item,
          profile: (profileResult.data || []).find(profileRow => profileRow.user_id === item.user_id) || { display_name: '', avatar_url: '' },
        })))
        setDepartments(results[2].data || [])
        setDepartmentMembers(results[3].data || [])
        setTeams(results[4].data || [])
        setTeamMembers(results[5].data || [])
        setProjects(results[6].data || [])
        setTasks(results[7].data || [])
        setActivity(results[8].data || [])
        setNotifications(results[9].data || [])
        setPermissions(new Set(results[10].data || []))
        setComments(commentResult.data || [])
        setInvitations(invitationResult.data || [])
        setPermissionMatrix(matrixResult.data || [])
        setError('')
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load this organization.')
      } finally {
        if (active) setBusy(false)
      }
    }
    loadOrganization()
    return () => { active = false }
  }, [session, organizationId, reload])

  const currentRole = organizations.find(org => org.id === organizationId)?.role || ''
  const currentMember = memberships.find(member => member.user_id === session?.user?.id)
  const displayName = profile.display_name || session?.user?.user_metadata?.display_name || session?.user?.email || 'Member'
  const pages = visiblePages(permissions)
  const navigation = [...pages, { id: 'github', label: 'GitHub', anyOf: ['profile.edit'] }]
  const today = dateKey()
  const openTasks = tasks.filter(task => task.status !== 'Completed')
  const overdueTasks = openTasks.filter(task => task.due_date && task.due_date < today)
  const completedTasks = tasks.length - openTasks.length
  const completionRate = tasks.length ? Math.round(completedTasks / tasks.length * 100) : 0
  const weekStart = clockNow - 7 * 24 * 60 * 60 * 1000
  const monthStart = new Date(clockNow)
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const completedThisWeek = tasks.filter(task => task.completed_at && new Date(task.completed_at).getTime() >= weekStart).length
  const completedThisMonth = tasks.filter(task => task.completed_at && new Date(task.completed_at).getTime() >= monthStart.getTime()).length
  const memberById = useMemo(() => new Map(memberships.map(member => [member.user_id, member])), [memberships])
  const visibleTasks = useMemo(() => tasks.filter(task => {
    const searchText = `${task.title} ${task.description || ''}`.toLowerCase()
    return searchText.includes(search.trim().toLowerCase())
      && (statusFilter === 'All statuses' || task.status === statusFilter)
      && (priorityFilter === 'All priorities' || task.priority === priorityFilter)
      && (deadlineFilter === 'All deadlines'
        || (deadlineFilter === 'Overdue' && task.status !== 'Completed' && task.due_date && task.due_date < today)
        || (deadlineFilter === 'Upcoming' && task.status !== 'Completed' && task.due_date && task.due_date >= today)
        || (deadlineFilter === 'No deadline' && !task.due_date))
      && (memberFilter === 'All members' || task.assigned_to === memberFilter)
      && (projectFilter === 'All projects' || task.project_id === projectFilter)
  }), [tasks, search, statusFilter, priorityFilter, deadlineFilter, memberFilter, projectFilter, today])

  function refresh() {
    setReload(value => value + 1)
  }

  async function request(action, successText = '') {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      await action()
      if (successText) setMessage(successText)
      refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The request could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function authenticate(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const response = authMode === 'sign_up'
        ? await supabase.auth.signUp({
          email: authForm.email.trim(),
          password: authForm.password,
          options: { data: { display_name: authForm.name.trim() } },
        })
        : await supabase.auth.signInWithPassword({ email: authForm.email.trim(), password: authForm.password })
      if (response.error) setError(response.error.message)
      else if (authMode === 'sign_up' && !response.data.session) setMessage('Check your email to confirm your account, then sign in.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication request failed.')
    } finally {
      setBusy(false)
    }
  }

  async function createOrganization(event) {
    event.preventDefault()
    await request(async () => {
      const { data, error: rpcError } = await supabase.rpc('create_organization', { p_name: organizationInput.trim() })
      if (rpcError) throw rpcError
      setOrganizationInput('')
      setOrganizationId(data)
      setReload(value => value + 1)
    }, 'Organization created.')
  }

  async function acceptInvitation(invitationId) {
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('accept_org_invitation', { p_invitation_id: invitationId })
      if (rpcError) throw rpcError
    }, 'Invitation accepted.')
  }

  async function createTask(event) {
    event.preventDefault()
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('create_task', {
        p_organization_id: organizationId,
        p_title: taskForm.title.trim(),
        p_description: taskForm.description,
        p_priority: taskForm.priority,
        p_status: taskForm.status,
        p_due_date: taskForm.due_date || null,
        p_assigned_to: taskForm.assigned_to || session.user.id,
        p_project_id: taskForm.project_id || null,
        p_department_id: taskForm.department_id || null,
        p_team_id: taskForm.team_id || null,
      })
      if (rpcError) throw rpcError
      setTaskForm({ title: '', description: '', priority: 'Medium', status: 'To Do', due_date: '', assigned_to: '', department_id: '', team_id: '', project_id: '' })
    }, 'Task created.')
  }

  async function createProject(event) {
    event.preventDefault()
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('create_project_with_kickoff', {
        p_organization_id: organizationId,
        p_name: projectForm.name.trim(),
        p_description: projectForm.description,
        p_due_date: projectForm.due_date || null,
        p_progress: 0,
        p_department_id: projectForm.department_id || null,
        p_team_id: projectForm.team_id || null,
        p_assigned_to: projectForm.assigned_to || session.user.id,
      })
      if (rpcError) throw rpcError
      setProjectForm({ name: '', description: '', due_date: '', department_id: '', team_id: '', assigned_to: '' })
    }, 'Project and kickoff task created.')
  }

  async function inviteMember(event) {
    event.preventDefault()
    await request(async () => {
      const { error: rpcError } = await supabase.functions.invoke('invite-member', {
        body: { organizationId, email: inviteForm.email.trim(), role: inviteForm.role },
      })
      if (rpcError) throw rpcError
      setInviteForm({ email: '', role: 'employee' })
    }, 'Invitation request completed.')
  }

  async function createDepartment(event) {
    event.preventDefault()
    await request(async () => {
      const { error: insertError } = await supabase.from('departments').insert({ organization_id: organizationId, name: newDepartment.trim() })
      if (insertError) throw insertError
      setNewDepartment('')
    }, 'Department created.')
  }

  async function createTeam(event) {
    event.preventDefault()
    await request(async () => {
      const { error: insertError } = await supabase.from('teams').insert({
        organization_id: organizationId,
        name: newTeam.name.trim(),
        department_id: newTeam.department_id || null,
      })
      if (insertError) throw insertError
      setNewTeam({ name: '', department_id: '' })
    }, 'Team created.')
  }

  async function addScopeMember(table, scopeId, userId, assignmentRole) {
    const field = table === 'team_memberships' ? 'team_id' : 'department_id'
    await request(async () => {
      const { error: insertError } = await supabase.from(table).insert({
        organization_id: organizationId,
        [field]: scopeId,
        user_id: userId,
        assignment_role: assignmentRole,
      })
      if (insertError) throw insertError
    }, 'Scope membership updated.')
  }

  async function updateTaskStatus(taskId, status) {
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('update_task_status', {
        p_organization_id: organizationId, p_task_id: taskId, p_status: status,
      })
      if (rpcError) throw rpcError
    }, 'Task status updated.')
  }

  async function updateTaskDetails(event, taskId) {
    event.preventDefault()
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('update_task_details', {
        p_organization_id: organizationId,
        p_task_id: taskId,
        p_title: taskEdit.title.trim(),
        p_description: taskEdit.description,
        p_priority: taskEdit.priority,
        p_due_date: taskEdit.due_date || null,
        p_project_id: taskEdit.project_id || null,
        p_department_id: taskEdit.department_id || null,
        p_team_id: taskEdit.team_id || null,
      })
      if (rpcError) throw rpcError
      setEditingTask('')
    }, 'Task details updated.')
  }

  async function reassignTask(taskId, userId) {
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('reassign_task', {
        p_organization_id: organizationId, p_task_id: taskId, p_assigned_to: userId || null,
      })
      if (rpcError) throw rpcError
    }, 'Task assignment updated.')
  }

  async function deleteTask(taskId) {
    if (!window.confirm('Delete this task? This cannot be undone.')) return
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('delete_task', { p_organization_id: organizationId, p_task_id: taskId })
      if (rpcError) throw rpcError
    }, 'Task deleted.')
  }

  async function removeMember(userId) {
    if (!window.confirm('Remove this member from the organization? Their tasks will be unassigned.')) return
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('remove_member', { p_organization_id: organizationId, p_user_id: userId })
      if (rpcError) throw rpcError
    }, 'Member removed.')
  }

  async function changeRole(userId, role) {
    await request(async () => {
      const { error: rpcError } = await supabase.rpc('change_member_role', {
        p_organization_id: organizationId, p_user_id: userId, p_new_role: role,
      })
      if (rpcError) throw rpcError
    }, 'Member role updated.')
  }

  async function addComment(event, taskId) {
    event.preventDefault()
    const body = event.currentTarget.elements.comment.value.trim()
    if (!body) return
    await request(async () => {
      const { error: insertError } = await supabase.from('task_comments').insert({
        organization_id: organizationId, task_id: taskId, author_id: session.user.id, body,
      })
      if (insertError) throw insertError
    }, 'Comment added.')
  }

  async function updateProfile(event) {
    event.preventDefault()
    await request(async () => {
      const { error: updateError } = await supabase.from('profiles').update({
        display_name: profile.display_name.trim(), avatar_url: profile.avatar_url.trim() || null,
      }).eq('user_id', session.user.id)
      if (updateError) throw updateError
    }, 'Profile saved.')
  }

  async function updateOrganization(event) {
    event.preventDefault()
    await request(async () => {
      const { error: updateError } = await supabase.from('organizations').update({ name: organizationName.trim() }).eq('id', organizationId)
      if (updateError) throw updateError
    }, 'Organization settings saved.')
  }

  async function updateProject(event, projectId) {
    event.preventDefault()
    await request(async () => {
      const { error: updateError } = await supabase.from('projects').update({
        name: projectEdit.name.trim(),
        description: projectEdit.description,
        due_date: projectEdit.due_date || null,
      }).eq('organization_id', organizationId).eq('id', projectId)
      if (updateError) throw updateError
      setEditingProject('')
    }, 'Project updated.')
  }

  async function deleteProject(projectId) {
    if (!window.confirm('Delete this project? Its tasks will be kept without the project.')) return
    await request(async () => {
      const { error: deleteError } = await supabase.from('projects').delete().eq('organization_id', organizationId).eq('id', projectId)
      if (deleteError) throw deleteError
    }, 'Project deleted.')
  }

  async function setPermission(row, enabled) {
    await request(async () => {
      const { error: upsertError } = await supabase.from('role_permission_overrides').upsert({
        organization_id: organizationId,
        role: row.role_name,
        permission: row.permission_name,
        enabled,
        updated_by: session.user.id,
      }, { onConflict: 'organization_id,role,permission' })
      if (upsertError) throw upsertError
    }, 'Role permission updated.')
  }

  async function importLegacyWorkspace() {
    await request(async () => {
      if (localStorage.getItem(`devflow-imported-${organizationId}`)) {
        throw new Error('Browser workspace data was already imported into this organization.')
      }
      const projects = JSON.parse(localStorage.getItem('devflow-projects') || '[]')
      const tasks = JSON.parse(localStorage.getItem('devflow-tasks') || '[]')
      if (!Array.isArray(projects) || !Array.isArray(tasks)) {
        throw new Error('Saved browser workspace data is not in the expected format.')
      }
      const { error: rpcError } = await supabase.rpc('import_legacy_workspace', {
        p_organization_id: organizationId,
        p_projects: projects,
        p_tasks: tasks,
      })
      if (rpcError) throw rpcError
      localStorage.setItem(`devflow-imported-${organizationId}`, 'true')
    }, 'Existing browser tasks and projects imported.')
  }

  async function markNotification(notification) {
    if (notification.read_at) return
    await request(async () => {
      const { error: updateError } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notification.id)
      if (updateError) throw updateError
    }, 'Notification marked as read.')
  }

  async function sendReminders() {
    const due = openTasks.filter(task => task.due_date && task.due_date <= today)
    if (!due.length) {
      setMessage('There are no open tasks due today or overdue.')
      return
    }
    if (!('Notification' in window)) {
      setMessage(`${due.length} task${due.length === 1 ? '' : 's'} need attention: ${due.map(task => task.title).join(', ')}`)
      return
    }
    try {
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : Notification.permission === 'denied'
          ? 'denied'
          : await Notification.requestPermission()
      if (permission === 'granted') {
        new Notification('DevFlow task reminders', { body: `${due.length} open task${due.length === 1 ? '' : 's'} due today or overdue.` })
        setMessage(`Reminder sent for ${due.length} task${due.length === 1 ? '' : 's'}.`)
      } else {
        setMessage(`${due.length} task${due.length === 1 ? '' : 's'} need attention: ${due.map(task => task.title).join(', ')}`)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to send task reminders.')
    }
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setError(signOutError.message)
    else setMessage('')
  }

  if (authLoading) return <div className="rbac-loading"><span className="rbac-spinner" /> Loading DevFlow workspace…</div>

  if (!session) return <main className="rbac-auth-screen"><section className="rbac-auth-card">
    <div className="rbac-brand"><span>d</span><strong>DevFlow<span>.</span></strong></div>
    <p className="rbac-eyebrow">SECURE TEAM WORKSPACE</p>
    <h1>{authMode === 'sign_in' ? 'Welcome back' : 'Create your account'}</h1>
    <p className="rbac-muted">Sign in to access your organizations and shared work.</p>
    {error && <p className="rbac-error" role="alert">{error}</p>}
    {message && <p className="rbac-notice" role="status">{message}</p>}
    <form className="rbac-form" onSubmit={authenticate}>
      {authMode === 'sign_up' && <label>Your name<input autoComplete="name" value={authForm.name} onChange={event => setAuthForm({ ...authForm, name: event.target.value })} required /></label>}
      <label>Email<input type="email" autoComplete="email" value={authForm.email} onChange={event => setAuthForm({ ...authForm, email: event.target.value })} required /></label>
      <label>Password<input type="password" autoComplete={authMode === 'sign_in' ? 'current-password' : 'new-password'} minLength="8" value={authForm.password} onChange={event => setAuthForm({ ...authForm, password: event.target.value })} required /></label>
      <button className="rbac-primary" disabled={busy}>{busy ? 'Please wait…' : authMode === 'sign_in' ? 'Sign in' : 'Create account'}</button>
    </form>
    <button className="rbac-link" type="button" onClick={() => { setError(''); setMessage(''); setAuthMode(authMode === 'sign_in' ? 'sign_up' : 'sign_in') }}>
      {authMode === 'sign_in' ? 'Need an account? Sign up' : 'Already registered? Sign in'}
    </button>
    <small className="rbac-security-note">Your organization data is protected by Supabase authentication and database row-level security.</small>
  </section></main>

  if (!organizations.length || !organizationId) return <main className="rbac-auth-screen"><section className="rbac-auth-card rbac-setup-card">
    <div className="rbac-brand"><span>d</span><strong>DevFlow<span>.</span></strong></div>
    <p className="rbac-eyebrow">WORKSPACE SETUP</p>
    <h1>{organizations.length ? 'Choose an organization' : 'Create your organization'}</h1>
    <p className="rbac-muted">Signed in as {session.user.email}. Create an organization or accept an invitation.</p>
    {error && <p className="rbac-error" role="alert">{error}</p>}
    {message && <p className="rbac-notice" role="status">{message}</p>}
    {invitations.map(invitation => <div className="rbac-invitation" key={invitation.invitation_id}><div><strong>{invitation.organization_name}</strong><small>{roleNames[invitation.invited_role] || invitation.invited_role} · expires {dateLabel(invitation.expires_at?.slice(0, 10))}</small></div><button className="rbac-primary" onClick={() => acceptInvitation(invitation.invitation_id)}>Accept</button></div>)}
    {organizations.map(org => <button className="rbac-invitation" key={org.id} onClick={() => setOrganizationId(org.id)}><strong>{org.name}</strong><span>{roleNames[org.role] || org.role} →</span></button>)}
    <form className="rbac-form" onSubmit={createOrganization}><label>New organization name<input value={organizationInput} maxLength="120" onChange={event => setOrganizationInput(event.target.value)} required /></label><button className="rbac-primary" disabled={busy}>Create organization</button></form>
    <button className="rbac-link" onClick={signOut}>Sign out</button>
  </section></main>

  if (!currentMember) return <main className="rbac-auth-screen"><section className="rbac-auth-card">
    {error ? <><p className="rbac-error" role="alert">{error}</p><button className="rbac-primary" onClick={refresh}>Retry loading organization</button><button className="rbac-link" onClick={signOut}>Sign out</button></> : <div className="rbac-loading"><span className="rbac-spinner" /> Loading organization permissions…</div>}
  </section></main>

  function taskCard(task) {
    const assignee = memberById.get(task.assigned_to)
    const taskComments = comments.filter(comment => comment.task_id === task.id)
    const canChangeStatus = permissions.has('tasks.update') || (permissions.has('tasks.update_assigned') && task.assigned_to === session.user.id)
    const canReassign = permissions.has('tasks.assign')
    return <article className="rbac-task-card" key={task.id}>
      <div className="rbac-task-main"><div><h3>{task.title}</h3><p>{task.description || 'No description'}</p></div><span className={`rbac-priority ${task.priority.toLowerCase()}`}>{task.priority}</span></div>
      <div className="rbac-task-meta">
        <span className={task.due_date && task.due_date < today && task.status !== 'Completed' ? 'rbac-overdue' : ''}>{dateLabel(task.due_date)}{task.due_date && task.due_date < today && task.status !== 'Completed' ? ' · Overdue' : ''}</span>
        <span>{projects.find(project => project.id === task.project_id)?.name || 'No project'}</span>
        {canChangeStatus ? <select aria-label={`Status for ${task.title}`} value={task.status} onChange={event => updateTaskStatus(task.id, event.target.value)}>{taskStatuses.map(status => <option key={status}>{status}</option>)}</select> : <span>{task.status}</span>}
        {canReassign ? <select aria-label={`Assignee for ${task.title}`} value={task.assigned_to || ''} onChange={event => reassignTask(task.id, event.target.value)}><option value="">Unassigned</option>{memberships.map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select> : <span>{assignee?.profile.display_name || 'Unassigned'}</span>}
        {permissions.has('tasks.update') && <button className="rbac-secondary" onClick={() => { setTaskEdit({ title: task.title, description: task.description || '', priority: task.priority, due_date: task.due_date || '', department_id: task.department_id || '', team_id: task.team_id || '', project_id: task.project_id || '' }); setEditingTask(editingTask === task.id ? '' : task.id) }}>{editingTask === task.id ? 'Close edit' : 'Edit details'}</button>}
        {permissions.has('tasks.manage') && <button className="rbac-danger-link" onClick={() => deleteTask(task.id)}>Delete</button>}
      </div>
      {editingTask === task.id && permissions.has('tasks.update') && <form className="rbac-task-edit-form" onSubmit={event => updateTaskDetails(event, task.id)}>
        <label>Title<input maxLength="200" value={taskEdit.title} onChange={event => setTaskEdit({ ...taskEdit, title: event.target.value })} required /></label>
        <label>Description<input value={taskEdit.description} onChange={event => setTaskEdit({ ...taskEdit, description: event.target.value })} /></label>
        <label>Priority<select value={taskEdit.priority} onChange={event => setTaskEdit({ ...taskEdit, priority: event.target.value })}>{priorities.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Deadline<input type="date" value={taskEdit.due_date} onChange={event => setTaskEdit({ ...taskEdit, due_date: event.target.value })} /></label>
        <label>Department<select value={taskEdit.department_id} onChange={event => setTaskEdit({ ...taskEdit, department_id: event.target.value, team_id: '', project_id: '' })}><option value="">No department</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Team<select value={taskEdit.team_id} onChange={event => setTaskEdit({ ...taskEdit, team_id: event.target.value, project_id: '' })}><option value="">No team</option>{teams.filter(item => !taskEdit.department_id || item.department_id === taskEdit.department_id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Project<select value={taskEdit.project_id} onChange={event => setTaskEdit({ ...taskEdit, project_id: event.target.value })}><option value="">No project</option>{projects.filter(item => item.department_id === (taskEdit.department_id || null) && item.team_id === (taskEdit.team_id || null)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="rbac-primary" disabled={busy}>Save task</button>
      </form>}
      <div className="rbac-task-extra">
        {taskComments.map(comment => <p className="rbac-comment" key={comment.id}><strong>{memberById.get(comment.author_id)?.profile.display_name || 'Member'}:</strong> {comment.body}</p>)}
        {(permissions.has('comments.create') || (permissions.has('comments.create_assigned') && task.assigned_to === session.user.id)) && <form className="rbac-comment-form" onSubmit={event => addComment(event, task.id)}><input name="comment" maxLength="10000" placeholder="Add a comment…" aria-label={`Comment on ${task.title}`} /><button className="rbac-secondary">Comment</button></form>}
      </div>
    </article>
  }

  function renderOverview() {
    return <>
      <section className="rbac-welcome"><div><p>YOUR WORKSPACE</p><h2>Good to see you, {displayName}</h2><span>Organization-wide access is scoped to your role and assignments.</span></div><div className="rbac-action-row"><button className="rbac-secondary" onClick={sendReminders}>Send reminders</button><button className="rbac-primary" onClick={() => setPage('tasks')}>View task board</button></div></section>
      <div className="rbac-metrics">
        <Metric label="Team members" value={memberships.length} note="Active organization members" />
        <Metric label="Projects" value={projects.length} note="Visible to your role" />
        <Metric label="Open tasks" value={openTasks.length} note={`${overdueTasks.length} overdue`} alert={overdueTasks.length > 0} />
        <Metric label="Completion" value={`${completionRate}%`} note={`${completedTasks} tasks completed`} />
      </div>
      <div className="rbac-layout">
        <section className="rbac-card"><h2>Task status</h2>{taskStatuses.map((status, index) => {
          const count = tasks.filter(task => task.status === status).length
          return <div className="rbac-chart-row" key={status}><span>{status}</span><div className="rbac-progress-track"><i className={`rbac-tone-${index}`} style={{ width: `${tasks.length ? count / tasks.length * 100 : 0}%` }} /></div><strong>{count}</strong></div>
        })}</section>
        <section className="rbac-card"><h2>Upcoming deadlines</h2>{tasks.filter(task => task.due_date && task.status !== 'Completed').sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 6).map(task => <div className="rbac-deadline-row" key={task.id}><strong>{dateLabel(task.due_date)}</strong><span>{task.title}</span><small>{memberById.get(task.assigned_to)?.profile.display_name || 'Unassigned'}</small></div>)}{!openTasks.some(task => task.due_date) && <Empty>No upcoming deadlines.</Empty>}</section>
        <section className="rbac-card rbac-span-full"><h2>Recent activity</h2>{activity.slice(0, 8).map(entry => <div className="rbac-activity-row" key={entry.id}><span className="rbac-activity-dot" /><div><strong>{entry.action.replaceAll('.', ' ')}</strong><small>{new Date(entry.created_at).toLocaleString()}</small></div></div>)}{!activity.length && <Empty>No activity has been recorded yet.</Empty>}</section>
      </div>
    </>
  }

  function renderTasks() {
    return <div className="rbac-layout">
      <section className="rbac-card rbac-span-full">
        <div className="rbac-card-heading"><div><h2>Task board</h2><p>Assigned tasks and work visible to your role.</p></div><span>{visibleTasks.length} shown</span></div>
        <div className="rbac-filter-row">
          <label>Search<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find tasks…" /></label>
          <label>Status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>All statuses</option>{taskStatuses.map(status => <option key={status}>{status}</option>)}</select></label>
          <label>Priority<select value={priorityFilter} onChange={event => setPriorityFilter(event.target.value)}><option>All priorities</option>{priorities.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Deadline<select value={deadlineFilter} onChange={event => setDeadlineFilter(event.target.value)}><option>All deadlines</option><option>Overdue</option><option>Upcoming</option><option>No deadline</option></select></label>
          <label>Member<select value={memberFilter} onChange={event => setMemberFilter(event.target.value)}><option>All members</option>{memberships.map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select></label>
          <label>Project<select value={projectFilter} onChange={event => setProjectFilter(event.target.value)}><option>All projects</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        </div>
        <div className="rbac-kanban">{taskStatuses.map(status => {
          const columnTasks = visibleTasks.filter(task => task.status === status)
          return <section className="rbac-kanban-column" key={status}><h3>{status}<span>{columnTasks.length}</span></h3>{columnTasks.map(taskCard)}{!columnTasks.length && <small>No tasks</small>}</section>
        })}</div>
        {!visibleTasks.length && <Empty>No tasks match your filters.</Empty>}
      </section>
      {permissions.has('tasks.assign') && <section className="rbac-card rbac-span-full"><h2>Create a task</h2><form className="rbac-inline-form rbac-task-form" onSubmit={createTask}>
        <label>Title<input maxLength="200" value={taskForm.title} onChange={event => setTaskForm({ ...taskForm, title: event.target.value })} required /></label>
        <label>Priority<select value={taskForm.priority} onChange={event => setTaskForm({ ...taskForm, priority: event.target.value })}>{priorities.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Assignee<select value={taskForm.assigned_to || session.user.id} onChange={event => setTaskForm({ ...taskForm, assigned_to: event.target.value })}>{memberships.map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select></label>
        <label>Deadline<input type="date" value={taskForm.due_date} onChange={event => setTaskForm({ ...taskForm, due_date: event.target.value })} /></label>
        <label className="rbac-description-field">Description<input value={taskForm.description} onChange={event => setTaskForm({ ...taskForm, description: event.target.value })} /></label>
        <label>Department<select value={taskForm.department_id} onChange={event => setTaskForm({ ...taskForm, department_id: event.target.value, team_id: '', project_id: '' })}><option value="">No department</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Team<select value={taskForm.team_id} onChange={event => setTaskForm({ ...taskForm, team_id: event.target.value, project_id: '' })}><option value="">No team</option>{teams.filter(item => !taskForm.department_id || item.department_id === taskForm.department_id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Project<select value={taskForm.project_id} onChange={event => setTaskForm({ ...taskForm, project_id: event.target.value })}><option value="">No project</option>{projects.filter(item => item.department_id === (taskForm.department_id || null) && item.team_id === (taskForm.team_id || null)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="rbac-primary" disabled={busy}>Create task</button>
      </form></section>}
    </div>
  }

  function renderProjects() {
    return <div className="rbac-layout"><section className="rbac-card rbac-span-full">
      <h2>Projects</h2><div className="rbac-project-grid">{projects.map(project => {
        const linkedTasks = tasks.filter(task => task.project_id === project.id)
        const progress = linkedTasks.length ? Math.round(linkedTasks.filter(task => task.status === 'Completed').length / linkedTasks.length * 100) : project.progress
        return <article className="rbac-project" key={project.id}>
          {editingProject === project.id
            ? <form className="rbac-stacked-form" onSubmit={event => updateProject(event, project.id)}><label>Name<input value={projectEdit.name} onChange={event => setProjectEdit({ ...projectEdit, name: event.target.value })} required /></label><label>Description<input value={projectEdit.description} onChange={event => setProjectEdit({ ...projectEdit, description: event.target.value })} /></label><label>Deadline<input type="date" value={projectEdit.due_date} onChange={event => setProjectEdit({ ...projectEdit, due_date: event.target.value })} /></label><button className="rbac-primary">Save project</button><button type="button" className="rbac-secondary" onClick={() => setEditingProject('')}>Cancel</button></form>
            : <><div><div><h3>{project.name}</h3><p>{project.description || 'No description'}</p></div><span>{dateLabel(project.due_date)}</span></div><div className="rbac-progress-track"><i style={{ width: `${progress}%` }} /></div><small>{progress}% complete · {linkedTasks.length} tasks</small>
              {permissions.has('projects.manage') && <div className="rbac-project-actions"><button className="rbac-secondary" onClick={() => { setProjectEdit({ name: project.name, description: project.description || '', due_date: project.due_date || '' }); setEditingProject(project.id) }}>Edit</button><button className="rbac-danger-link" onClick={() => deleteProject(project.id)}>Delete</button></div>}
            </>}
        </article>
      })}</div>{!projects.length && <Empty>No projects are available in this organization.</Empty>}
    </section>
    {permissions.has('projects.create') && <section className="rbac-card rbac-span-full"><h2>Create project</h2><form className="rbac-inline-form" onSubmit={createProject}>
      <label>Name<input maxLength="160" value={projectForm.name} onChange={event => setProjectForm({ ...projectForm, name: event.target.value })} required /></label><label>Description<input value={projectForm.description} onChange={event => setProjectForm({ ...projectForm, description: event.target.value })} /></label><label>Deadline<input type="date" value={projectForm.due_date} onChange={event => setProjectForm({ ...projectForm, due_date: event.target.value })} /></label>
      <label>Department<select value={projectForm.department_id} onChange={event => setProjectForm({ ...projectForm, department_id: event.target.value, team_id: '' })}><option value="">No department</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Team<select value={projectForm.team_id} onChange={event => setProjectForm({ ...projectForm, team_id: event.target.value })}><option value="">No team</option>{teams.filter(item => !projectForm.department_id || item.department_id === projectForm.department_id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Kickoff owner<select value={projectForm.assigned_to || session.user.id} onChange={event => setProjectForm({ ...projectForm, assigned_to: event.target.value })}>{memberships.map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select></label><button className="rbac-primary" disabled={busy}>Create project</button>
    </form></section>}</div>
  }

  function renderMembers() {
    return <div className="rbac-layout"><section className="rbac-card rbac-span-full"><div className="rbac-card-heading"><div><h2>Organization members</h2><p>Role controls are enforced by database permissions.</p></div><span>{memberships.length} members</span></div>
      {memberships.map(member => <div className="rbac-member-row" key={member.user_id}><Avatar name={member.profile.display_name} url={member.profile.avatar_url} /><div className="rbac-member-info"><strong>{member.profile.display_name || 'DevFlow member'}</strong><small>{roleNames[member.role]} · joined {dateLabel(member.created_at?.slice(0, 10))}</small></div>
        {permissions.has('roles.manage') && member.role !== 'owner' && (currentRole === 'owner' || member.role !== 'admin') && <select aria-label={`Role for ${member.profile.display_name || member.user_id}`} value={member.role} onChange={event => changeRole(member.user_id, event.target.value)}>{inviteRoles.filter(role => currentRole === 'owner' || role !== 'admin').map(role => <option value={role} key={role}>{roleNames[role]}</option>)}</select>}
        {permissions.has('members.remove') && member.role !== 'owner' && (currentRole === 'owner' || member.role !== 'admin') && <button className="rbac-danger-link" onClick={() => removeMember(member.user_id)}>Remove</button>}
      </div>)}
      {invitations.map(invitation => <div className="rbac-simple-row" key={invitation.id}><strong>{invitation.email}</strong><small>Invitation · {roleNames[invitation.role]} · expires {dateLabel(invitation.expires_at.slice(0, 10))}</small></div>)}
    </section>
    {permissions.has('members.invite') && <section className="rbac-card rbac-span-full"><h2>Invite a member</h2><form className="rbac-inline-form" onSubmit={inviteMember}><label>Email<input type="email" value={inviteForm.email} onChange={event => setInviteForm({ ...inviteForm, email: event.target.value })} required /></label><label>Role<select value={inviteForm.role} onChange={event => setInviteForm({ ...inviteForm, role: event.target.value })}>{inviteRoles.filter(role => currentRole === 'owner' || role !== 'admin').map(role => <option key={role} value={role}>{roleNames[role]}</option>)}</select></label><button className="rbac-primary" disabled={busy}>Send invitation</button></form></section>}
    </div>
  }

  function renderDepartments() {
    return <div className="rbac-layout"><section className="rbac-card rbac-span-full"><h2>Departments</h2>{departments.map(department => <div className="rbac-simple-row" key={department.id}><strong>{department.name}</strong><span>{departmentMembers.filter(item => item.department_id === department.id).length} members</span>{permissions.has('departments.manage') && <button className="rbac-danger-link" onClick={() => request(async () => { const { error: deleteError } = await supabase.from('departments').delete().eq('id', department.id); if (deleteError) throw deleteError }, 'Department deleted.')}>Delete</button>}</div>)}{!departments.length && <Empty>No departments yet.</Empty>}</section>
      {permissions.has('departments.manage') && <section className="rbac-card rbac-span-full"><h2>Create department</h2><form className="rbac-inline-form" onSubmit={createDepartment}><label>Department name<input value={newDepartment} maxLength="120" onChange={event => setNewDepartment(event.target.value)} required /></label><button className="rbac-primary">Add department</button></form></section>}
      <section className="rbac-card rbac-span-full"><h2>Department membership</h2>{departments.map(department => <div className="rbac-simple-row" key={department.id}><strong>{department.name}</strong>{permissions.has('departments.manage') && <select aria-label={`Add manager to ${department.name}`} defaultValue="" onChange={event => { if (event.target.value) addScopeMember('department_memberships', department.id, event.target.value, 'manager'); event.target.value = '' }}><option value="">Add manager…</option>{memberships.filter(member => member.role === 'manager' && !departmentMembers.some(item => item.department_id === department.id && item.user_id === member.user_id)).map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select>}{departmentMembers.filter(item => item.department_id === department.id).map(item => <span className="rbac-scope-member" key={item.user_id}>{memberById.get(item.user_id)?.profile.display_name || 'Member'}{item.assignment_role === 'manager' ? ' · Manager' : ''}{permissions.has('departments.manage') && <button className="rbac-danger-link" onClick={() => request(async () => { const { error: deleteError } = await supabase.from('department_memberships').delete().eq('organization_id', organizationId).eq('department_id', department.id).eq('user_id', item.user_id); if (deleteError) throw deleteError }, 'Department membership removed.')}>Remove</button>}</span>)}</div>)}</section>
    </div>
  }

  function renderTeams() {
    return <div className="rbac-layout">    <section className="rbac-card rbac-span-full"><h2>Teams</h2><div className="rbac-project-grid">{teams.map(team => <article className="rbac-project" key={team.id}><h3>{team.name}</h3><small>{departments.find(item => item.id === team.department_id)?.name || 'Organization-wide team'}</small>{teamMembers.filter(item => item.team_id === team.id).map(item => <div className="rbac-simple-row" key={item.user_id}><strong>{memberById.get(item.user_id)?.profile.display_name || 'Member'}</strong><small>{item.assignment_role === 'lead' ? 'Team lead' : 'Member'}</small>{permissions.has('teams.manage') && <button className="rbac-danger-link" onClick={() => request(async () => { const { error: deleteError } = await supabase.from('team_memberships').delete().eq('organization_id', organizationId).eq('team_id', team.id).eq('user_id', item.user_id); if (deleteError) throw deleteError }, 'Team membership removed.')}>Remove</button>}</div>)}{permissions.has('teams.manage') && <><select aria-label={`Add team lead to ${team.name}`} defaultValue="" onChange={event => { if (event.target.value) addScopeMember('team_memberships', team.id, event.target.value, 'lead'); event.target.value = '' }}><option value="">Add team lead…</option>{memberships.filter(member => member.role === 'team_lead' && !teamMembers.some(item => item.team_id === team.id && item.user_id === member.user_id)).map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select><select aria-label={`Add member to ${team.name}`} defaultValue="" onChange={event => { if (event.target.value) addScopeMember('team_memberships', team.id, event.target.value, 'member'); event.target.value = '' }}><option value="">Add member…</option>{memberships.filter(member => !teamMembers.some(item => item.team_id === team.id && item.user_id === member.user_id)).map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)}</option>)}</select></>}{permissions.has('teams.manage') && <button className="rbac-danger-link" onClick={() => request(async () => { const { error: deleteError } = await supabase.from('teams').delete().eq('id', team.id); if (deleteError) throw deleteError }, 'Team deleted.')}>Delete team</button>}</article>)}</div>{!teams.length && <Empty>No teams yet.</Empty>}</section>
      {permissions.has('teams.manage') && <section className="rbac-card rbac-span-full"><h2>Create team</h2><form className="rbac-inline-form" onSubmit={createTeam}><label>Team name<input value={newTeam.name} maxLength="120" onChange={event => setNewTeam({ ...newTeam, name: event.target.value })} required /></label><label>Department<select value={newTeam.department_id} onChange={event => setNewTeam({ ...newTeam, department_id: event.target.value })}><option value="">No department</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="rbac-primary">Add team</button></form></section>}</div>
  }

  function renderCalendar() {
    const calendarTasks = tasks.filter(task => task.due_date).sort((a, b) => a.due_date.localeCompare(b.due_date))
    const unscheduledTasks = tasks.filter(task => !task.due_date).sort((a, b) => a.title.localeCompare(b.title))
    return <div className="rbac-layout">
      <section className="rbac-card rbac-span-full"><div className="rbac-card-heading"><div><h2>Task deadlines</h2><p>Scheduled work visible to your role.</p></div><button className="rbac-secondary" onClick={sendReminders}>Send reminders</button></div>{calendarTasks.map(task => <div className="rbac-deadline-row" key={task.id}><strong className={task.due_date < today && task.status !== 'Completed' ? 'rbac-overdue' : ''}>{dateLabel(task.due_date)}</strong><span>{task.title} · {task.status}</span><small>{memberById.get(task.assigned_to)?.profile.display_name || 'Unassigned'}</small></div>)}{!calendarTasks.length && <Empty>No scheduled tasks yet.</Empty>}</section>
      <section className="rbac-card rbac-span-full"><div className="rbac-card-heading"><div><h2>Unscheduled work</h2><p>Tasks without a deadline stay here until a date is assigned.</p></div><span>{unscheduledTasks.length}</span></div>{unscheduledTasks.map(task => <div className="rbac-deadline-row" key={task.id}><strong>No deadline</strong><span>{task.title} · {task.status}</span><small>{memberById.get(task.assigned_to)?.profile.display_name || 'Unassigned'}</small></div>)}{!unscheduledTasks.length && <Empty>No unscheduled tasks.</Empty>}</section>
    </div>
  }

  function renderAnalytics() {
    const memberStats = memberships.map(member => {
      const assigned = tasks.filter(task => task.assigned_to === member.user_id)
      const completed = assigned.filter(task => task.status === 'Completed').length
      return { member, assigned, completed }
    })
    return <div className="rbac-layout"><section className="rbac-card rbac-span-full"><h2>Productivity overview</h2><div className="rbac-metrics"><Metric label="Completed" value={completedTasks} note="Visible completed tasks" /><Metric label="Completed this week" value={completedThisWeek} note="Last 7 days" /><Metric label="Completed this month" value={completedThisMonth} note="Since the first of this month" /><Metric label="Overdue" value={overdueTasks.length} note="Past due date" alert={overdueTasks.length > 0} /><Metric label="Completion rate" value={`${completionRate}%`} note="Completed / visible tasks" /></div></section>
      <section className="rbac-card rbac-span-full"><h2>Member progress</h2>{memberStats.map(({ member, assigned, completed }) => <div className="rbac-chart-row" key={member.user_id}><span>{member.profile.display_name || 'Member'}</span><div className="rbac-progress-track"><i style={{ width: `${assigned.length ? completed / assigned.length * 100 : 0}%` }} /></div><strong>{completed}/{assigned.length}</strong></div>)}</section>
      <section className="rbac-card rbac-span-full"><h2>Project progress</h2>{projects.map(project => { const linked = tasks.filter(task => task.project_id === project.id); const done = linked.filter(task => task.status === 'Completed').length; return <div className="rbac-chart-row" key={project.id}><span>{project.name}</span><div className="rbac-progress-track"><i style={{ width: `${linked.length ? done / linked.length * 100 : project.progress}%` }} /></div><strong>{linked.length ? Math.round(done / linked.length * 100) : project.progress}%</strong></div> })}</section>
    </div>
  }

  function renderActivity() {
    return <section className="rbac-card"><h2>Organization activity</h2>{activity.map(entry => <div className="rbac-activity-row" key={entry.id}><span className="rbac-activity-dot" /><div><strong>{entry.action.replaceAll('.', ' ')}</strong><small>{memberById.get(entry.actor_id)?.profile.display_name || 'Team member'} · {new Date(entry.created_at).toLocaleString()}</small><p>{entry.entity_type}{entry.details && Object.keys(entry.details).length ? ` · ${JSON.stringify(entry.details)}` : ''}</p></div></div>)}{!activity.length && <Empty>No activity has been recorded.</Empty>}</section>
  }

  function renderNotifications() {
    return <section className="rbac-card"><h2>Notifications</h2>{notifications.map(notification => <button className={`rbac-notification ${notification.read_at ? 'is-read' : ''}`} key={notification.id} onClick={() => markNotification(notification)}><strong>{notification.title}</strong><span>{notification.body}</span><small>{new Date(notification.created_at).toLocaleString()} · {notification.read_at ? 'Read' : 'Mark read'}</small></button>)}{!notifications.length && <Empty>No notifications yet.</Empty>}</section>
  }

  function renderRoles() {
    return <section className="rbac-card"><h2>Role permissions</h2><p className="rbac-muted">The owner can customize permissions within each role's security ceiling.</p>{permissionMatrix.filter(row => row.role_name !== 'owner').map(row => <label className="rbac-permission-row" key={`${row.role_name}.${row.permission_name}`}><span><strong>{roleNames[row.role_name]} · {row.permission_name.replaceAll('.', ' ')}</strong><small>{row.default_enabled ? 'Enabled by default' : 'Disabled by default'}{!row.can_enable ? ' · fixed by role ceiling' : ''}</small></span><input type="checkbox" checked={row.enabled} disabled={!row.can_enable} onChange={event => setPermission(row, event.target.checked)} /></label>)}</section>
  }

  function renderSettings() {
    return <div className="rbac-layout">
      <section className="rbac-card"><h2>Your profile</h2><form className="rbac-stacked-form" onSubmit={updateProfile}><label>Display name<input value={profile.display_name} maxLength="120" onChange={event => setProfile({ ...profile, display_name: event.target.value })} /></label><label>Avatar URL<input type="url" value={profile.avatar_url || ''} onChange={event => setProfile({ ...profile, avatar_url: event.target.value })} /></label><button className="rbac-primary">Save profile</button></form></section>
      {permissions.has('organization.settings') && <section className="rbac-card"><h2>Organization settings</h2><form className="rbac-stacked-form" onSubmit={updateOrganization}><label>Organization name<input value={organizationName} maxLength="120" onChange={event => setOrganizationName(event.target.value)} required /></label><button className="rbac-primary">Save settings</button></form></section>}
      {currentRole === 'owner' && <section className="rbac-card rbac-span-full"><h2>Ownership and organization</h2><label>Transfer ownership<select defaultValue="" onChange={event => { if (event.target.value) request(async () => { const { error: transferError } = await supabase.rpc('transfer_organization_ownership', { p_organization_id: organizationId, p_new_owner_id: event.target.value }); if (transferError) throw transferError }, 'Ownership transferred.'); event.target.value = '' }}><option value="">Choose an active member…</option>{memberships.filter(member => member.user_id !== session.user.id).map(member => <option key={member.user_id} value={member.user_id}>{member.profile.display_name || member.user_id.slice(0, 8)} · {roleNames[member.role]}</option>)}</select></label><button className="rbac-danger-button" onClick={() => { if (window.confirm(`Permanently delete ${organizationName} and all its data?`)) request(async () => { const { error: deleteError } = await supabase.rpc('delete_organization', { p_organization_id: organizationId }); if (deleteError) throw deleteError; setOrganizationId(''); refresh() }, 'Organization deleted.') }}>Delete organization</button></section>}
      {currentRole === 'owner' && <section className="rbac-card rbac-span-full"><h2>Import existing browser data</h2><p className="rbac-muted">Copy saved local projects and tasks into this organization. This import is limited to once per organization in this browser.</p><button className="rbac-secondary" disabled={busy || Boolean(localStorage.getItem(`devflow-imported-${organizationId}`))} onClick={importLegacyWorkspace}>{localStorage.getItem(`devflow-imported-${organizationId}`) ? 'Already imported in this browser' : 'Import local projects and tasks'}</button></section>}
    </div>
  }

  const pageContent = {
    overview: renderOverview,
    members: renderMembers,
    departments: renderDepartments,
    teams: renderTeams,
    projects: renderProjects,
    tasks: renderTasks,
    calendar: renderCalendar,
    analytics: renderAnalytics,
    activity: renderActivity,
    roles: renderRoles,
    notifications: renderNotifications,
    settings: renderSettings,
    github: () => <GitHubLookup />,
  }
  const canViewSelectedPage = page === 'github' ? permissions.has('profile.edit') : canAccessPage(page, permissions)
  const effectivePage = page
  const activePage = pages.find(item => item.id === effectivePage)
  const currentTitle = activePage?.label || (effectivePage === 'github' ? 'GitHub' : 'Overview')

  return <div className={`rbac-app ${theme === 'light' ? 'rbac-light' : ''}`}>
    <aside className="rbac-sidebar">
      <div className="rbac-brand"><span>d</span><strong>DevFlow<span>.</span></strong></div>
      <label className="rbac-org-switcher">Organization<select value={organizationId} onChange={event => { clearOrganizationData(); setOrganizationId(event.target.value); setPage('overview') }}>{organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>
      <nav className="rbac-navigation">{navigation.map(item => <button className={effectivePage === item.id ? 'active' : ''} key={item.id} onClick={() => setPage(item.id)}><span>{icons[item.id]}</span>{item.label}</button>)}</nav>
      {permissions.has('members.invite') && <div className="rbac-sidebar-invites">{invitations.length} pending invitation{invitations.length === 1 ? '' : 's'}<button onClick={() => setPage('members')}>Manage invitations</button></div>}
      <div className="rbac-sidebar-footer"><strong>{displayName}</strong><small>{roleNames[currentRole] || currentRole}</small><button onClick={signOut}>Sign out</button></div>
    </aside>
    <main className="rbac-main">
      <header className="rbac-topbar"><div><span>{organizationName}</span><b>/</b><strong>{currentTitle}</strong></div><div className="rbac-top-actions"><span>{busy ? 'Syncing…' : 'Synced with Supabase'}</span><button className="rbac-notification-shortcut" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☼ Light' : '☾ Dark'}</button><button className="rbac-notification-shortcut" onClick={() => setPage('notifications')}>♢ {notifications.filter(item => !item.read_at).length}</button><button className="rbac-ai-shortcut" onClick={() => setPage('tasks')}>☷ <span>Tasks</span></button></div></header>
      <div className="rbac-page-heading"><div><p>{organizationName.toUpperCase()}</p><h1>{currentTitle}</h1><span>{roleNames[currentRole]} access · policy-enforced</span></div></div>
      {error && <p className="rbac-error rbac-global-message" role="alert">{error}</p>}
      {message && <p className="rbac-notice rbac-global-message" role="status">{message}</p>}
      {canViewSelectedPage
        ? pageContent[effectivePage]?.()
        : <section className="rbac-card rbac-access-denied" role="alert"><h2>Access restricted</h2><p>Your current organization role does not have permission to view this page. If you think this is a mistake, contact your organization administrator.</p><button className="rbac-primary" onClick={() => setPage(pages[0]?.id || 'overview')}>Return to an available page</button></section>}
      <footer className="rbac-footer">DEVFLOW · ORGANIZATION WORKSPACE · ROW-LEVEL SECURITY</footer>
    </main>
  </div>
}
