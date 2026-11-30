import test from 'node:test'
import assert from 'node:assert/strict'
import { SHELF_SLOT_COUNT, describeSlot, firstFreeSlot, getSlotGrid, getTakenSlots, normalizeSlot } from '../src/features/scheduling/shelfSlots.js'
import { emptyProfile, learnFromSchedule, learnFromWallpaper, nextDateForWeekday, recommend } from '../src/services/preferencesStore.js'

test('shelf panels clamp to the nine slots and map to a three by three grid', () => {
  assert.equal(SHELF_SLOT_COUNT, 9)
  assert.equal(normalizeSlot(-2), 0)
  assert.equal(normalizeSlot(99), 8)
  assert.equal(normalizeSlot('4'), 4)
  assert.deepEqual(getSlotGrid(0), { row: 0, column: 0 })
  assert.deepEqual(getSlotGrid(8), { row: 2, column: 2 })
  assert.equal(describeSlot(3), 'row 2, panel 1')
})

test('several panels can be used on one shelf and the first free panel is chosen', () => {
  const schedules = [
    { id: 'a', shelfId: 'shelf-1', slot: 0, startDate: '2026-05-01' },
    { id: 'b', shelfId: 'shelf-1', slot: 1, startDate: '2026-05-01' },
    { id: 'c', shelfId: 'shelf-2', slot: 2, startDate: '2026-05-01' },
    { id: 'expired', shelfId: 'shelf-1', slot: 3, startDate: '2026-01-01', endDate: '2026-01-05' },
  ]

  const taken = getTakenSlots(schedules, 'shelf-1', '2026-05-10')
  assert.deepEqual([...taken].sort(), [0, 1])
  assert.equal(firstFreeSlot(schedules, 'shelf-1', '2026-05-10'), 2)
  assert.equal(firstFreeSlot(schedules, 'shelf-1', '2026-05-10', 'a'), 0)
  assert.equal(firstFreeSlot(schedules, 'shelf-1', '2026-01-03'), 0)
})

test('a profile learns the shop, aisle, panel and weekday of every add', () => {
  let profile = emptyProfile()
  assert.equal(profile.adds, 0)
  profile = learnFromSchedule(profile, { shopId: 'shop-1', aisleNumber: 2, slot: 4, startDate: '2026-06-02' })
  profile = learnFromSchedule(profile, { shopId: 'shop-1', aisleNumber: 2, slot: 4, startDate: '2026-06-09' })
  profile = learnFromSchedule(profile, { shopId: 'shop-2', aisleNumber: 1, slot: 0, startDate: '2026-06-10' })
  profile = learnFromWallpaper(profile, 'galaxy')

  assert.equal(profile.adds, 3)
  assert.equal(profile.shops['shop-1'], 2)
  assert.equal(profile.slots['4'], 2)
  assert.equal(profile.weekdays['2'], 2)
  assert.equal(profile.wallpapers.galaxy, 1)

  const project = {
    shops: [
      { id: 'shop-2', name: 'Bloom', aisles: [{ number: 1, shelves: [{ id: 's-21' }] }] },
      { id: 'shop-1', name: 'Common Ground', aisles: [{ number: 1, shelves: [{ id: 's-11' }] }, { number: 2, shelves: [{ id: 's-12' }] }] },
    ],
  }
  const suggestion = recommend(profile, { project, today: '2026-06-11' })

  assert.equal(suggestion.shopId, 'shop-1')
  assert.equal(suggestion.aisleNumber, 2)
  assert.equal(suggestion.shelfId, 's-12')
  assert.equal(suggestion.slot, 4)
  assert.equal(suggestion.confident, true)
  assert.equal(suggestion.startDate, '2026-06-16')
  assert.match(suggestion.reason, /3 images/)
})

test('recommendations fall back to the mall layout and stay on or after today', () => {
  const project = { shops: [{ id: 'shop-1', name: 'Atelier', aisles: [{ number: 3, shelves: [{ id: 's-1' }] }] }] }
  const suggestion = recommend(emptyProfile(), { project, today: '2026-06-11' })
  assert.equal(suggestion.shopId, 'shop-1')
  assert.equal(suggestion.slot, null)
  assert.equal(suggestion.startDate, '2026-06-11')
  assert.equal(suggestion.confident, false)
  assert.equal(nextDateForWeekday(1, '2026-06-11'), '2026-06-15')
})
