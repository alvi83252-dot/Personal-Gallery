import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSystemPrompt, createSseParser, extractAssistantAction, normalizeAssistantAction, visibleAssistantText } from '../src/agents/llmAssistant.js'

const project = {
  floors: [{ id: 'floor-1', name: 'Ground floor' }],
  shops: [{
    id: 'shop-1',
    name: 'Atelier Market',
    floorId: 'floor-1',
    aisles: [{ number: 1, shelves: [{ id: 'shop-1-aisle-1-shelf-1' }, { id: 'shop-1-aisle-1-shelf-2' }] }],
  }],
}

test('the system prompt carries the real mall ids and date', () => {
  const prompt = buildSystemPrompt({ project, today: '2026-11-30', wallpapers: [{ id: 'galaxy', name: 'Galaxy' }] })
  assert.match(prompt, /2026-11-30/)
  assert.match(prompt, /Atelier Market/)
  assert.match(prompt, /shop-1-aisle-<aisle>-shelf-<shelf>/)
  assert.match(prompt, /galaxy \(Galaxy\)/)
})

test('a streamed reply is split into prose and a normalized action', () => {
  const reply = 'Switching the mall to the galaxy finish.\n\n```mall-action\n{"action":"wallpaper","wallpaperId":"galaxy"}\n```'
  assert.deepEqual(extractAssistantAction(reply), {
    text: 'Switching the mall to the galaxy finish.',
    action: { type: 'wallpaper', wallpaperId: 'galaxy', name: 'galaxy' },
  })
})

test('an unfinished action block is hidden while streaming', () => {
  assert.equal(visibleAssistantText('Here you go.\n\n```mall-action\n{"action":"addShop"'), 'Here you go.')
  assert.equal(visibleAssistantText('Still thinking'), 'Still thinking')
  assert.deepEqual(extractAssistantAction('One moment\n```mall-action\n{"action":"addShop"'), {
    text: 'One moment',
    action: null,
    pending: true,
  })
})

test('scheduled photo actions keep a valid shelf and date', () => {
  const action = normalizeAssistantAction({
    action: 'openSchedule',
    shopId: 'shop-1',
    aisleNumber: 2,
    shelfId: 'shop-1-aisle-2-shelf-1',
    startDate: '2026-12-01',
    slot: 4,
  })
  assert.deepEqual(action, {
    type: 'openSchedule',
    draft: { shopId: 'shop-1', aisleNumber: 2, shelfId: 'shop-1-aisle-2-shelf-1', startDate: '2026-12-01', slot: 4 },
  })
  assert.equal(normalizeAssistantAction({ action: 'openSchedule', shopId: 'shop-1', shelfId: 'x', startDate: 'tomorrow' }).draft.startDate, undefined)
  assert.equal(normalizeAssistantAction({ action: 'navigate' }), null)
  assert.equal(normalizeAssistantAction({ action: 'deleteEverything' }), null)
})

test('the SSE parser reassembles deltas across chunk boundaries', () => {
  const parse = createSseParser()
  assert.deepEqual(parse('data: {"choices":[{"delta":{"content":"Hel"}}]}\ndata: {"cho'), ['Hel'])
  assert.deepEqual(parse('ices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n\n'), ['lo'])
  assert.deepEqual(parse('data: not json\n\n'), [])
})
