import test from 'node:test'
import assert from 'node:assert/strict'
import { MUSIC_DEFAULTS, MUSIC_STORAGE_KEY, loadMusicSettings, normalizeMusicSettings, saveMusicSettings } from '../src/services/musicSettings.js'

const storageStub = () => {
  const store = new Map()
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  }
}

test('music settings fall back to sensible defaults', () => {
  assert.deepEqual(normalizeMusicSettings({}), MUSIC_DEFAULTS)
  assert.equal(normalizeMusicSettings({ volume: 0.8, enabled: true, trackName: 'shop.mp3', loop: false }).loop, false)
})

test('volume is clamped and the track name is bounded', () => {
  assert.equal(normalizeMusicSettings({ volume: 4 }).volume, 1)
  assert.equal(normalizeMusicSettings({ volume: -2 }).volume, 0)
  assert.equal(normalizeMusicSettings({ volume: 'loud' }).volume, MUSIC_DEFAULTS.volume)
  assert.equal(normalizeMusicSettings({ trackName: 'x'.repeat(400) }).trackName.length, 120)
})

test('streamed catalogue tracks keep only https previews', () => {
  const streamed = normalizeMusicSettings({ source: 'stream', streamUrl: 'https://audio.example/preview.mp3', artist: 'Artist', artwork: 'https://img.example/cover.jpg' })
  assert.equal(streamed.source, 'stream')
  assert.equal(streamed.streamUrl, 'https://audio.example/preview.mp3')
  assert.equal(streamed.artist, 'Artist')
  const insecure = normalizeMusicSettings({ source: 'stream', streamUrl: 'http://audio.example/preview.mp3' })
  assert.equal(insecure.source, 'file')
  assert.equal(insecure.streamUrl, '')
})

test('music settings round-trip and broken storage resets', () => {
  const storage = storageStub()
  saveMusicSettings({ volume: 0.31, enabled: true, trackName: 'lounge.mp3', loop: false }, storage)
  const restored = loadMusicSettings(storage)
  assert.equal(restored.volume, 0.31)
  assert.equal(restored.enabled, true)
  assert.equal(restored.trackName, 'lounge.mp3')
  assert.equal(restored.loop, false)

  storage.setItem(MUSIC_STORAGE_KEY, 'not json')
  assert.deepEqual(loadMusicSettings(storage), MUSIC_DEFAULTS)
})