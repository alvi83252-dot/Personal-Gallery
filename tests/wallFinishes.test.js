import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FLOOR_FINISHES,
  WALLPAPERS,
  WALL_SURFACES,
  applyWallFinish,
  countWallOverrides,
  getFloorFinish,
  getWallFinishId,
} from '../src/data/wallpapers.js'

test('every wall keeps its own finish and falls back to the global one', () => {
  const [first, second] = WALLPAPERS
  const design = applyWallFinish({ wallpaperId: first.id }, 'shopBack', second.id)

  assert.equal(getWallFinishId(design, 'shopBack'), second.id)
  assert.equal(getWallFinishId(design, 'shopEnds'), first.id)
  assert.equal(getWallFinishId(design, 'all'), first.id)
  assert.equal(countWallOverrides(design), 1)
})

test('finishing every wall clears the individually picked surfaces', () => {
  const [first, second, third] = WALLPAPERS
  const withOverride = applyWallFinish(applyWallFinish({ wallpaperId: first.id }, 'atrium', second.id), 'corridor', third.id)
  assert.equal(countWallOverrides(withOverride), 2)

  const wholeMall = applyWallFinish(withOverride, 'all', third.id)
  assert.equal(wholeMall.wallFinishes, undefined)
  assert.equal(getWallFinishId(wholeMall, 'atrium'), third.id)
  assert.equal(countWallOverrides(wholeMall), 0)
})

test('every named wall surface resolves to a finish', () => {
  const ids = WALL_SURFACES.map((surface) => surface.id)
  assert.deepEqual(ids, ['all', 'shopBack', 'shopEnds', 'corridor', 'atrium'])
  for (const id of ids) assert.equal(typeof getWallFinishId(undefined, id), 'string')
})

test('floor finishes are unique and include the photographed marble', () => {
  const ids = FLOOR_FINISHES.map((finish) => finish.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.includes('marble'))
  assert.equal(getFloorFinish('terrazzo').name, 'Terrazzo')
  assert.equal(getFloorFinish('missing').id, 'marble')
})
