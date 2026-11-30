import test from 'node:test'
import assert from 'node:assert/strict'
import { getAisleLocalZ, getShelfWorldPosition, getShopWorldPosition, FLOOR_HEIGHT, MALL_ROW_DEPTH } from '../src/three/mallLayout.js'

test('procedural mall coordinates keep shop shelves on their assigned floors', () => {
  const project = {
    floors: [{ id: 'floor-1' }, { id: 'floor-2' }],
    shops: [
      { id: 'shop-1', floorId: 'floor-1', aisles: [{ id: 'aisle-1', shelves: [{ id: 'shelf-1' }] }] },
      { id: 'shop-2', floorId: 'floor-2', aisles: [{ id: 'aisle-2', shelves: [{ id: 'shelf-2' }] }] },
    ],
  }

  assert.deepEqual(getShopWorldPosition(project, project.shops[0]), [-10.5, 0, 0])
  assert.deepEqual(getShopWorldPosition(project, project.shops[1]), [-10.5, FLOOR_HEIGHT, 0])
  assert.deepEqual(getShelfWorldPosition(project, project.shops[1], project.shops[1].aisles[0], project.shops[1].aisles[0].shelves[0]), [-10.5, FLOOR_HEIGHT, 0])
})

test('aisle sections are laid out in order instead of overlapping', () => {
  assert.deepEqual([0, 1, 2, 3].map((index) => getAisleLocalZ(index, 4)), [-4.5, -1.5, 1.5, 4.5])
})

test('shops on each floor expand into separated rows', () => {
  const project = {
    floors: [{ id: 'floor-1' }],
    shops: [
      { id: 'shop-1', floorId: 'floor-1', aisles: [] },
      { id: 'shop-2', floorId: 'floor-1', aisles: [] },
      { id: 'shop-3', floorId: 'floor-1', aisles: [] },
    ],
  }

  assert.deepEqual(project.shops.map((shop) => getShopWorldPosition(project, shop)), [
    [-10.5, 0, 0],
    [10.5, 0, 0],
    [-10.5, 0, MALL_ROW_DEPTH],
  ])
})
