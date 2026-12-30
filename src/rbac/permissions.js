export const protectedPages = [
  { id: 'overview', label: 'Overview', anyOf: ['analytics.organization', 'analytics.department', 'analytics.team', 'analytics.personal'] },
  { id: 'members', label: 'Members', anyOf: ['members.view'] },
  { id: 'departments', label: 'Departments', anyOf: ['departments.view', 'departments.manage'] },
  { id: 'teams', label: 'Teams', anyOf: ['teams.view', 'teams.manage'] },
  { id: 'projects', label: 'Projects', anyOf: ['projects.view', 'projects.create', 'projects.manage'] },
  { id: 'tasks', label: 'Tasks', anyOf: ['tasks.view', 'tasks.view_assigned'] },
  { id: 'calendar', label: 'Calendar', anyOf: ['deadlines.view', 'tasks.view_assigned'] },
  { id: 'analytics', label: 'Analytics', anyOf: ['analytics.organization', 'analytics.department', 'analytics.team', 'analytics.personal'] },
  { id: 'activity', label: 'Activity', anyOf: ['activity.organization', 'activity.department', 'activity.team', 'activity.personal'] },
  { id: 'roles', label: 'Role permissions', anyOf: ['security.owner_controls'] },
  { id: 'notifications', label: 'Notifications', anyOf: ['notifications.view'] },
  { id: 'settings', label: 'Settings', anyOf: ['organization.settings', 'profile.edit'] },
]

export function hasAnyPermission(permissions, required) {
  return required.some(permission => permissions.has(permission))
}

export function canAccessPage(pageId, permissions) {
  const page = protectedPages.find(item => item.id === pageId)
  return Boolean(page && hasAnyPermission(permissions, page.anyOf))
}

export function visiblePages(permissions) {
  return protectedPages.filter(page => hasAnyPermission(permissions, page.anyOf))
}

export function isOrganizationAdministrator(permissions) {
  return permissions.has('organization.settings')
    && permissions.has('members.invite')
    && permissions.has('analytics.organization')
}
