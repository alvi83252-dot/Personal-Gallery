import test from 'node:test'
import assert from 'node:assert/strict'
import { SKY_MODES, SKY_PRESETS, formatSunTime, getSkyPhase, getSkyState, getSunTimes } from '../src/data/daylight.js'

const localLongitude = (date) => (-date.getTimezoneOffset() / 60) * 15

test('sunrise and sunset bracket solar noon and lengthen in summer', () => {
  const june = new Date(2026, 5, 21, 12)
  const december = new Date(2026, 11, 21, 12)
  const summer = getSunTimes(51.5, localLongitude(june), june)
  const winter = getSunTimes(51.5, localLongitude(december), december)

  assert.ok(summer.sunrise < summer.solarNoon)
  assert.ok(summer.sunset > summer.solarNoon)
  assert.ok(summer.sunset - summer.sunrise > winter.sunset - winter.sunrise)
  assert.ok(Math.abs(summer.solarNoon - 12) < 0.5)
  assert.equal(formatSunTime(6.5), '06:30')
  assert.equal(formatSunTime(23.75), '23:45')
})

test('the phase follows the sun at a location and the clock without one', () => {
  const midAfternoon = new Date(2026, 6, 1, 13, 0)
  const location = { latitude: 51.5, longitude: localLongitude(midAfternoon) }
  assert.equal(getSkyPhase(midAfternoon, location), 'day')
  assert.equal(getSkyPhase(new Date(2026, 6, 1, 1, 0), location), 'night')
  assert.equal(getSkyPhase(new Date(2026, 6, 1, 3, 0), null), 'night')
  assert.equal(getSkyPhase(new Date(2026, 6, 1, 14, 0), null), 'day')
})

test('polar night is still night at noon', () => {
  assert.equal(getSkyPhase(new Date(2026, 11, 21, 12, 0), { latitude: 78, longitude: 15 }), 'night')
})

test('a manual mode overrides the live sky and every preset is complete', () => {
  assert.equal(getSkyState('night', new Date()).phase, 'night')
  assert.equal(getSkyState('night', new Date()).automatic, false)
  assert.equal(getSkyState('unknown', new Date()).automatic, true)

  SKY_MODES.filter((mode) => mode.id !== 'auto').forEach((mode) => {
    const preset = SKY_PRESETS[mode.id]
    assert.ok(preset, `${mode.id} preset exists`)
    ;['background', 'fogColor', 'ambientColor', 'sunColor', 'skyTop', 'skyHorizon', 'ground'].forEach((key) => assert.match(preset[key], /^#/))
    assert.equal(preset.sunPosition.length, 3)
  })
})
