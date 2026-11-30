import test from 'node:test'
import assert from 'node:assert/strict'
import { findShop, findWallpaper, parseDate, resolveLocation, runMallAssistant } from '../src/agents/mallAgents.js'

const project = {
  shops: [
    {
      id: 'shop-1',
      name: 'Atelier Market',
      aisles: [{ number: 1, shelves: [{ id: 'a1s1', number: 1 }, { id: 'a1s2', number: 2 }] }],
    },
    {
      id: 'shop-2',
      name: 'Common Ground',
      aisles: [
        { number: 1, shelves: [{ id: 'c1s1', number: 1 }] },
        { number: 2, shelves: [{ id: 'c2s1', number: 1 }, { id: 'c2s2', number: 2 }] },
      ],
    },
  ],
}
const wallpapers = [
  { id: 'plaster', name: 'Warm plaster' },
  { id: 'galaxy', name: 'Galaxy sunset' },
]
const context = { project, today: '2026-06-11', wallpapers }

test('dates are understood as words, ISO strings, month names and weekdays', () => {
  assert.equal(parseDate('today', '2026-06-11'), '2026-06-11')
  assert.equal(parseDate('tomorrow', '2026-06-11'), '2026-06-12')
  assert.equal(parseDate('next week', '2026-06-11'), '2026-06-18')
  assert.equal(parseDate('2026-07-04', '2026-06-11'), '2026-07-04')
  assert.equal(parseDate('5 july', '2026-06-11'), '2026-07-05')
  assert.equal(parseDate('july 5', '2026-06-11'), '2026-07-05')
  assert.equal(parseDate('december 1', '2026-06-11'), '2026-12-01')
  assert.equal(parseDate('next monday', '2026-06-11'), '2026-06-15')
  assert.equal(parseDate('no date here', '2026-06-11'), null)
})

test('shops, shelves and wallpapers resolve against the real project', () => {
  assert.equal(findShop(project, 'common ground').id, 'shop-2')
  assert.equal(findShop(project, 'shop 1').id, 'shop-1')
  assert.equal(findShop(project, 'somewhere else'), null)

  const location = resolveLocation(project, 'aisle 2 shelf 2 panel 5')
  assert.equal(location.shop.id, 'shop-2')
  assert.equal(location.aisle.number, 2)
  assert.equal(location.shelf.id, 'c2s2')
  assert.equal(location.slot, 4)

  assert.equal(findWallpaper('make it galaxy', wallpapers).id, 'galaxy')
  assert.equal(findWallpaper('change the wallpaper', wallpapers), null)
})

test('asking for a wallpaper returns an executable plan', () => {
  const result = runMallAssistant('use the galaxy wallpaper', context)
  assert.equal(result.action.type, 'wallpaper')
  assert.equal(result.action.wallpaperId, 'galaxy')
  assert.match(result.reply, /Galaxy sunset/)
})

test('adding an image pre-fills the schedule panel with shelf, panel and date', () => {
  const result = runMallAssistant('add a photo to Common Ground aisle 2 shelf 2 panel 4 tomorrow', context)
  assert.equal(result.action.type, 'openSchedule')
  assert.equal(result.action.draft.shelfId, 'c2s2')
  assert.equal(result.action.draft.shopId, 'shop-2')
  assert.equal(result.action.draft.aisleNumber, 2)
  assert.equal(result.action.draft.slot, 3)
  assert.equal(result.action.draft.startDate, '2026-06-12')
})

test('navigation, date filters and mall editing each map to one action', () => {
  assert.equal(runMallAssistant('take me to aisle 2 shelf 1', context).action.type, 'navigate')
  assert.equal(runMallAssistant('what is showing on 2026-07-12', context).action.type, 'jumpDate')
  assert.equal(runMallAssistant('add a shop', context).action.type, 'addShop')
  assert.equal(runMallAssistant('add a floor', context).action.type, 'addFloor')
  assert.equal(runMallAssistant('remove all images', context).action.type, 'clearDisplays')
  assert.equal(runMallAssistant('how can I customise the mall', context).action.type, 'openDesign')
  assert.equal(runMallAssistant('hello there', context).action, null)
})
