import assert from 'node:assert/strict'
import test from 'node:test'
import { parseTaskCommand } from './taskCommand.js'

const referenceDate = new Date(2026, 0, 15, 12)

test('parses a task with priority and a relative due date', () => {
  assert.deepEqual(
    parseTaskCommand('Add a high priority task to review the release tomorrow', referenceDate),
    [{ title: 'review the release', priority: 'High', dueDate: '2026-01-16' }]
  )
})

test('parses reminders and weekday dates', () => {
  assert.deepEqual(
    parseTaskCommand('Remind me to update the docs by Monday', referenceDate),
    [{ title: 'update the docs', priority: 'Medium', dueDate: '2026-01-19' }]
  )
})

test('parses several explicit task commands from one message', () => {
  assert.deepEqual(
    parseTaskCommand('Add task to fix login; create low priority todo to write tests in 2 days', referenceDate),
    [
      { title: 'fix login', priority: 'Medium', dueDate: '' },
      { title: 'write tests', priority: 'Low', dueDate: '2026-01-17' },
    ]
  )
})

test('does not turn unrelated text or empty task commands into tasks', () => {
  assert.deepEqual(parseTaskCommand('Hello there', referenceDate), [])
  assert.deepEqual(parseTaskCommand('Add a task', referenceDate), [])
})
