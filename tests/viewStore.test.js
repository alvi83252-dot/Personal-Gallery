import test from 'node:test'
import assert from 'node:assert/strict'
import { loadView, normalizeVector3, normalizeView, saveView, VIEW_STORAGE_KEY } from '../src/services/viewStore.js'

const storageStub = () => {
  const store = new Map()
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  }
}

test('a walk view keeps the exact camera spot and look direction', () => {
  const view = normalizeView({
    mode: 'walk',
    floorId: 'floor-2',
    selectedShelfId: 'shop-1-aisle-1-shelf-1',
    walk: { position: [1.5, 5.2, -8.25], yaw: 1.2, pitch: -0.3 },
  })

  assert.deepEqual(view.walk.position, [1.5, 5.2, -8.25])
  assert.equal(view.walk.yaw, 1.2)
  assert.equal(view.walk.pitch, -0.3)
  assert.equal(view.mode, 'walk')
  assert.equal(view.floorId, 'floor-2')
  assert.equal(view.selectedShelfId, 'shop-1-aisle-1-shelf-1')
})

test('an architectural view keeps its camera and orbit target', () => {
  const view = normalizeView({
    mode: 'editor',
    orbit: { position: [0, 12, 44], target: [0, 2, 3] },
  })

  assert.equal(view.mode, 'editor')
  assert.deepEqual(view.orbit, { position: [0, 12, 44], target: [0, 2, 3] })
})

test('invalid camera input is ignored instead of throwing', () => {
  assert.equal(normalizeView(null), null)
  assert.equal(normalizeView({ mode: 'walk' }), null)
  assert.equal(normalizeView({ walk: { position: [0, 'x', 2] } }), null)
  assert.equal(normalizeVector3([1, 2]), null)
  assert.equal(normalizeVector3([1, 2, Number.NaN]), null)
})

test('unknown modes and wild angles are normalised', () => {
  const view = normalizeView({ mode: 'hang-glider', walk: { position: [0, 2, 0], yaw: 400, pitch: -400 } })
  assert.equal(view.mode, 'walk')
  assert.equal(view.walk.yaw, Math.PI * 2)
  assert.equal(view.walk.pitch, -Math.PI * 2)
})

test('views round-trip through storage and survive broken data', () => {
  const storage = storageStub()
  saveView('project-a', { mode: 'walk', floorId: 'floor-1', walk: { position: [3, 1.7, 9], yaw: 0.4, pitch: 0.1 } }, storage)
  saveView('project-b', { mode: 'editor', orbit: { position: [0, 20, 50], target: [0, 2, 0] } }, storage)

  assert.deepEqual(loadView('project-a', storage).walk.position, [3, 1.7, 9])
  assert.deepEqual(loadView('project-b', storage).orbit.target, [0, 2, 0])
  assert.equal(loadView('missing', storage), null)

  storage.setItem(VIEW_STORAGE_KEY, '{not json')
  assert.equal(loadView('project-a', storage), null)
})