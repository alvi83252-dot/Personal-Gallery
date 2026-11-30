import test from 'node:test'
import assert from 'node:assert/strict'
import { countActiveDisplays, getActiveDisplaySlots, getActiveDisplays, getScheduleLocation, isValidScheduleRange, removeDisplaySchedule } from '../src/features/scheduling/scheduleUtils.js'

test('active schedules include both boundary dates and exclude inactive dates', () => {
  const schedules = [
    { id: 'before', shelfId: 'shelf-1', startDate: '2026-01-01', endDate: '2026-01-09' },
    { id: 'active', shelfId: 'shelf-1', startDate: '2026-01-10', endDate: '2026-01-12' },
    { id: 'future', shelfId: 'shelf-2', startDate: '2026-01-11' },
  ]

  assert.equal(getActiveDisplays(schedules, '2026-01-10').get('shelf-1').id, 'active')
  assert.equal(getActiveDisplays(schedules, '2026-01-12').get('shelf-1').id, 'active')
  assert.equal(getActiveDisplays(schedules, '2026-01-13').has('shelf-1'), false)
  assert.equal(getActiveDisplays(schedules, '2026-01-13').has('shelf-2'), true)
})

test('the most recently started overlapping display wins per shelf', () => {
  const schedules = [
    { id: 'earlier', shelfId: 'shelf-1', startDate: '2026-04-01', endDate: '2026-04-30' },
    { id: 'later', shelfId: 'shelf-1', startDate: '2026-04-15', endDate: '2026-04-20' },
    { id: 'other-shelf', shelfId: 'shelf-2', startDate: '2026-04-01' },
  ]
  const active = getActiveDisplays(schedules, '2026-04-16')

  assert.equal(active.get('shelf-1').id, 'later')
  assert.equal(active.get('shelf-2').id, 'other-shelf')
})

test('one shelf can show several panels and the newest image wins per panel', () => {
  const schedules = [
    { id: 'panel-1', shelfId: 'shelf-1', slot: 0, startDate: '2026-05-01' },
    { id: 'panel-2', shelfId: 'shelf-1', slot: 1, startDate: '2026-05-01' },
    { id: 'panel-2-newer', shelfId: 'shelf-1', slot: 1, startDate: '2026-05-03' },
    { id: 'expired', shelfId: 'shelf-1', slot: 2, startDate: '2026-04-01', endDate: '2026-04-20' },
    { id: 'other-shelf', shelfId: 'shelf-2', slot: 0, startDate: '2026-05-01' },
  ]

  const active = getActiveDisplaySlots(schedules, '2026-05-10')
  assert.deepEqual(active.get('shelf-1').map((schedule) => schedule.id), ['panel-1', 'panel-2-newer'])
  assert.deepEqual(active.get('shelf-2').map((schedule) => schedule.id), ['other-shelf'])
  assert.equal(countActiveDisplays(schedules, '2026-05-10'), 3)
  assert.equal(getActiveDisplays(schedules, '2026-05-10').get('shelf-1').id, 'panel-2-newer')
})

test('schedule ranges require a start date and a non-earlier end date', () => {
  assert.equal(isValidScheduleRange('', ''), false)
  assert.equal(isValidScheduleRange('2026-06-05', ''), true)
  assert.equal(isValidScheduleRange('2026-06-05', '2026-06-05'), true)
  assert.equal(isValidScheduleRange('2026-06-05', '2026-06-04'), false)
})

test('schedule locations resolve through the existing mall hierarchy', () => {
  const project = { shops: [{ id: 'shop-1', aisles: [{ number: 2, shelves: [{ id: 'shelf-1' }] }] }] }
  assert.equal(getScheduleLocation(project, 'shelf-1').aisle.number, 2)
  assert.equal(getScheduleLocation(project, 'missing'), null)
})

test('deleting a scheduled display keeps a shared image unless all its uses are removed', () => {
  const schedules = [
    { id: 'spring', imageId: 'image-a' },
    { id: 'summer', imageId: 'image-a' },
    { id: 'other', imageId: 'image-b' },
  ]

  assert.deepEqual(removeDisplaySchedule(schedules, 'spring'), [schedules[1], schedules[2]])
  assert.deepEqual(removeDisplaySchedule(schedules, 'spring', true), [schedules[2]])
  assert.equal(removeDisplaySchedule(schedules, 'missing'), schedules)
})
