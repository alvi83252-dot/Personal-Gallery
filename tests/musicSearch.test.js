import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDeezerResults, normalizeItunesResults, searchMusic } from '../src/services/musicSearch.js'

test('Deezer results keep only playable tracks', () => {
  const results = normalizeDeezerResults({
    data: [
      { id: 1, title: 'Blinding Lights', duration: 200, artist: { name: 'The Weeknd' }, album: { title: 'After Hours', cover_medium: 'https://img/1.jpg' }, preview: 'https://audio/1.mp3' },
      { id: 2, title: 'No preview', artist: { name: 'Someone' }, preview: '' },
    ],
  })
  assert.equal(results.length, 1)
  assert.equal(results[0].title, 'Blinding Lights')
  assert.equal(results[0].artist, 'The Weeknd')
  assert.equal(results[0].provider, 'Deezer')
  assert.equal(results[0].duration, 200)
})

test('iTunes results are normalised with cover art and preview', () => {
  const results = normalizeItunesResults({
    results: [{ trackId: 9, trackName: 'Song', artistName: 'Artist', collectionName: 'Album', artworkUrl100: 'https://img/100x100bb.jpg', previewUrl: 'https://audio/9.m4a', trackTimeMillis: 181000 }],
  })
  assert.equal(results.length, 1)
  assert.equal(results[0].title, 'Song')
  assert.equal(results[0].album, 'Album')
  assert.equal(results[0].artwork, 'https://img/200x200bb.jpg')
  assert.equal(results[0].duration, 181)
  assert.equal(results[0].provider, 'iTunes')
})

test('short or malformed queries never hit the network', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; return { ok: true, json: async () => ({}) } }
  assert.deepEqual(await searchMusic('a', { fetchImpl }), [])
  assert.deepEqual(await searchMusic('   ', { fetchImpl }), [])
  assert.equal(calls, 0)
})

test('search falls back from Deezer to iTunes', async () => {
  const urls = []
  const fetchImpl = async (url) => {
    urls.push(url)
    if (url.includes('api.deezer.com')) return { ok: false, status: 503, json: async () => ({}) }
    return {
      ok: true,
      json: async () => ({ results: [{ trackId: 3, trackName: 'Found', artistName: 'Band', previewUrl: 'https://audio/3.m4a' }] }),
    }
  }
  const results = await searchMusic('found', { fetchImpl })
  assert.equal(urls.length, 2)
  assert.equal(results[0].title, 'Found')
})
