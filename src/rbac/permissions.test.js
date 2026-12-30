import assert from 'node:assert/strict'
import test from 'node:test'
import { canAccessPage, hasAnyPermission, isOrganizationAdministrator, visiblePages } from './permissions.js'

test('page access is granted only for an explicitly allowed permission', () => {
  assert.equal(canAccessPage('tasks', new Set(['tasks.view_assigned'])), true)
  assert.equal(canAccessPage('tasks', new Set(['tasks.update'])), false)
  assert.equal(canAccessPage('unknown', new Set(['tasks.view'])), false)
})

test('visible pages include every page permitted by the effective permission set', () => {
  const pages = visiblePages(new Set(['tasks.view_assigned', 'analytics.personal', 'profile.edit']))
  assert.deepEqual(pages.map(page => page.id), ['overview', 'tasks', 'calendar', 'analytics', 'settings'])
})

test('permission helpers handle empty and administrator permission sets', () => {
  assert.equal(hasAnyPermission(new Set(), ['members.view']), false)
  assert.equal(isOrganizationAdministrator(new Set(['organization.settings', 'members.invite', 'analytics.organization'])), true)
  assert.equal(isOrganizationAdministrator(new Set(['organization.settings', 'members.invite'])), false)
})

test('role permission configuration requires the owner-only control permission', () => {
  assert.equal(canAccessPage('roles', new Set(['roles.manage'])), false)
  assert.equal(canAccessPage('roles', new Set(['security.owner_controls'])), true)
})
