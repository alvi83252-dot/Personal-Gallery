import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ESCALATOR,
  getEscalatorBottomZ,
  getEscalatorGap,
  getEscalatorTopZ,
} from '../src/three/mallLayout.js'

test('escalator flights rise one floor over their run', () => {
  assert.ok(ESCALATOR.run > 0)
  assert.equal(getEscalatorBottomZ(40, 0) - getEscalatorTopZ(40, 0), ESCALATOR.run)
})

test('escalator landings stay inside the mall envelope', () => {
  for (const mallLength of [34, 35, 48, 70, 120]) {
    const bottom = getEscalatorBottomZ(mallLength, 0)
    const top = getEscalatorTopZ(mallLength, 0)
    assert.ok(bottom < mallLength - 10, `bottom ${bottom} past end wall for ${mallLength}`)
    assert.ok(top > -10, `top ${top} before entrance for ${mallLength}`)
  }
})

test('balustrade gap covers the top landing', () => {
  const [start, end] = getEscalatorGap(40, 0)
  const top = getEscalatorTopZ(40, 0)
  assert.ok(start < top && end > top)
  assert.ok(end - start > ESCALATOR.landingDepth)
})

test('lanes sit inside the atrium with a clear walking line', () => {
  assert.ok(Math.min(...ESCALATOR.lanes) - ESCALATOR.halfWidth > 0.5)
  assert.ok(Math.max(...ESCALATOR.lanes) + ESCALATOR.halfWidth <= 3.5)
})
