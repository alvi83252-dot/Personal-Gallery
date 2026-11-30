import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GRAPHICS_PRESET_ORDER,
  GRAPHICS_PRESETS,
  detectGraphicsPreset,
  getGraphicsPreset,
  normalizePresetId,
  recommendGraphicsPreset,
} from '../src/services/graphicsSettings.js'

test('three complete graphics presets exist in order', () => {
  assert.deepEqual(GRAPHICS_PRESET_ORDER, ['low', 'medium', 'high'])
  GRAPHICS_PRESET_ORDER.forEach((id) => {
    const preset = GRAPHICS_PRESETS[id]
    assert.equal(preset.id, id)
    assert.ok(preset.label)
    assert.ok(Array.isArray(preset.dpr) && preset.dpr.length === 2)
    assert.ok(preset.textureSize > 0)
    assert.ok(preset.shadowMapSize > 0)
    assert.equal(typeof preset.shadows, 'boolean')
  })
})

test('quality increases monotonically from low to high', () => {
  const low = GRAPHICS_PRESETS.low
  const medium = GRAPHICS_PRESETS.medium
  const high = GRAPHICS_PRESETS.high
  assert.ok(low.textureSize < medium.textureSize)
  assert.ok(medium.textureSize < high.textureSize)
  assert.ok(low.shadowMapSize <= medium.shadowMapSize)
  assert.ok(medium.shadowMapSize < high.shadowMapSize)
  assert.equal(low.shadows, false)
  assert.equal(medium.shadows, true)
  assert.equal(high.postProcessing, true)
  assert.ok(high.dpr[1] > medium.dpr[1])
})

test('normalizePresetId only accepts known tiers', () => {
  assert.equal(normalizePresetId('high'), 'high')
  assert.equal(normalizePresetId('ultra'), null)
  assert.equal(normalizePresetId(null), null)
  assert.equal(getGraphicsPreset('nonsense').id, 'medium')
})

test('recommendGraphicsPreset classifies devices conservatively', () => {
  assert.equal(recommendGraphicsPreset({ cores: 2, memory: 4 }), 'low')
  assert.equal(recommendGraphicsPreset({ cores: 8, memory: 2 }), 'low')
  assert.equal(recommendGraphicsPreset({ cores: 8, memory: 8, coarsePointer: true }), 'medium')
  assert.equal(recommendGraphicsPreset({ cores: 4, memory: 8 }), 'medium')
  assert.equal(recommendGraphicsPreset({ cores: 16, memory: 16 }), 'high')
})

test('detectGraphicsPreset returns a usable tier without a DOM', () => {
  assert.ok(GRAPHICS_PRESET_ORDER.includes(detectGraphicsPreset()))
})
