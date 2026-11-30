import test from 'node:test'
import assert from 'node:assert/strict'
import { loadSession, saveSession } from '../src/services/sessionStore.js'
import { loadProjects, saveProjects } from '../src/services/projectStore.js'

const storageStub = () => {
  const store = new Map()
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  }
}

test('the last screen and project are remembered', () => {
  const storage = storageStub()
  saveSession({ page: 'editor', activeProjectId: 'project-7' }, storage)
  assert.deepEqual(loadSession(storage), { page: 'editor', activeProjectId: 'project-7' })

  saveSession({ page: 'nonsense', activeProjectId: 'x' }, storage)
  assert.deepEqual(loadSession(storage), { page: 'editor', activeProjectId: 'project-7' })
})

test('a corrupt session falls back to a fresh start', () => {
  const storage = storageStub()
  storage.setItem('vms.session.v1', '{bad')
  assert.equal(loadSession(storage), null)
})

test('projects load safely and only valid records survive', () => {
  const storage = storageStub()
  storage.setItem('virtual-mall-studio.projects.v1', JSON.stringify([
    { id: 'p1', name: 'Good mall', shops: [] },
    { id: 'p2', name: 'No shops' },
    null,
    'nope',
  ]))
  const projects = loadProjects(storage)
  assert.equal(projects.length, 1)
  assert.equal(projects[0].id, 'p1')
})

test('unreadable project storage never crashes the app', () => {
  const storage = storageStub()
  storage.setItem('virtual-mall-studio.projects.v1', 'not json')
  assert.deepEqual(loadProjects(storage), [])
  assert.equal(saveProjects([{ id: 'p1', name: 'Mall', shops: [] }], storage), true)
})