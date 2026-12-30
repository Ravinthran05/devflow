import { useEffect, useMemo, useState } from 'react'
import { parseTaskCommand } from './taskCommand.js'
import SecureOrganizationApp from './rbac/SecureOrganizationApp.jsx'
import { supabaseConfigState } from './rbac/supabaseClient.js'
import './App.css'
import './Workspace.css'

const taskStatuses = ['To Do', 'In Progress', 'In Review', 'Completed']
const priorities = ['Low', 'Medium', 'High']
const memberRoles = ['Member', 'Manager', 'Team Lead']
const defaultTasks = [
  { id: 1, title: 'Set up React project', priority: 'High', done: false },
  { id: 2, title: 'Design dashboard UI', priority: 'Medium', done: false },
  { id: 3, title: 'Connect GitHub API', priority: 'Low', done: false },
  { id: 4, title: 'Build task manager', priority: 'Medium', done: false },
]
const defaultProjects = [
  { id: 1, name: 'Portfolio Website', description: 'Personal website', progress: 75 },
  { id: 2, name: 'DevFlow', description: 'Developer workspace', progress: 35 },
  { id: 3, name: 'Expense Tracker', description: 'Finance application', progress: 60 },
]
const navigation = [
  { heading: 'WORKSPACE', items: [['Overview', '⌂'], ['Projects', '▧'], ['Tasks', '☷'], ['Calendar', '▦']] },
  { heading: 'PEOPLE', items: [['Team', '♧'], ['Activity', '◷'], ['Analytics', '▥'], ['GitHub', '⌘']] },
  { heading: 'PREFERENCES', items: [['Assistant', '✦'], ['Settings', '⚙']] },
]

function readData(key, fallback) {
  try {
    const stored = localStorage.getItem(key)
    return stored === null ? fallback : JSON.parse(stored)
  } catch {
    return fallback
  }
}

function dateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(value) {
  if (!value) return 'No deadline'
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'U'
}

