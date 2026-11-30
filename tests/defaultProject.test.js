import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultProject } from '../src/data/defaults.js'

test('new projects create a larger two-floor mall', () => {
  const project = createDefaultProject('Test mall')
  const shelfCount = project.shops.reduce((total, shop) => total + shop.aisles.reduce((aisleTotal, aisle) => aisleTotal + aisle.shelves.length, 0), 0)

  assert.equal(project.floors.length, 2)
  assert.equal(project.shops.length, 8)
  assert.equal(project.shops.filter((shop) => shop.floorId === 'floor-1').length, 4)
  assert.equal(project.shops.filter((shop) => shop.floorId === 'floor-2').length, 4)
  assert.equal(shelfCount, 96)
})
