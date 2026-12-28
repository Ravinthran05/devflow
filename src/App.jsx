
import { useEffect, useState } from 'react'
import { parseTaskCommand } from './taskCommand.js'
import './App.css'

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

const menuGroups = [
  {
    label: 'WORKSPACE',
    items: [
      { name: 'Overview', icon: '◫' },
      { name: 'My Projects', icon: '▦' },
      { name: 'Tasks', icon: '☑' },
      { name: 'Activity', icon: '◷' },
    ],
  },
  {
    label: 'PERSONAL',
    items: [
      { name: 'GitHub', icon: '⌘' },
      { name: 'Analytics', icon: '▥' },
      { name: 'Settings', icon: '⚙' },
      { name: 'AI Assistant', icon: '✦' },
    ],
  },
]

function loadData(key, fallback) {
  try {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : fallback
  } catch {
    return fallback
  }
}

async function fetchGithubData(username) {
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

  if (!reposResponse.ok) {
    throw new Error('Unable to load this user\'s repositories.')
  }

  return {
    profile: await profileResponse.json(),
    repos: await reposResponse.json(),
  }
}

function App() {
  const [activePage, setActivePage] = useState('Overview')
  const [tasks, setTasks] = useState(() => loadData('devflow-tasks', defaultTasks))
  const [projects, setProjects] = useState(() => loadData('devflow-projects', defaultProjects))
  const [activity, setActivity] = useState(() => loadData('devflow-activity', ['Welcome to DevFlow!']))
  const [theme, setTheme] = useState(() => loadData('devflow-theme', 'dark'))
  const [workspaceName, setWorkspaceName] = useState(() =>
    loadData('devflow-workspace-name', 'DevFlow Workspace')
  )
  const [profileName, setProfileName] = useState(() =>
    loadData('devflow-profile-name', 'Ravi')
  )
  const [profileRole, setProfileRole] = useState(() =>
    loadData('devflow-profile-role', 'Developer')
  )
  const [newTask, setNewTask] = useState('')
  const [newProject, setNewProject] = useState('')
  const [taskPriority, setTaskPriority] = useState('Medium')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [taskQuery, setTaskQuery] = useState('')
  const [taskFilter, setTaskFilter] = useState('all')
  const [assistantCommand, setAssistantCommand] = useState('')
  const [assistantMessages, setAssistantMessages] = useState([
    {
      role: 'assistant',
      text: 'Tell me what you need to do, and I’ll add it to your task list. Try “Add a high priority task to review the release tomorrow.”',
    },
  ])
  const [githubUsername, setGithubUsername] = useState('')
  const [githubData, setGithubData] = useState(null)
  const [githubLoading, setGithubLoading] = useState(false)
  const [githubError, setGithubError] = useState('')

  useEffect(() => {
    localStorage.setItem('devflow-tasks', JSON.stringify(tasks))
  }, [tasks])

  useEffect(() => {
    localStorage.setItem('devflow-projects', JSON.stringify(projects))
  }, [projects])

  useEffect(() => {
    localStorage.setItem('devflow-activity', JSON.stringify(activity))
  }, [activity])

  useEffect(() => {
    localStorage.setItem('devflow-theme', JSON.stringify(theme))
  }, [theme])

  useEffect(() => {
    localStorage.setItem('devflow-workspace-name', JSON.stringify(workspaceName))
  }, [workspaceName])

  useEffect(() => {
    localStorage.setItem('devflow-profile-name', JSON.stringify(profileName))
  }, [profileName])

  useEffect(() => {
    localStorage.setItem('devflow-profile-role', JSON.stringify(profileRole))
  }, [profileRole])

  const completedTasks = tasks.filter(task => task.done).length
  const pendingTasks = tasks.length - completedTasks
  const todayDate = new Date()
  const todayKey = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`
  const overdueTasks = tasks.filter(task => !task.done && task.dueDate && task.dueDate < todayKey)
  const dueTodayTasks = tasks.filter(task => !task.done && task.dueDate === todayKey)
  const highPriorityTasks = tasks.filter(task => !task.done && task.priority === 'High')
  const upcomingTasks = tasks
    .filter(task => !task.done && task.dueDate && task.dueDate >= todayKey)
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
    .slice(0, 5)
  const averageProjectProgress = projects.length
    ? Math.round(projects.reduce((total, project) => total + Number(project.progress || 0), 0) / projects.length)
    : 0
  const priorityBreakdown = ['High', 'Medium', 'Low'].map(priority => ({
    priority,
    count: tasks.filter(task => !task.done && task.priority === priority).length,
  }))
  const visibleTasks = tasks.filter(task => {
    const matchesQuery = task.title.toLowerCase().includes(taskQuery.trim().toLowerCase())
    const matchesFilter = taskFilter === 'all'
      || (taskFilter === 'active' && !task.done)
      || (taskFilter === 'completed' && task.done)
    return matchesQuery && matchesFilter
  })
  const completionRate = tasks.length
    ? Math.round((completedTasks / tasks.length) * 100)
    : 0
  const profileInitial = profileName.trim().charAt(0).toUpperCase() || 'U'

  function recordActivity(message) {
    setActivity(previous => [
      `${new Date().toLocaleString()} — ${message}`,
      ...previous,
    ].slice(0, 30))
  }

  function navigate(page) {
    setActivePage(page)
  }

  function addTask(event) {
    event.preventDefault()

    if (!newTask.trim()) return

    const task = {
      id: Date.now(),
      title: newTask.trim(),
      priority: taskPriority,
      dueDate: taskDueDate,
      done: false,
    }

    setTasks(previous => [...previous, task])
    recordActivity(`Added task: ${task.title}`)
    setNewTask('')
    setTaskPriority('Medium')
    setTaskDueDate('')
  }

  function toggleTask(id) {
    const task = tasks.find(item => item.id === id)
    if (!task) return

    setTasks(previous =>
      previous.map(item =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    )

    recordActivity(`${task.done ? 'Reopened' : 'Completed'} task: ${task.title}`)
  }

  function deleteTask(id) {
    const task = tasks.find(item => item.id === id)
    if (!task) return

    setTasks(previous => previous.filter(item => item.id !== id))
    recordActivity(`Deleted task: ${task.title}`)
  }

  function deleteAllTasks() {
    if (tasks.length === 0) return
    if (!window.confirm(`Delete all ${tasks.length} tasks? This cannot be undone.`)) return

    const deletedCount = tasks.length
    setTasks([])
    recordActivity(`Deleted all ${deletedCount} tasks`)
  }

  function addProject(event) {
    event.preventDefault()

    if (!newProject.trim()) return

    const project = {
      id: Date.now(),
      name: newProject.trim(),
      description: 'New development project',
      progress: 0,
    }

    setProjects(previous => [...previous, project])
    recordActivity(`Created project: ${project.name}`)
    setNewProject('')
  }

  function deleteProject(id) {
    const project = projects.find(item => item.id === id)
    if (!project) return

    setProjects(previous => previous.filter(item => item.id !== id))
    recordActivity(`Deleted project: ${project.name}`)
  }

  function deleteAllProjects() {
    if (projects.length === 0) return
    if (!window.confirm(`Delete all ${projects.length} projects? This cannot be undone.`)) return

    const deletedCount = projects.length
    setProjects([])
    recordActivity(`Deleted all ${deletedCount} projects`)
  }

  function updateProgress(id, value) {
    setProjects(previous =>
      previous.map(project =>
        project.id === id
          ? { ...project, progress: Number(value) }
          : project
      )
    )
  }

  function clearActivity() {
    setActivity([])
  }

  function clearCompletedTasks() {
    const completed = tasks.filter(task => task.done)
    if (completed.length === 0) return

    setTasks(previous => previous.filter(task => !task.done))
    recordActivity(`Cleared ${completed.length} completed task${completed.length === 1 ? '' : 's'}`)
  }

  function resetWorkspace() {
    if (!window.confirm('Reset tasks, projects, activity, and theme to defaults?')) return

    setTasks(defaultTasks)
    setProjects(defaultProjects)
    setActivity(['Welcome to DevFlow!'])
    setTheme('dark')
    setTaskQuery('')
    setTaskFilter('all')
  }

  function runAssistant(event) {
    event.preventDefault()
    const command = assistantCommand.trim()
    if (!command) return

    if (/^(?:help|examples?)$/i.test(command)) {
      setAssistantMessages(previous => [
        ...previous,
        { role: 'user', text: command },
        {
          role: 'assistant',
          text: 'Try “Add a task to review the PR”, “Create a high priority task to fix login by Friday”, or separate multiple tasks with semicolons.',
        },
      ])
      setAssistantCommand('')
      return
    }

    const parsedTasks = parseTaskCommand(command)
    if (parsedTasks.length === 0) {
      setAssistantMessages(previous => [
        ...previous,
        { role: 'user', text: command },
        {
          role: 'assistant',
          text: 'I couldn’t find a task in that command. Try “Add a task to …” or “Remind me to …”.',
        },
      ])
      setAssistantCommand('')
      return
    }

    const createdTasks = parsedTasks.map((task, index) => ({
      ...task,
      id: Date.now() + index,
      done: false,
    }))
    setTasks(previous => [...previous, ...createdTasks])
    recordActivity(`AI assistant added ${createdTasks.length} task${createdTasks.length === 1 ? '' : 's'}`)
    setAssistantMessages(previous => [
      ...previous,
      { role: 'user', text: command },
      {
        role: 'assistant',
        text: `Added ${createdTasks.length} task${createdTasks.length === 1 ? '' : 's'}: ${createdTasks.map(task => `${task.title} (${task.priority}${task.dueDate ? `, due ${task.dueDate}` : ''})`).join('; ')}.`,
      },
    ])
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
      const data = await fetchGithubData(username)
      setGithubData(data)
      recordActivity(`Looked up GitHub profile: ${username}`)
    } catch (error) {
      setGithubError(error instanceof Error ? error.message : 'Unable to load GitHub profile.')
    } finally {
      setGithubLoading(false)
    }
  }

  function renderTaskList() {
    return (
      <>
        <form className="add-form" onSubmit={addTask}>
          <input
            value={newTask}
            onChange={event => setNewTask(event.target.value)}
            placeholder="What needs to be done?"
            aria-label="New task name"
            required
          />

          <select
            value={taskPriority}
            onChange={event => setTaskPriority(event.target.value)}
            aria-label="Task priority"
          >
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>

          <input
            type="date"
            value={taskDueDate}
            onChange={event => setTaskDueDate(event.target.value)}
            aria-label="Task due date"
          />

          <button className="primary-button" type="submit">
            + Add Task
          </button>
        </form>

        <div className="panel">
          <div className="panel-heading">
            <h3>All Tasks</h3>
            <div className="task-heading-actions">
              <span>{completedTasks}/{tasks.length} completed</span>
              {completedTasks > 0 && (
                <button className="text-button" type="button" onClick={clearCompletedTasks}>
                  Clear completed
                </button>
              )}
              {tasks.length > 0 && (
                <button className="danger-button bulk-delete-button" type="button" onClick={deleteAllTasks}>
                  Delete all
                </button>
              )}
            </div>
          </div>

          <div className="task-tools">
            <input
              type="search"
              value={taskQuery}
              onChange={event => setTaskQuery(event.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
            />
            <select
              value={taskFilter}
              onChange={event => setTaskFilter(event.target.value)}
              aria-label="Filter tasks"
            >
              <option value="all">All tasks</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {tasks.length === 0 ? (
            <p className="empty-state">No tasks yet. Add your first task!</p>
          ) : visibleTasks.length === 0 ? (
            <p className="empty-state">No tasks match your search or filter.</p>
          ) : (
            visibleTasks.map(task => (
              <div className="task" key={task.id}>
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={() => toggleTask(task.id)}
                  aria-label={`Complete ${task.title}`}
                />

                <span className={task.done ? 'task-done' : ''}>
                  {task.title}
                </span>

                {task.dueDate && (
                  <small className="task-due">
                    Due {new Date(`${task.dueDate}T00:00:00`).toLocaleDateString()}
                  </small>
                )}

                <small className={`priority ${task.priority.toLowerCase()}`}>
                  {task.priority}
                </small>

                <button
                  className="delete-button"
                  type="button"
                  onClick={() => deleteTask(task.id)}
                  aria-label={`Delete ${task.title}`}
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
      </>
    )
  }

  function renderProjects() {
    return (
      <>
        <form className="add-form" onSubmit={addProject}>
          <input
            value={newProject}
            onChange={event => setNewProject(event.target.value)}
            placeholder="Enter a project name..."
            aria-label="New project name"
            required
          />

          <button className="primary-button" type="submit">
            + New Project
          </button>
        </form>

        <div className="list-toolbar">
          <span>{projects.length} {projects.length === 1 ? 'project' : 'projects'}</span>
          <button
            className="danger-button bulk-delete-button"
            type="button"
            onClick={deleteAllProjects}
            disabled={projects.length === 0}
          >
            Delete all projects
          </button>
        </div>

        <div className="projects-grid">
          {projects.length === 0 ? (
            <div className="panel empty-state">
              No projects yet. Create your first project!
            </div>
          ) : (
            projects.map(project => (
              <div className="panel project-card" key={project.id}>
                <div className="project-card-top">
                  <div className="project-icon">◈</div>
                  <button
                    className="delete-button"
                    onClick={() => deleteProject(project.id)}
                    type="button"
                    aria-label={`Delete ${project.name}`}
                  >
                    ×
                  </button>
                </div>

                <h3>{project.name}</h3>
                <p>{project.description}</p>

                <div className="progress">
                  <div style={{ width: `${project.progress}%` }} />
                </div>

                <div className="progress-control">
                  <label>Progress</label>
                  <strong>{project.progress}%</strong>
                </div>

                <input
                  type="range"
                  min="0"
                  max="100"
                  value={project.progress}
                  onChange={event => updateProgress(project.id, event.target.value)}
                  aria-label={`${project.name} progress`}
                />
              </div>
            ))
          )}
        </div>
      </>
    )
  }

  function renderOverview() {
    return (
      <>
        <section className="stats">
          <div className="stat-card">
            <span>Active Projects</span>
            <h2>{projects.length.toString().padStart(2, '0')}</h2>
            <small>Your development projects</small>
          </div>

          <div className="stat-card">
            <span>Tasks Completed</span>
            <h2>{completedTasks.toString().padStart(2, '0')}</h2>
            <small>Great work!</small>
          </div>

          <div className="stat-card">
            <span>Pending Tasks</span>
            <h2>{pendingTasks.toString().padStart(2, '0')}</h2>
            <small>Ready to tackle</small>
          </div>

          <div className="stat-card">
            <span>Productivity</span>
            <h2>{completionRate}%</h2>
            <small>Task completion rate</small>
          </div>
        </section>

        <section className="content-grid">
          <div className="panel">
            <div className="panel-heading">
              <h3>Recent Projects</h3>
              <button className="text-button" onClick={() => navigate('My Projects')}>
                View all →
              </button>
            </div>

            {projects.slice(0, 4).map(project => (
              <div className="project" key={project.id}>
                <div className="project-icon">◈</div>
                <div className="project-info">
                  <strong>{project.name}</strong>
                  <small>{project.description}</small>
                  <div className="progress">
                    <div style={{ width: `${project.progress}%` }} />
                  </div>
                </div>
                <span>{project.progress}%</span>
              </div>
            ))}

            {projects.length === 0 && <p>No projects yet.</p>}
          </div>

          <div className="panel">
            <div className="panel-heading">
              <h3>Today's Tasks</h3>
              <button className="text-button" onClick={() => navigate('Tasks')}>
                View all →
              </button>
            </div>

            {tasks.slice(0, 5).map(task => (
              <div className="task" key={task.id}>
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={() => toggleTask(task.id)}
                  aria-label={`Complete ${task.title}`}
                />
                <span className={task.done ? 'task-done' : ''}>
                  {task.title}
                </span>
                {task.dueDate && (
                  <small className="task-due">
                    Due {new Date(`${task.dueDate}T00:00:00`).toLocaleDateString()}
                  </small>
                )}
                <small className={`priority ${task.priority.toLowerCase()}`}>
                  {task.priority}
                </small>
              </div>
            ))}

            {tasks.length === 0 && <p>No tasks yet.</p>}
          </div>
        </section>
      </>
    )
  }

  function renderPage() {
    switch (activePage) {
      case 'Overview':
        return renderOverview()

      case 'My Projects':
        return renderProjects()

      case 'Tasks':
        return renderTaskList()

      case 'Activity':
        return (
          <div className="panel">
            <div className="panel-heading">
              <h3>Activity History</h3>
              {activity.length > 0 && (
                <button className="text-button" type="button" onClick={clearActivity}>
                  Clear history
                </button>
              )}
            </div>

            {activity.length === 0 ? (
              <p>No activity yet.</p>
            ) : (
              activity.map((item, index) => (
                <div className="activity-item" key={`${item}-${index}`}>
                  <span className="activity-dot">●</span>
                  <p>{item}</p>
                </div>
              ))
            )}
          </div>
        )

      case 'GitHub':
        return (
          <div className="panel">
            <div className="panel-heading">
              <h3>GitHub Integration</h3>
              <span>Live public profile data</span>
            </div>

            <form
              className="add-form"
              onSubmit={lookupGithub}
            >
              <input
                value={githubUsername}
                onChange={event => setGithubUsername(event.target.value)}
                placeholder="Enter GitHub username..."
                aria-label="GitHub username"
                required
              />
              <button className="primary-button" type="submit" disabled={githubLoading}>
                {githubLoading ? 'Loading...' : 'Look Up Profile'}
              </button>
            </form>

            {githubError && <p className="error-message" role="alert">{githubError}</p>}

            {githubData && (
              <div className="github-result">
                <div className="github-profile">
                  <img
                    src={githubData.profile.avatar_url}
                    alt={`${githubData.profile.login} avatar`}
                  />
                  <div>
                    <strong>{githubData.profile.name || githubData.profile.login}</strong>
                    <p className="muted">@{githubData.profile.login}</p>
                  </div>
                  <a
                    className="text-button"
                    href={githubData.profile.html_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on GitHub →
                  </a>
                </div>

                {githubData.profile.bio && (
                  <p className="github-bio">{githubData.profile.bio}</p>
                )}

                <div className="github-stats">
                  <span><strong>{githubData.profile.public_repos}</strong> Repositories</span>
                  <span><strong>{githubData.profile.followers}</strong> Followers</span>
                  <span><strong>{githubData.profile.following}</strong> Following</span>
                </div>

                {githubData.repos.length > 0 && (
                  <div className="github-repos">
                    {githubData.repos.map(repo => (
                      <a
                        href={repo.html_url}
                        target="_blank"
                        rel="noreferrer"
                        key={repo.id}
                      >
                        <strong>{repo.name}</strong>
                        {repo.description && <small>{repo.description}</small>}
                        <span>{repo.language || 'Repository'}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )

      case 'AI Assistant':
        return (
          <section className="assistant-panel panel">
            <header className="assistant-heading">
              <div className="assistant-mark" aria-hidden="true">✦</div>
              <div>
                <h2>DevFlow AI</h2>
                <p>Task command assistant · runs locally in your browser</p>
              </div>
            </header>

            <div className="assistant-messages" role="log" aria-live="polite">
              {assistantMessages.map((message, index) => (
                <p
                  className={`assistant-message ${message.role}`}
                  key={`${message.role}-${index}`}
                >
                  {message.text}
                </p>
              ))}
            </div>

            <p className="assistant-examples-label">Try a command</p>
            <div className="assistant-examples">
              {[
                'Add a high priority task to review the pull request tomorrow',
                'Remind me to update the docs by Friday',
              ].map(example => (
                <button
                  className="assistant-example"
                  type="button"
                  key={example}
                  onClick={() => setAssistantCommand(example)}
                >
                  {example}
                </button>
              ))}
            </div>

            <form className="assistant-form" onSubmit={runAssistant}>
              <textarea
                value={assistantCommand}
                onChange={event => setAssistantCommand(event.target.value)}
                placeholder="Tell me what you need to do..."
                aria-label="Task command for DevFlow AI"
                rows="2"
                required
              />
              <button className="primary-button" type="submit">
                Add task ✦
              </button>
            </form>
            <p className="assistant-privacy">
              Supports add/create/remind commands, priority, and due dates.
              Separate multiple commands with semicolons. Your tasks remain in this browser.
            </p>
          </section>
        )

      case 'Analytics':
        return (
          <>
            <section className="stats">
              <div className="stat-card">
                <span>Total Projects</span>
                <h2>{projects.length}</h2>
                <small>Active in this workspace</small>
              </div>
              <div className="stat-card">
                <span>Average Progress</span>
                <h2>{averageProjectProgress}%</h2>
                <small>Across all projects</small>
              </div>
              <div className="stat-card">
                <span>Total Tasks</span>
                <h2>{tasks.length}</h2>
                <small>{pendingTasks} still open</small>
              </div>
              <div className="stat-card">
                <span>Completed</span>
                <h2>{completedTasks}</h2>
                <small>{completionRate}% completion rate</small>
              </div>
              <div className="stat-card">
                <span>Overdue</span>
                <h2>{overdueTasks.length}</h2>
                <small>Open tasks past due</small>
              </div>
              <div className="stat-card">
                <span>Due Today</span>
                <h2>{dueTodayTasks.length}</h2>
                <small>Tasks to focus on</small>
              </div>
              <div className="stat-card">
                <span>High Priority</span>
                <h2>{highPriorityTasks.length}</h2>
                <small>Open tasks needing focus</small>
              </div>
            </section>

            <section className="analytics-grid">
              <div className="panel analytics-panel">
                <h3>Task Completion</h3>
                <div
                  className="large-progress"
                  role="progressbar"
                  aria-label="Task completion"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={completionRate}
                >
                  <div style={{ width: `${completionRate}%` }} />
                </div>
                <p>{completedTasks} of {tasks.length} tasks completed.</p>
                <p>{pendingTasks} tasks remaining.</p>
              </div>

              <div className="panel analytics-panel">
                <h3>Open tasks by priority</h3>
                <div className="priority-chart">
                  {priorityBreakdown.map(({ priority, count }) => (
                    <div className="priority-chart-row" key={priority}>
                      <span>{priority}</span>
                      <div
                        className="priority-track"
                        role="progressbar"
                        aria-label={`${priority} priority open tasks`}
                        aria-valuemin="0"
                        aria-valuemax={pendingTasks || 1}
                        aria-valuenow={count}
                      >
                        <div
                          className={`priority-fill ${priority.toLowerCase()}`}
                          style={{ width: `${pendingTasks ? (count / pendingTasks) * 100 : 0}%` }}
                        />
                      </div>
                      <strong>{count}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel analytics-panel">
                <h3>Upcoming due dates</h3>
                {upcomingTasks.length === 0 ? (
                  <p>No upcoming tasks with due dates.</p>
                ) : (
                  upcomingTasks.map(task => (
                    <div className="analytics-task" key={task.id}>
                      <span className="analytics-task-title">{task.title}</span>
                      <span>{new Date(`${task.dueDate}T00:00:00`).toLocaleDateString()}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="panel analytics-panel">
                <h3>Project progress</h3>
                {projects.length === 0 ? (
                  <p>Create a project to see its progress here.</p>
                ) : (
                  projects.map(project => (
                    <div className="analytics-project" key={project.id}>
                      <div className="analytics-project-heading">
                        <span>{project.name}</span>
                        <strong>{project.progress}%</strong>
                      </div>
                      <div
                        className="progress"
                        role="progressbar"
                        aria-label={`${project.name} progress`}
                        aria-valuemin="0"
                        aria-valuemax="100"
                        aria-valuenow={project.progress}
                      >
                        <div style={{ width: `${project.progress}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )

      case 'Settings':
        return (
          <div className="panel settings-panel">
            <h3>Workspace Settings</h3>

            <div className="setting-row">
              <div>
                <strong>Appearance</strong>
                <p>Choose your workspace theme.</p>
              </div>

              <button
                className="primary-button"
                onClick={() => setTheme(previous => previous === 'dark' ? 'light' : 'dark')}
              >
                Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
              </button>
            </div>

            <div className="setting-row">
              <div>
                <strong>Workspace</strong>
                <p>Update the workspace label. Changes save automatically on this device.</p>
              </div>
              <label className="setting-field">
                Workspace name
                <input
                  type="text"
                  value={workspaceName}
                  onChange={event => setWorkspaceName(event.target.value)}
                  onBlur={() => setWorkspaceName(previous => previous.trim() || 'DevFlow Workspace')}
                  maxLength="60"
                  required
                />
              </label>
            </div>

            <div className="setting-row">
              <div>
                <strong>Profile</strong>
                <p>Personalize your name and role. Changes save automatically on this device.</p>
              </div>
              <div className="profile-fields">
                <label className="setting-field">
                  Display name
                  <input
                    type="text"
                    value={profileName}
                    onChange={event => setProfileName(event.target.value)}
                    onBlur={() => setProfileName(previous => previous.trim() || 'Ravi')}
                    maxLength="60"
                    required
                  />
                </label>
                <label className="setting-field">
                  Role
                  <input
                    type="text"
                    value={profileRole}
                    onChange={event => setProfileRole(event.target.value)}
                    onBlur={() => setProfileRole(previous => previous.trim() || 'Developer')}
                    maxLength="60"
                    required
                  />
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <strong>Reset workspace</strong>
                <p>Restore the default tasks and projects.</p>
              </div>
              <button
                className="danger-button"
                type="button"
                onClick={resetWorkspace}
              >
                Reset Data
              </button>
            </div>
          </div>
        )

      default:
        return <div className="panel">Page not found.</div>
    }
  }

  return (
    <div className={`app ${theme}`}>
      <aside className="sidebar">
        <button className="logo" type="button" onClick={() => navigate('Overview')} aria-label="Go to overview">
          dev<span>flow.</span>
        </button>

        {menuGroups.map(group => (
          <div key={group.label}>
            <p className="menu-label">{group.label}</p>

            <nav>
              {group.items.map(item => (
                <button
                  key={item.name}
                  type="button"
                  className={`nav-link ${activePage === item.name ? 'active' : ''}`}
                  onClick={() => navigate(item.name)}
                  aria-label={item.name}
                  aria-current={activePage === item.name ? 'page' : undefined}
                  title={item.name}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span>{item.name}</span>
                </button>
              ))}
            </nav>
          </div>
        ))}

        <div className="profile">
          <button
            className="avatar profile-button"
            type="button"
            onClick={() => navigate('Settings')}
            aria-label="Open workspace settings"
            title="Workspace settings"
          >
            {profileInitial}
          </button>
          <div>
            <strong>{profileName}</strong>
            <small>{profileRole}</small>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span>Workspace / {activePage}</span>
          <div className="top-actions">
            <span className="workspace-label">{workspaceName}</span>
            <button
              className="avatar profile-button"
              type="button"
              onClick={() => navigate('Settings')}
              aria-label="Open profile and workspace settings"
              title="Profile and workspace settings"
            >
              {profileInitial}
            </button>
          </div>
        </header>

        <section className="welcome">
          <div>
            <p className="eyebrow">YOUR DEVELOPER WORKSPACE</p>
            <h1>{activePage === 'Overview' ? `Welcome back, ${profileName} ✦` : activePage}</h1>
            <p>
              {activePage === 'Overview'
                ? 'Build something amazing today.'
                : activePage === 'My Projects'
                  ? 'Manage your projects in DevFlow.'
                  : activePage === 'AI Assistant'
                    ? 'Tell DevFlow what you need to do, and it will add your tasks.'
                  : `Manage your ${activePage.toLowerCase()} in DevFlow.`}
            </p>
          </div>

          {activePage === 'Overview' && (
            <button className="primary-button" onClick={() => navigate('My Projects')}>
              + New Project
            </button>
          )}
        </section>

        {renderPage()}

        <footer>DEVFLOW © 2026 — PLAN. BUILD. TRACK. GROW.</footer>
      </main>
      <button
        className="ai-fab"
        type="button"
        onClick={() => navigate('AI Assistant')}
        aria-label="Open AI assistant"
        title="Open AI assistant"
      >
        <span aria-hidden="true">✦</span>
        <span>Ask AI</span>
      </button>
    </div>
  )
}

export default App