function LocalWorkspace() {
  const [profileName, setProfileName] = useState(() => readData('devflow-profile-name', 'Ravi'))
  const [profileRole, setProfileRole] = useState(() => readData('devflow-profile-role', 'Admin'))
  const [workspaceName, setWorkspaceName] = useState(() => readData('devflow-workspace-name', 'DevFlow Workspace'))
  const [theme, setTheme] = useState(() => readData('devflow-theme', 'dark'))
  const ownerId = 'member-owner'
  const [members, setMembers] = useState(() => {
    const saved = readData('devflow-members', null)
    if (Array.isArray(saved) && saved.length) return saved
    return [{
      id: ownerId,
      name: readData('devflow-profile-name', 'Ravi'),
      role: readData('devflow-profile-role', 'Admin'),
      details: 'Workspace administrator',
      photo: '',
    }]
  })
  const [tasks, setTasks] = useState(() => {
    const saved = readData('devflow-tasks', defaultTasks)
    return (Array.isArray(saved) ? saved : defaultTasks).map(task => ({
      ...task,
      id: task.id ?? Date.now() + Math.random(),
      description: task.description || '',
      priority: priorities.includes(task.priority) ? task.priority : 'Medium',
      dueDate: task.dueDate || '',
      status: task.status || (task.done ? 'Completed' : 'To Do'),
      assigneeId: task.assigneeId || ownerId,
      projectId: task.projectId || '',
      createdAt: task.createdAt || '',
      completedAt: task.completedAt || '',
    }))
  })
  const [projects, setProjects] = useState(() => {
    const saved = readData('devflow-projects', defaultProjects)
    return (Array.isArray(saved) ? saved : defaultProjects).map(project => ({
      ...project,
      id: project.id ?? Date.now() + Math.random(),
      description: project.description || '',
      progress: Number(project.progress) || 0,
      dueDate: project.dueDate || '',
      memberIds: project.memberIds || [],
    }))
  })
  const [activity, setActivity] = useState(() => {
    const saved = readData('devflow-activity', [])
    if (!Array.isArray(saved)) return []
    return saved.filter(entry => entry !== 'Welcome to DevFlow!' && entry?.text !== 'Welcome to DevFlow!').map((entry, index) => typeof entry === 'string'
      ? { id: `legacy-${index}`, text: entry, actor: profileName, createdAt: '', memberId: ownerId }
      : entry)
  })
  const [activePage, setActivePage] = useState('Overview')
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [dialog, setDialog] = useState(null)
  const [form, setForm] = useState({})
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ status: 'All statuses', priority: 'All priorities', deadline: 'All deadlines', member: 'All members', project: 'All projects' })
  const [assistantCommand, setAssistantCommand] = useState('')
  const [assistantResult, setAssistantResult] = useState('')
  const [githubUsername, setGithubUsername] = useState('')
  const [githubData, setGithubData] = useState(null)
  const [githubError, setGithubError] = useState('')
  const [githubLoading, setGithubLoading] = useState(false)
  const [clockNow] = useState(() => Date.now())

  useEffect(() => { localStorage.setItem('devflow-members', JSON.stringify(members)) }, [members])
  useEffect(() => { localStorage.setItem('devflow-tasks', JSON.stringify(tasks)) }, [tasks])
  useEffect(() => { localStorage.setItem('devflow-projects', JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem('devflow-activity', JSON.stringify(activity)) }, [activity])
  useEffect(() => { localStorage.setItem('devflow-theme', JSON.stringify(theme)) }, [theme])
  useEffect(() => { localStorage.setItem('devflow-workspace-name', JSON.stringify(workspaceName)) }, [workspaceName])
  useEffect(() => { localStorage.setItem('devflow-profile-name', JSON.stringify(profileName)) }, [profileName])
  useEffect(() => { localStorage.setItem('devflow-profile-role', JSON.stringify(profileRole)) }, [profileRole])

  const today = dateKey()
  const completedTasks = tasks.filter(task => task.status === 'Completed').length
  const pendingTasks = tasks.length - completedTasks
  const overdueTasks = tasks.filter(task => task.status !== 'Completed' && task.dueDate && task.dueDate < today)
  const completionRate = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0
  function completedSince(memberId, earliest) {
    return activity.filter(entry =>
      entry.text?.startsWith('completed “')
      && (!memberId || entry.memberId === memberId)
      && entry.createdAt
      && new Date(entry.createdAt).getTime() >= earliest.getTime()
    ).length
  }
  const weekStart = new Date(clockNow - 7 * 24 * 60 * 60 * 1000)
  const monthStart = new Date(clockNow)
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const selectedMember = members.find(member => member.id === selectedMemberId)
  const filteredTasks = useMemo(() => tasks.filter(task => {
    const matchesText = `${task.title} ${task.description}`.toLowerCase().includes(query.trim().toLowerCase())
    return matchesText
      && (filters.status === 'All statuses' || task.status === filters.status)
      && (filters.priority === 'All priorities' || task.priority === filters.priority)
      && (filters.deadline === 'All deadlines'
        || (filters.deadline === 'Overdue' && task.status !== 'Completed' && task.dueDate && task.dueDate < today)
        || (filters.deadline === 'Upcoming' && task.status !== 'Completed' && task.dueDate && task.dueDate >= today)
        || (filters.deadline === 'No deadline' && !task.dueDate))
      && (filters.member === 'All members' || task.assigneeId === filters.member)
      && (filters.project === 'All projects' || String(task.projectId) === filters.project)
  }), [tasks, query, filters, today])

  function recordActivity(text, memberId = ownerId) {
    setActivity(previous => [{
      id: `${Date.now()}-${Math.random()}`,
      text,
      actor: profileName,
      memberId,
      createdAt: new Date().toISOString(),
    }, ...previous].slice(0, 200))
  }

  function openDialog(type, item = null) {
    setDialog({ type, id: item?.id })
    if (type === 'task') {
      setForm(item ? { ...item } : {
        title: '', description: '', priority: 'Medium', dueDate: '',
        status: 'To Do', assigneeId: selectedMemberId || ownerId, projectId: '',
      })
    } else if (type === 'member') {
      setForm(item ? { ...item } : { name: '', role: 'Member', details: '', photo: '' })
    } else {
      setForm(item ? { ...item } : { name: '', description: '', dueDate: '', memberIds: [] })
    }
  }

  function saveDialog(event) {
    event.preventDefault()
    const item = dialog?.id
    if (dialog?.type === 'task') {
      const title = form.title.trim()
      if (!title) return
      const status = form.status || 'To Do'
      const selectedProject = projects.find(project => String(project.id) === String(form.projectId))
      const updated = {
        ...form,
        title,
        id: item || Date.now(),
        done: status === 'Completed',
        projectId: selectedProject?.id || '',
        createdAt: form.createdAt || new Date().toISOString(),
        completedAt: status === 'Completed'
          ? (form.status === 'Completed' && form.completedAt ? form.completedAt : new Date().toISOString())
          : '',
      }
      setTasks(previous => item
        ? previous.map(task => task.id === item ? updated : task)
        : [...previous, updated])
      if (!item) {
        recordActivity(`created task “${title}”`, updated.assigneeId)
        recordActivity(`assigned “${title}” to ${members.find(member => member.id === updated.assigneeId)?.name || 'a team member'}`)
      } else {
        const oldTask = tasks.find(task => task.id === item)
        if (oldTask?.status !== status) recordActivity(`changed “${title}” to ${status}`, updated.assigneeId)
        if (oldTask?.assigneeId !== updated.assigneeId) recordActivity(`reassigned “${title}” to ${members.find(member => member.id === updated.assigneeId)?.name || 'a team member'}`)
        if (status === 'Completed' && oldTask?.status !== 'Completed') recordActivity(`completed “${title}”`, updated.assigneeId)
        if (status !== 'Completed' && oldTask?.status === 'Completed') recordActivity(`reopened “${title}”`, updated.assigneeId)
      }
    } else if (dialog?.type === 'member') {
      const name = form.name.trim()
      if (!name) return
      const updated = { ...form, name, id: item || `member-${Date.now()}` }
      setMembers(previous => item
        ? previous.map(member => member.id === item ? updated : member)
        : [...previous, updated])
      if (!item) recordActivity(`added team member ${name}`, updated.id)
      if (item === ownerId) {
        setProfileName(name)
        setProfileRole(updated.role)
      }
    } else if (dialog?.type === 'project') {
      const name = form.name.trim()
      if (!name) return
      const updated = { ...form, name, id: item || Date.now(), progress: item ? projects.find(project => project.id === item)?.progress || 0 : 0 }
      setProjects(previous => item
        ? previous.map(project => project.id === item ? { ...project, ...updated } : project)
        : [...previous, updated])
      if (item) {
        setTasks(previous => previous.map(task =>
          task.projectKickoff && String(task.projectId) === String(item)
            ? { ...task, title: `Project kickoff: ${name}`, description: `Initial tracking task for ${name}.`, dueDate: updated.dueDate }
            : task
        ))
      } else {
        const assigneeId = updated.memberIds[0] || ownerId
        const kickoffTask = {
          id: `project-kickoff-${updated.id}`,
          title: `Project kickoff: ${name}`,
          description: `Initial tracking task for ${name}.`,
          priority: 'Medium',
          dueDate: updated.dueDate,
          status: 'To Do',
          done: false,
          assigneeId,
          projectId: updated.id,
          projectKickoff: true,
          createdAt: new Date().toISOString(),
          completedAt: '',
        }
        setTasks(previous => [...previous, kickoffTask])
        recordActivity(`created project ${name}`)
        recordActivity(`created kickoff task for ${name}`, assigneeId)
      }
    }
    setDialog(null)
  }

  function changeTaskStatus(task, status) {
    if (task.status === status) return
    setTasks(previous => previous.map(item => item.id === task.id
      ? { ...item, status, done: status === 'Completed', completedAt: status === 'Completed' ? new Date().toISOString() : '' }
      : item))
    recordActivity(status === 'Completed' ? `completed “${task.title}”` : `changed “${task.title}” to ${status}`, task.assigneeId)
  }

  function removeTask(task) {
    if (!window.confirm(`Delete “${task.title}”?`)) return
    setTasks(previous => previous.filter(item => item.id !== task.id))
    recordActivity(`deleted task “${task.title}”`)
  }

  function removeMember(member) {
    if (member.id === ownerId) return
    if (!window.confirm(`Remove ${member.name}? Their tasks will be reassigned to ${profileName}.`)) return
    setMembers(previous => previous.filter(item => item.id !== member.id))
    setTasks(previous => previous.map(task => task.assigneeId === member.id ? { ...task, assigneeId: ownerId } : task))
    setProjects(previous => previous.map(project => ({ ...project, memberIds: project.memberIds.filter(id => id !== member.id) })))
    recordActivity(`removed team member ${member.name}`)
    if (selectedMemberId === member.id) setSelectedMemberId('')
  }

  function removeProject(project) {
    if (!window.confirm(`Delete project “${project.name}”? Tasks will be kept without a project.`)) return
    setProjects(previous => previous.filter(item => item.id !== project.id))
    setTasks(previous => previous.map(task => task.projectId === project.id ? { ...task, projectId: '' } : task))
    recordActivity(`deleted project ${project.name}`)
  }

  function sendReminders() {
    const dueToday = tasks.filter(task => task.status !== 'Completed' && task.dueDate && task.dueDate <= today)
    if (!dueToday.length) {
      setAssistantResult('There are no open tasks due today or overdue.')
      return
    }
    if (!('Notification' in window)) {
      setAssistantResult(`${dueToday.length} task${dueToday.length === 1 ? '' : 's'} need attention: ${dueToday.map(task => task.title).join(', ')}`)
      return
    }
    if (Notification.permission === 'granted') {
      new Notification('DevFlow task reminders', { body: `${dueToday.length} task${dueToday.length === 1 ? '' : 's'} due today or overdue.` })
      setAssistantResult(`Reminder sent for ${dueToday.length} task${dueToday.length === 1 ? '' : 's'}.`)
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          new Notification('DevFlow task reminders', { body: `${dueToday.length} task${dueToday.length === 1 ? '' : 's'} due today or overdue.` })
          setAssistantResult(`Reminder sent for ${dueToday.length} task${dueToday.length === 1 ? '' : 's'}.`)
        } else {
          setAssistantResult(`${dueToday.length} task${dueToday.length === 1 ? '' : 's'} need attention: ${dueToday.map(task => task.title).join(', ')}`)
        }
      })
    } else {
      setAssistantResult(`${dueToday.length} task${dueToday.length === 1 ? '' : 's'} need attention: ${dueToday.map(task => task.title).join(', ')}`)
    }
  }

  function runAssistant(event) {
    event.preventDefault()
    const parsed = parseTaskCommand(assistantCommand.trim())
    if (!parsed.length) {
      setAssistantResult('Try “Add a high priority task to review the release tomorrow.”')
      return
    }
    const created = parsed.map((task, index) => ({
      ...task,
      id: Date.now() + index,
      status: 'To Do',
      assigneeId: selectedMemberId || ownerId,
      projectId: '',
      description: '',
      createdAt: new Date().toISOString(),
      completedAt: '',
    }))
    setTasks(previous => [...previous, ...created])
    created.forEach(task => recordActivity(`created task “${task.title}”`, task.assigneeId))
    setAssistantResult(`Added ${created.length} task${created.length === 1 ? '' : 's'} to the task board.`)
    setAssistantCommand('')
  }

  async function lookupGithub(event) {
    event.preventDefault()
    const username = githubUsername.trim()
    if (!username) return

    setGithubLoading(true)
    setGithubError('')
    setGithubData(null)
    try {
      const headers = { Accept: 'application/vnd.github+json' }
      const [profileResponse, reposResponse] = await Promise.all([
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers }),
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=6&sort=updated`, { headers }),
      ])
      if (!profileResponse.ok) {
        throw new Error(profileResponse.status === 404
          ? 'GitHub user not found.'
          : 'Unable to reach GitHub right now.')
      }
      if (!reposResponse.ok) throw new Error('Unable to load this user’s repositories.')
      setGithubData({
        profile: await profileResponse.json(),
        repos: await reposResponse.json(),
      })
      recordActivity(`Looked up GitHub profile: ${username}`)
    } catch (error) {
      setGithubError(error instanceof Error ? error.message : 'Unable to load GitHub profile.')
    } finally {
      setGithubLoading(false)
    }
  }

  const pageTitles = {
    Overview: ['Team overview', 'A live view of your projects, workload, and team activity.'],
    Projects: ['Projects', 'Plan work across projects and keep every deadline in view.'],
    Tasks: ['Task board', 'Assign, prioritize, and track work from one place.'],
    Calendar: ['Team calendar', 'Upcoming deadlines and work that needs attention.'],
    Team: ['Your team', 'Member profiles, assigned work, and individual progress.'],
    Activity: ['Activity', 'A chronological record of updates in this workspace.'],
    Analytics: ['Analytics', 'Progress calculated from the tasks and projects in your workspace.'],
    Assistant: ['Task assistant', 'Create tasks with a short natural-language command.'],
    GitHub: ['GitHub integration', 'Look up public developer profiles and recently updated repositories.'],
    Settings: ['Workspace settings', 'Manage your workspace preferences and profile.'],
  }

  function taskRow(task) {
    const assignee = members.find(member => member.id === task.assigneeId)
    const project = projects.find(item => item.id === task.projectId)
    const overdue = task.status !== 'Completed' && task.dueDate && task.dueDate < today
    return (
      <article className="task-row" key={task.id}>
        <div className={`task-status-mark ${task.status === 'Completed' ? 'is-complete' : ''}`} aria-hidden="true">
          {task.status === 'Completed' ? '✓' : '·'}
        </div>
        <div className="task-description">
          <strong>{task.title}</strong>
          <p>{task.description || project?.name || 'No description'}</p>
        </div>
        <span className={`priority-pill ${task.priority.toLowerCase()}`}>{task.priority}</span>
        <span className="assignee-cell">
          <Avatar member={assignee} />
          <span>{assignee?.name || 'Unassigned'}</span>
        </span>
        <span className={`due-cell ${overdue ? 'overdue' : ''}`}>{overdue ? 'Overdue · ' : ''}{formatDate(task.dueDate)}</span>
        <select
          className="status-select"
          value={task.status}
          aria-label={`Status for ${task.title}`}
          onChange={event => changeTaskStatus(task, event.target.value)}
        >
          {taskStatuses.map(status => <option key={status}>{status}</option>)}
        </select>
        <button className="icon-button" type="button" aria-label={`Edit ${task.title}`} onClick={() => openDialog('task', task)}>•••</button>
      </article>
    )
  }

  function renderOverview() {
    const workload = members.map(member => ({
      member,
      assigned: tasks.filter(task => task.assigneeId === member.id).length,
      completed: tasks.filter(task => task.assigneeId === member.id && task.status === 'Completed').length,
    }))
    const recent = activity.slice(0, 5)
    return (
      <>
        <section className="welcome-strip">
          <div>
            <p className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase()}</p>
            <h2>Good to see you, {profileName} <span>✦</span></h2>
            <p>Here’s what’s happening across your team today.</p>
          </div>
          <div className="welcome-actions">
            <button type="button" className="secondary-button" onClick={sendReminders}>◷ <span>Send reminders</span></button>
            <button type="button" className="primary-button" onClick={() => openDialog('task')}>＋ New task</button>
          </div>
        </section>
        {assistantResult && <p className="inline-notice" role="status">{assistantResult}</p>}
        <section className="metric-grid">
          <Metric icon="♧" label="Team members" value={members.length} note="Active in workspace" />
          <Metric icon="▧" label="Active projects" value={projects.length} note="In this workspace" />
          <Metric icon="☷" label="Open tasks" value={pendingTasks} note={`${overdueTasks.length} overdue`} alert={overdueTasks.length > 0} />
          <Metric icon="◉" label="Completion rate" value={`${completionRate}%`} note={`${completedTasks} tasks completed`} />
        </section>
        <div className="overview-grid">
          <section className="panel workload-panel">
            <div className="section-heading"><div><h3>Team workload</h3><p>Tasks assigned by member</p></div><button className="text-button" onClick={() => setActivePage('Team')}>View team →</button></div>
            {workload.map(({ member, assigned, completed }) => (
              <button className="workload-row" key={member.id} onClick={() => { setSelectedMemberId(member.id); setActivePage('Team') }}>
                <Avatar member={member} />
                <span className="workload-name"><strong>{member.name}</strong><small>{member.role}</small></span>
                <span className="workload-bar"><i style={{ width: `${assigned ? completed / assigned * 100 : 0}%` }} /></span>
                <span className="workload-count">{completed}/{assigned}</span>
              </button>
            ))}
            {!members.length && <Empty text="Add a team member to start tracking workload." />}
          </section>
          <section className="panel">
            <div className="section-heading"><div><h3>Tasks by status</h3><p>Current team progress</p></div><span className="live-indicator">LIVE</span></div>
            <div className="status-chart">
              {taskStatuses.map((status, index) => {
                const count = tasks.filter(task => task.status === status).length
                return <div className="chart-row" key={status}><span>{status}</span><div className={`chart-track tone-${index}`}><i style={{ width: `${tasks.length ? count / tasks.length * 100 : 0}%` }} /></div><strong>{count}</strong></div>
              })}
            </div>
            <div className="chart-footnote"><span><i /> {completedTasks} complete</span><span>{pendingTasks} open</span></div>
          </section>
          <section className="panel recent-panel">
            <div className="section-heading"><div><h3>Recent activity</h3><p>Latest team updates</p></div><button className="text-button" onClick={() => setActivePage('Activity')}>View all →</button></div>
            <ActivityList entries={recent} members={members} />
          </section>
          <section className="panel deadlines-panel">
            <div className="section-heading"><div><h3>Upcoming deadlines</h3><p>What’s due next</p></div><button className="text-button" onClick={() => setActivePage('Calendar')}>Calendar →</button></div>
            {tasks.filter(task => task.status !== 'Completed' && task.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4).map(task => (
              <div className="deadline-row" key={task.id}><div className="deadline-date"><strong>{new Date(`${task.dueDate}T00:00:00`).getDate()}</strong><small>{new Date(`${task.dueDate}T00:00:00`).toLocaleDateString(undefined, { month: 'short' })}</small></div><div><strong>{task.title}</strong><small>{members.find(member => member.id === task.assigneeId)?.name || 'Unassigned'}</small></div><span className={task.dueDate < today ? 'overdue' : ''}>{task.dueDate < today ? 'Late' : formatDate(task.dueDate)}</span></div>
            ))}
            {!tasks.some(task => task.status !== 'Completed' && task.dueDate) && <Empty text="No upcoming deadlines. Add a due date to a task to see it here." />}
          </section>
        </div>
      </>
    )
  }

  function renderTasks() {
    return <section className="panel task-board">
      <div className="toolbar">
        <label className="search-box"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tasks..." aria-label="Search tasks" /></label>
        <div className="filter-controls">
          <select aria-label="Filter by status" value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value })}><option>All statuses</option>{taskStatuses.map(status => <option key={status}>{status}</option>)}</select>
          <select aria-label="Filter by priority" value={filters.priority} onChange={event => setFilters({ ...filters, priority: event.target.value })}><option>All priorities</option>{priorities.map(priority => <option key={priority}>{priority}</option>)}</select>
          <select aria-label="Filter by deadline" value={filters.deadline} onChange={event => setFilters({ ...filters, deadline: event.target.value })}><option>All deadlines</option><option>Overdue</option><option>Upcoming</option><option>No deadline</option></select>
          <select aria-label="Filter by member" value={filters.member} onChange={event => setFilters({ ...filters, member: event.target.value })}><option>All members</option>{members.map(member => <option value={member.id} key={member.id}>{member.name}</option>)}</select>
          <select aria-label="Filter by project" value={filters.project} onChange={event => setFilters({ ...filters, project: event.target.value })}><option>All projects</option>{projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select>
        </div>
      </div>
      <div className="task-table-head"><span>Task</span><span>Priority</span><span>Assignee</span><span>Deadline</span><span>Status</span><span /></div>
      {filteredTasks.map(taskRow)}
      {!filteredTasks.length && <Empty text={tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Create one to get started.'} />}
      <div className="table-foot">{filteredTasks.length} of {tasks.length} tasks</div>
    </section>
  }

  function renderTeam() {
    const member = selectedMember
    if (member) {
      const assigned = tasks.filter(task => task.assigneeId === member.id)
      const completed = assigned.filter(task => task.status === 'Completed').length
      const memberActivity = activity.filter(entry => entry.memberId === member.id)
      return <>
        <button className="back-link" onClick={() => setSelectedMemberId('')}>← All team members</button>
        <section className="member-profile panel">
          <Avatar member={member} size="large" />
          <div className="member-profile-copy"><p className="eyebrow">TEAM MEMBER</p><h2>{member.name}</h2><p>{member.role}{member.details ? ` · ${member.details}` : ''}</p></div>
          <div className="member-actions"><button className="secondary-button" onClick={() => openDialog('member', member)}>Edit profile</button>{member.id !== ownerId && <button className="icon-button danger-icon" aria-label={`Remove ${member.name}`} onClick={() => removeMember(member)}>×</button>}</div>
        </section>
        <section className="metric-grid member-metrics"><Metric label="Assigned tasks" value={assigned.length} note="Total workload" /><Metric label="Completed" value={completed} note="Finished tasks" /><Metric label="Completed this week" value={completedSince(member.id, weekStart)} note="Recorded in the last 7 days" /><Metric label="Completed this month" value={completedSince(member.id, monthStart)} note="Since the start of this month" /></section>
        <div className="overview-grid">
          <section className="panel span-two"><div className="section-heading"><div><h3>Assigned tasks</h3><p>Work currently assigned to {member.name}</p></div><button className="primary-button small-button" onClick={() => openDialog('task')}>＋ Assign task</button></div>{assigned.length ? assigned.map(taskRow) : <Empty text="No tasks assigned to this member yet." />}</section>
          <section className="panel"><div className="section-heading"><div><h3>Activity timeline</h3><p>Updates by {member.name}</p></div></div><ActivityList entries={memberActivity.slice(0, 8)} members={members} /></section>
        </div>
      </>
    }
    return <>
      <div className="section-heading page-section-heading"><div><h3>Team members <span className="count-badge">{members.length}</span></h3><p>Open a profile to see assigned work and activity.</p></div><button className="primary-button" onClick={() => openDialog('member')}>＋ Add member</button></div>
      <section className="member-grid">
        {members.map(person => {
          const assigned = tasks.filter(task => task.assigneeId === person.id)
          const completed = assigned.filter(task => task.status === 'Completed').length
          return <button className="member-card panel" key={person.id} onClick={() => setSelectedMemberId(person.id)}>
            <div className="member-card-top"><Avatar member={person} size="large" /><span className={person.id === ownerId ? 'role-chip admin-chip' : 'role-chip'}>{person.role}</span></div>
            <h3>{person.name}</h3><p>{person.details || 'Team member'}</p>
            <div className="member-progress-label"><span>Task completion</span><strong>{assigned.length ? Math.round(completed / assigned.length * 100) : 0}%</strong></div>
            <div className="progress-track"><i style={{ width: `${assigned.length ? completed / assigned.length * 100 : 0}%` }} /></div>
            <div className="member-card-foot"><span>{assigned.length} assigned</span><span>{completed} completed →</span></div>
          </button>
        })}
      </section>
    </>
  }

  function renderProjects() {
    return <>
      <div className="section-heading page-section-heading"><div><h3>All projects <span className="count-badge">{projects.length}</span></h3><p>Project health and ownership, based on your workspace data.</p></div></div>
      <section className="projects-grid">
        {projects.map(project => {
          const projectTasks = tasks.filter(task => String(task.projectId) === String(project.id))
          const progress = projectTasks.length ? Math.round(projectTasks.filter(task => task.status === 'Completed').length / projectTasks.length * 100) : project.progress
          const assignedPeople = members.filter(person => project.memberIds.includes(person.id))
          return <article className="project-card panel" key={project.id}>
            <div className="project-card-heading"><span className="project-mark">◈</span><button className="icon-button" aria-label={`Edit ${project.name}`} onClick={() => openDialog('project', project)}>•••</button></div>
            <h3>{project.name}</h3><p>{project.description || 'No project description yet.'}</p>
            <div className="project-progress-caption"><span>Completion</span><strong>{progress}%</strong></div><div className="progress-track"><i style={{ width: `${progress}%` }} /></div>
            <div className="project-card-details"><span>◷ {project.dueDate ? formatDate(project.dueDate) : 'No deadline'}</span><span>☷ {projectTasks.length} tasks</span></div>
            <div className="project-members">{assignedPeople.length ? assignedPeople.map(person => <span key={person.id} title={person.name}><Avatar member={person} /></span>) : <small>No members assigned</small>}<button className="text-button" onClick={() => { setFilters({ ...filters, project: project.id }); setActivePage('Tasks') }}>View tasks →</button></div>
            <button className="project-delete" onClick={() => removeProject(project)}>Delete project</button>
          </article>
        })}
        {!projects.length && <div className="panel empty-panel"><Empty text="No projects yet. Create your first project." /></div>}
      </section>
    </>
  }

  function renderCalendar() {
    const scheduled = tasks.filter(task => task.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    const unscheduled = tasks.filter(task => !task.dueDate && task.status !== 'Completed')
    const grouped = scheduled.reduce((result, task) => {
      result[task.dueDate] = [...(result[task.dueDate] || []), task]
      return result
    }, {})
    return <section className="panel calendar-panel">
      <div className="section-heading"><div><h3>Task deadlines</h3><p>{scheduled.length} scheduled and {unscheduled.length} unscheduled open task{scheduled.length + unscheduled.length === 1 ? '' : 's'}.</p></div><button className="secondary-button" onClick={sendReminders}>◷ Send reminders</button></div>
      {assistantResult && <p className="inline-notice" role="status">{assistantResult}</p>}
      {Object.entries(grouped).map(([date, dayTasks]) => <div className="calendar-day" key={date}>
        <div className={`calendar-date ${date < today ? 'overdue' : ''}`}><strong>{new Date(`${date}T00:00:00`).getDate()}</strong><span>{new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short' })}{date === today ? ' · Today' : ''}</span></div>
        <div className="calendar-day-tasks">{dayTasks.map(task => <div className={`calendar-task ${task.status === 'Completed' ? 'finished' : ''}`} key={task.id}><span className={`calendar-task-dot ${task.priority.toLowerCase()}`} /><div><strong>{task.title}</strong><small>{projects.find(project => String(project.id) === String(task.projectId))?.name || 'No project'} · {members.find(person => person.id === task.assigneeId)?.name || 'Unassigned'} · {task.status}</small></div><span className={`priority-pill ${task.priority.toLowerCase()}`}>{task.priority}</span></div>)}</div>
      </div>)}
      {unscheduled.length > 0 && <div className="calendar-day"><div className="calendar-date"><strong>—</strong><span>No deadline</span></div><div className="calendar-day-tasks">{unscheduled.map(task => <div className="calendar-task" key={task.id}><span className={`calendar-task-dot ${task.priority.toLowerCase()}`} /><div><strong>{task.title}</strong><small>{projects.find(project => String(project.id) === String(task.projectId))?.name || 'No project'} · {members.find(person => person.id === task.assigneeId)?.name || 'Unassigned'} · {task.status}</small></div><span className={`priority-pill ${task.priority.toLowerCase()}`}>{task.priority}</span></div>)}</div></div>}
      {!scheduled.length && !unscheduled.length && <Empty text="No tasks have deadlines or open work. Add a project or a due date to see work here." />}
    </section>
  }

  function renderAnalytics() {
    const statusCounts = taskStatuses.map(status => ({ status, count: tasks.filter(task => task.status === status).length }))
    const projectStats = projects.map(project => {
      const projectTasks = tasks.filter(task => String(task.projectId) === String(project.id))
      const progress = projectTasks.length ? Math.round(projectTasks.filter(task => task.status === 'Completed').length / projectTasks.length * 100) : project.progress
      return { project, progress, count: projectTasks.length }
    })
    return <>
      <section className="metric-grid"><Metric label="Team completion" value={`${completionRate}%`} note={`${completedTasks} of ${tasks.length} tasks complete`} /><Metric label="Overdue work" value={overdueTasks.length} note="Open tasks past deadline" alert={overdueTasks.length > 0} /><Metric label="Completed this week" value={completedSince('', weekStart)} note="Recorded in the last 7 days" /><Metric label="Completed this month" value={completedSince('', monthStart)} note="Since the start of this month" /></section>
      <div className="analytics-layout">
        <section className="panel"><div className="section-heading"><div><h3>Work by status</h3><p>Current tasks grouped by status</p></div></div><div className="analytics-bars">{statusCounts.map((item, index) => <div className="analytics-bar" key={item.status}><div className="analytics-bar-top"><span>{item.status}</span><strong>{item.count}</strong></div><div className="chart-track"><i className={`tone-${index}`} style={{ width: `${tasks.length ? item.count / tasks.length * 100 : 0}%` }} /></div></div>)}</div></section>
        <section className="panel"><div className="section-heading"><div><h3>Member progress</h3><p>Completed tasks per member</p></div></div>{members.map(member => { const assigned = tasks.filter(task => task.assigneeId === member.id); const count = assigned.filter(task => task.status === 'Completed').length; const percent = assigned.length ? Math.round(count / assigned.length * 100) : 0; return <div className="member-analytics" key={member.id}><Avatar member={member} /><span>{member.name}</span><div className="progress-track"><i style={{ width: `${percent}%` }} /></div><strong>{count}/{assigned.length}</strong></div> })}</section>
        <section className="panel"><div className="section-heading"><div><h3>Project progress</h3><p>Task progress where tasks are linked; otherwise saved project progress</p></div></div>{projectStats.map(({ project, progress, count }) => <div className="project-analytics" key={project.id}><div><strong>{project.name}</strong><span>{count} linked task{count === 1 ? '' : 's'}</span></div><div className="progress-track"><i style={{ width: `${progress}%` }} /></div><b>{progress}%</b></div>)}</section>
        <section className="panel"><div className="section-heading"><div><h3>Deadlines to watch</h3><p>Overdue and upcoming open tasks</p></div></div>{tasks.filter(task => task.status !== 'Completed' && task.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6).map(task => <div className="analytics-deadline" key={task.id}><span>{task.title}</span><small>{members.find(person => person.id === task.assigneeId)?.name || 'Unassigned'}</small><strong className={task.dueDate < today ? 'overdue' : ''}>{formatDate(task.dueDate)}</strong></div>)}{!tasks.some(task => task.status !== 'Completed' && task.dueDate) && <Empty text="No open tasks have deadlines." />}</section>
      </div>
    </>
  }

  function renderActivity() {
    return <section className="panel activity-panel"><div className="section-heading"><div><h3>Workspace timeline</h3><p>{activity.length} recorded update{activity.length === 1 ? '' : 's'}</p></div></div><ActivityList entries={activity} members={members} emptyText="Workspace activity will appear here as your team makes updates." /></section>
  }

  function renderAssistant() {
    return <section className="panel assistant-page">
      <div className="assistant-intro"><span className="assistant-icon">✦</span><div><h3>Quick task capture</h3><p>Creates real tasks assigned to {selectedMember?.name || profileName}. No generated activity or analytics.</p></div></div>
      <form className="assistant-form" onSubmit={runAssistant}><textarea value={assistantCommand} onChange={event => setAssistantCommand(event.target.value)} rows="3" placeholder="Add a high priority task to review the release tomorrow" aria-label="Task command" /><button className="primary-button">Create task ✦</button></form>
      <p className="helper-text">Supports add/create/remind, priority, and due dates. Separate multiple tasks with semicolons.</p>
      {assistantResult && <p className="inline-notice" role="status">{assistantResult}</p>}
      <div className="assistant-examples"><strong>Example</strong><button className="text-button" onClick={() => setAssistantCommand('Add a high priority task to review the release tomorrow')}>Add a high priority task to review the release tomorrow</button></div>
    </section>
  }

  function renderGithub() {
    return <section className="panel">
      <div className="panel-heading"><h3>GitHub Integration</h3><span>Live public profile data</span></div>
      <form className="add-form" onSubmit={lookupGithub}>
        <input value={githubUsername} onChange={event => setGithubUsername(event.target.value)} placeholder="Enter GitHub username..." aria-label="GitHub username" required />
        <button className="primary-button" type="submit" disabled={githubLoading}>{githubLoading ? 'Loading...' : 'Look Up Profile'}</button>
      </form>
      {githubError && <p className="error-message" role="alert">{githubError}</p>}
      {githubData && <div className="github-result">
        <div className="github-profile">
          <img src={githubData.profile.avatar_url} alt={`${githubData.profile.login} avatar`} />
          <div><strong>{githubData.profile.name || githubData.profile.login}</strong><p className="muted">@{githubData.profile.login}</p></div>
          <a className="text-button" href={githubData.profile.html_url} target="_blank" rel="noreferrer">View on GitHub →</a>
        </div>
        {githubData.profile.bio && <p className="github-bio">{githubData.profile.bio}</p>}
        <div className="github-stats">
          <span><strong>{githubData.profile.public_repos}</strong>Repositories</span>
          <span><strong>{githubData.profile.followers}</strong>Followers</span>
          <span><strong>{githubData.profile.following}</strong>Following</span>
        </div>
        {githubData.repos.length > 0 && <div className="github-repos">{githubData.repos.map(repo => <a href={repo.html_url} target="_blank" rel="noreferrer" key={repo.id}>
          <strong>{repo.name}</strong><small>{repo.description || 'No description'}</small><span>{repo.language || 'No language'} · ★ {repo.stargazers_count}</span>
        </a>)}</div>}
      </div>}
      <p className="muted">Public, read-only GitHub data. No access token is stored in this browser.</p>
    </section>
  }

  function renderSettings() {
    const owner = members.find(member => member.id === ownerId)
    return <div className="settings-stack">
      <section className="panel setting-card"><div><h3>Appearance</h3><p>Choose your workspace color theme.</p></div><button className="secondary-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Switch to {theme === 'dark' ? 'light' : 'dark'} theme</button></section>
      <section className="panel setting-card"><div><h3>Workspace name</h3><p>Stored in this browser and shown to your team.</p></div><input value={workspaceName} maxLength="60" onChange={event => setWorkspaceName(event.target.value)} aria-label="Workspace name" /></section>
      {owner && <section className="panel setting-card"><div><h3>Your profile</h3><p>Update your administrator profile.</p></div><button className="secondary-button" onClick={() => openDialog('member', owner)}>Edit profile</button></section>}
      <section className="panel persistence-note"><span>◉</span><div><strong>Local workspace storage</strong><p>Changes are saved in this browser using local storage. Shared team access, server-side authentication, and cross-device sync need a backend service, which this project does not currently include.</p></div></section>
    </div>
  }

  function renderPage() {
    switch (activePage) {
      case 'Overview': return renderOverview()
      case 'Projects': return renderProjects()
      case 'Tasks': return renderTasks()
      case 'Calendar': return renderCalendar()
      case 'Team': return renderTeam()
      case 'Activity': return renderActivity()
      case 'Analytics': return renderAnalytics()
      case 'Assistant': return renderAssistant()
      case 'GitHub': return renderGithub()
      case 'Settings': return renderSettings()
      default: return renderOverview()
    }
  }

  return <div className={`app ${theme} workspace-app`}>
    <aside className="sidebar workspace-sidebar">
      <button className="logo" type="button" onClick={() => { setActivePage('Overview'); setSelectedMemberId('') }} aria-label="Go to overview"><span className="brand-mark">d</span><span className="brand-name">devflow<span>.</span></span></button>
      <div className="workspace-switch"><span className="workspace-mark">D</span><span><strong>{workspaceName}</strong><small>Workspace</small></span><b>⌄</b></div>
      {navigation.map(group => <div className="nav-group" key={group.heading}><p className="menu-label">{group.heading}</p><nav>      {group.items.map(([name, icon]) => <button key={name} type="button" className={`nav-link ${activePage === name ? 'active' : ''}`} onClick={() => { setActivePage(name); setSelectedMemberId('') }} aria-label={name} aria-current={activePage === name ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">{icon}</span><span>{name}</span>{name === 'Tasks' && pendingTasks > 0 && <small className="nav-count">{pendingTasks}</small>}</button>)}</nav></div>)}
      <div className="sidebar-bottom"><div className="storage-status"><span>●</span><div><strong>Workspace active</strong><small>Saved on this device</small></div></div><button className="sidebar-profile" onClick={() => { setActivePage('Settings'); setSelectedMemberId('') }}><Avatar member={members.find(member => member.id === ownerId)} /><span><strong>{profileName}</strong><small>{profileRole}</small></span><b>···</b></button></div>
    </aside>
    <main className="main workspace-main">
      <header className="topbar workspace-topbar"><div className="breadcrumbs"><span>{workspaceName}</span><b>/</b><strong>{activePage}</strong></div><div className="top-actions"><span className="today-label">◷ <span>{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span></span><button className="assistant-toolbar-button" type="button" onClick={() => { setActivePage('Assistant'); setSelectedMemberId('') }}><span aria-hidden="true">✦</span> AI assistant</button><button className="icon-button notification-button" aria-label={`${overdueTasks.length} overdue tasks`} onClick={sendReminders}>♧{overdueTasks.length > 0 && <i>{overdueTasks.length}</i>}</button><button className="top-profile" onClick={() => { setActivePage('Settings'); setSelectedMemberId('') }}><Avatar member={members.find(member => member.id === ownerId)} /></button></div></header>
      <div className="page-heading"><div><p className="eyebrow">{workspaceName.toUpperCase()}</p><h1>{selectedMember && activePage === 'Team' ? `${selectedMember.name}’s profile` : pageTitles[activePage]?.[0]}</h1><p>{selectedMember && activePage === 'Team' ? 'Workload and member activity at a glance.' : pageTitles[activePage]?.[1]}</p></div>{activePage !== 'Overview' && activePage !== 'Team' && activePage !== 'Settings' && activePage !== 'Assistant' && activePage !== 'GitHub' && <button className="primary-button header-action" onClick={() => activePage === 'Projects' ? openDialog('project') : openDialog('task')}>＋ {activePage === 'Projects' ? 'New project' : 'New task'}</button>}</div>
      {renderPage()}
      <footer className="workspace-footer">DEVFLOW · TEAM WORKSPACE <span>All changes saved locally</span></footer>
    </main>
    {dialog && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null) }}><form className="modal-card" onSubmit={saveDialog}>
      <div className="modal-heading"><div><p className="eyebrow">{dialog.id ? 'UPDATE WORKSPACE' : 'NEW WORKSPACE ITEM'}</p><h2>{dialog.type === 'task' ? dialog.id ? 'Edit task' : 'Create a task' : dialog.type === 'member' ? dialog.id ? 'Edit member' : 'Add a team member' : dialog.id ? 'Edit project' : 'Create a project'}</h2></div><button className="icon-button" type="button" onClick={() => setDialog(null)} aria-label="Close dialog">×</button></div>
      {dialog.type === 'task' ? <>
        <label className="form-field">Task title<input autoFocus required maxLength="120" value={form.title || ''} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="What needs to be done?" /></label>
        <label className="form-field">Description<textarea rows="3" value={form.description || ''} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Add context or details..." /></label>
        <div className="form-two"><label className="form-field">Priority<select value={form.priority || 'Medium'} onChange={event => setForm({ ...form, priority: event.target.value })}>{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></label><label className="form-field">Status<select value={form.status || 'To Do'} onChange={event => setForm({ ...form, status: event.target.value })}>{taskStatuses.map(status => <option key={status}>{status}</option>)}</select></label></div>
        <div className="form-two"><label className="form-field">Assignee<select value={form.assigneeId || ''} onChange={event => setForm({ ...form, assigneeId: event.target.value })}>{members.map(member => <option value={member.id} key={member.id}>{member.name}</option>)}</select></label><label className="form-field">Deadline<input type="date" value={form.dueDate || ''} onChange={event => setForm({ ...form, dueDate: event.target.value })} /></label></div>
        <label className="form-field">Project<select value={form.projectId || ''} onChange={event => setForm({ ...form, projectId: event.target.value })}><option value="">No project</option>{projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select></label>
        {dialog.id && <button className="delete-inline" type="button" onClick={() => { const task = tasks.find(item => item.id === dialog.id); setDialog(null); if (task) removeTask(task) }}>Delete task</button>}
      </> : dialog.type === 'member' ? <>
        <label className="form-field">Full name<input autoFocus required maxLength="80" value={form.name || ''} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <div className="form-two"><label className="form-field">Role{dialog.id === ownerId
          ? <input readOnly value={form.role || profileRole} />
          : <select required value={form.role || 'Member'} onChange={event => setForm({ ...form, role: event.target.value })}>
            {form.role && !memberRoles.includes(form.role) && <option value={form.role}>{form.role} (existing)</option>}
            {memberRoles.map(role => <option key={role}>{role}</option>)}
          </select>}</label><label className="form-field">Profile photo URL<input type="url" value={form.photo || ''} onChange={event => setForm({ ...form, photo: event.target.value })} placeholder="https://..." /></label></div>
        {dialog.id !== ownerId && <p className="role-setup-note">This role is a local team label only; it does not grant or restrict access until Supabase authorization is configured.</p>}
        <label className="form-field">Details<textarea rows="3" maxLength="240" value={form.details || ''} onChange={event => setForm({ ...form, details: event.target.value })} placeholder="Team role, focus area, or other details" /></label>
      </> : <>
        <label className="form-field">Project name<input autoFocus required maxLength="100" value={form.name || ''} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <label className="form-field">Description<textarea rows="3" value={form.description || ''} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="What is this project about?" /></label>
        <label className="form-field">Deadline<input type="date" value={form.dueDate || ''} onChange={event => setForm({ ...form, dueDate: event.target.value })} /></label>
        <fieldset className="member-picker"><legend>Project members</legend>{members.map(member => <label key={member.id}><input type="checkbox" checked={(form.memberIds || []).includes(member.id)} onChange={event => setForm({ ...form, memberIds: event.target.checked ? [...(form.memberIds || []), member.id] : (form.memberIds || []).filter(id => id !== member.id) })} /><Avatar member={member} /><span>{member.name}</span></label>)}</fieldset>
        {dialog.id && <button className="delete-inline" type="button" onClick={() => { const project = projects.find(item => item.id === dialog.id); setDialog(null); if (project) removeProject(project) }}>Delete project</button>}
      </>}
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" type="submit">{dialog.id ? 'Save changes' : `Create ${dialog.type}`}</button></div>
    </form></div>}
  </div>
}

function Metric({ icon, label, value, note, alert }) {
  return <article className={`metric-card panel ${alert ? 'metric-alert' : ''}`}><div className="metric-label"><span className="metric-icon">{icon || '◉'}</span><span>{label}</span><span className="metric-menu" aria-hidden="true">···</span></div><strong className="metric-value">{value}</strong><small>{note}</small></article>
}

function Avatar({ member, size = '' }) {
  return member?.photo
    ? <img className={`avatar ${size}`} src={member.photo} alt="" />
    : <span className={`avatar ${size}`}>{initials(member?.name)}</span>
}

function Empty({ text }) {
  return <div className="empty-state"><span>◌</span><p>{text}</p></div>
}

function ActivityList({ entries, members, emptyText = 'No recent updates to show.' }) {
  if (!entries.length) return <Empty text={emptyText} />
  return <div className="activity-list">{entries.map((entry, index) => {
    const member = members.find(person => person.id === entry.memberId)
    return <div className="activity-entry" key={entry.id || `${entry.text}-${index}`}><span className="activity-rail"><i /></span><Avatar member={member || { name: entry.actor || 'Team' }} /><div className="activity-copy"><p><strong>{entry.actor || member?.name || 'Team member'}</strong> {entry.text}</p><small>{entry.createdAt ? new Date(entry.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Earlier activity'}</small></div></div>
  })}</div>
}

function App() {
  if (supabaseConfigState === 'configured') return <SecureOrganizationApp />
  if (supabaseConfigState === 'incomplete') {
    return <main className="supabase-setup-error">
      <h1>Supabase configuration is incomplete</h1>
      <p>Set both <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> before starting DevFlow. Do not put a service-role key in the browser.</p>
    </main>
  }
  return <LocalWorkspace />
}

export default App
