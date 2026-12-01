import { useCallback, useEffect, useRef, useState } from 'react'
import { loadMusicSettings, normalizeMusicSettings, saveMusicSettings } from '../services/musicSettings.js'
import { clearBackgroundTrack, loadBackgroundTrack, saveBackgroundTrack } from '../services/audioStore.js'
import { searchMusic, searchMusicJsonp } from '../services/musicSearch.js'
import { loadTaste, pickNextTrack, recordArtist, tasteQueries } from '../services/musicTaste.js'

/*
 * One locally stored background track per browser. The audio blob lives in
 * IndexedDB, the volume/resume choice in localStorage, and playback resumes
 * after a refresh (after one tap where the browser blocks autoplay).
 *
 * There is exactly one audio element per tab. The editor mounts this hook, so
 * a fresh element on every visit used to leave the old one playing and stack a
 * second copy of the track when the mall was reopened. Leaving the mall pauses
 * the shared element; coming back resumes the saved track.
 */
let sharedAudio = null

function getSharedAudio() {
  if (typeof Audio === 'undefined') return null
  if (!sharedAudio) {
    sharedAudio = new Audio()
    sharedAudio.preload = 'auto'
  }
  return sharedAudio
}

export default function useBackgroundMusic() {
  const [settings, setSettings] = useState(() => loadMusicSettings())
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const [track, setTrack] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState(false)
  const urlRef = useRef('')
  const trackIdRef = useRef('')
  const advancingRef = useRef(false)
  const autoNextRef = useRef(null)

  const getAudio = useCallback(() => {
    const audio = getSharedAudio()
    if (!audio) return null
    /* A 30-second preview is a queue item, not a loop. */
    audio.loop = settingsRef.current.source === 'stream' ? false : settingsRef.current.loop
    audio.volume = settingsRef.current.volume
    return audio
  }, [])

  const play = useCallback(async () => {
    const audio = getAudio()
    if (!audio || !audio.src) return false
    try {
      await audio.play()
      setPlaying(true)
      setBlocked(false)
      return true
    } catch {
      setPlaying(false)
      setBlocked(true)
      return false
    }
  }, [getAudio])

  /* Playback state lives on the shared element, so re-attach on every mount
   * and silence it when the mall closes. */
  useEffect(() => {
    const audio = getSharedAudio()
    if (!audio) return undefined
    const onPlay = () => { setPlaying(true); setBlocked(false) }
    const onPause = () => setPlaying(false)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    setPlaying(!audio.paused && Boolean(audio.src))
    return () => {
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.pause()
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = ''
      }
    }
  }, [])

  /* Restore the saved track and resume it if the visitor left it playing. */
  useEffect(() => {
    let active = true
    const saved = settingsRef.current
    /* A catalogue result streams from its provider, so there is no local blob
     * to restore; only the pending URL and its metadata live in localStorage. */
    if (saved.source === 'stream' && saved.streamUrl) {
      const audio = getAudio()
      if (audio) {
        audio.src = saved.streamUrl
        audio.volume = saved.volume
        audio.loop = false
      }
      setTrack({
        name: saved.trackName || 'Streaming soundtrack',
        artist: saved.artist,
        artwork: saved.artwork,
        stream: true,
      })
      setLoading(false)
      if (saved.enabled) play()
      return () => { active = false }
    }
    loadBackgroundTrack().then((record) => {
      if (!active) return
      if (!record?.blob) {
        setLoading(false)
        return
      }
      const url = URL.createObjectURL(record.blob)
      urlRef.current = url
      const audio = getAudio()
      if (audio) {
        audio.src = url
        audio.volume = settingsRef.current.volume
        audio.loop = settingsRef.current.loop
      }
      setTrack({ name: record.name, type: record.type, size: record.size })
      setLoading(false)
      if (settingsRef.current.enabled) play()
    }).catch(() => {
      if (!active) return
      setError('Saved music could not be loaded. Choose a track again.')
      setLoading(false)
    })
    return () => { active = false }
  }, [getAudio, play])

  useEffect(() => {
    const audio = getAudio()
    if (audio) audio.volume = settings.volume
  }, [getAudio, settings.volume])

  useEffect(() => {
    const audio = getAudio()
    if (audio) audio.loop = settingsRef.current.source === 'stream' ? false : settings.loop
  }, [getAudio, settings.loop])

  /* The shared element outlives this hook, so the end-of-track listener is
   * attached once and reads the latest choices from refs. */
  useEffect(() => {
    const audio = getSharedAudio()
    if (!audio) return undefined
    const onEnded = () => {
      if (!settingsRef.current.autoplay) return
      if (settingsRef.current.source !== 'stream') return
      autoNextRef.current?.()
    }
    audio.addEventListener('ended', onEnded)
    return () => audio.removeEventListener('ended', onEnded)
  }, [])

  useEffect(() => {
    if (!settings.enabled) getSharedAudio()?.pause()
  }, [settings.enabled])

  /* Browsers block sound until a gesture; the first tap starts the music. */
  useEffect(() => {
    if (!blocked) return undefined
    const resume = () => { play() }
    window.addEventListener('pointerdown', resume, { once: true })
    return () => window.removeEventListener('pointerdown', resume)
  }, [blocked, play])

  const updateSettings = useCallback((patch) => {
    const next = normalizeMusicSettings({ ...settingsRef.current, ...patch })
    settingsRef.current = next
    setSettings(next)
    saveMusicSettings(next)
    return next
  }, [])

  const chooseTrack = useCallback(async (file) => {
    setError('')
    try {
      const record = await saveBackgroundTrack(file)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      const url = URL.createObjectURL(record.blob)
      urlRef.current = url
      const audio = getAudio()
      if (audio) {
        audio.src = url
        audio.volume = settingsRef.current.volume
        audio.loop = settingsRef.current.loop
      }
      setTrack({ name: record.name, type: record.type, size: record.size })
      updateSettings({ enabled: true, trackName: record.name, source: 'file', streamUrl: '', artist: '', artwork: '' })
      await play()
    } catch (uploadError) {
      setError(uploadError.message || 'This audio file could not be saved.')
    }
  }, [getAudio, play, updateSettings])

  /* Play a searched catalogue track (30-second preview). */
  const playStream = useCallback(async (result) => {
    const preview = typeof result?.preview === 'string' && result.preview.startsWith('https://') ? result.preview : ''
    if (!preview) {
      setError('That track has no playable preview. Try another result.')
      return false
    }
    setError('')
    const audio = getAudio()
    if (!audio) return false
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = ''
    }
    audio.src = preview
    audio.volume = settingsRef.current.volume
    audio.loop = false
    trackIdRef.current = result.id || ''
    recordArtist(result.artist)
    setTrack({ name: result.title, artist: result.artist, artwork: result.artwork, provider: result.provider, stream: true })
    updateSettings({
      enabled: true,
      trackName: `${result.title} — ${result.artist}`.slice(0, 120),
      source: 'stream',
      streamUrl: preview,
      artist: result.artist || '',
      artwork: result.artwork || '',
    })
    return play()
  }, [getAudio, play, updateSettings])

  /* A finished preview is replaced by a random result for one of this device's
   * interests: the artist just played first, then the searches and artists it
   * remembers, shuffled. Nothing leaves the device except the search word. */
  const playNextFromTaste = useCallback(async () => {
    if (advancingRef.current) return false
    advancingRef.current = true
    try {
      const queries = tasteQueries(loadTaste(), { currentArtist: settingsRef.current.artist })
      for (const query of queries) {
        let found = await searchMusic(query)
        if (!found.length) found = await searchMusicJsonp(query)
        const next = pickNextTrack(found, trackIdRef.current)
        if (!next) continue
        setError('')
        return await playStream(next)
      }
      return false
    } catch {
      setError('The next track could not be found. Music search may be unavailable right now.')
      return false
    } finally {
      advancingRef.current = false
    }
  }, [playStream])
  autoNextRef.current = playNextFromTaste

  const togglePlay = useCallback(() => {
    const audio = getAudio()
    if (!audio || !audio.src) return
    if (!audio.paused) audio.pause()
    else play()
  }, [getAudio, play])

  const setVolume = useCallback((value) => updateSettings({ volume: Number(value) }), [updateSettings])
  const toggleLoop = useCallback(() => updateSettings({ loop: !settingsRef.current.loop }), [updateSettings])
  const setEnabled = useCallback((enabled) => updateSettings({ enabled: Boolean(enabled) }), [updateSettings])
  const setAutoplay = useCallback((enabled) => updateSettings({ autoplay: Boolean(enabled) }), [updateSettings])

  const removeTrack = useCallback(async () => {
    const audio = getSharedAudio()
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = ''
    }
    setTrack(null)
    setPlaying(false)
    setBlocked(false)
    updateSettings({ enabled: false, trackName: '', source: 'file', streamUrl: '', artist: '', artwork: '' })
    await clearBackgroundTrack()
  }, [updateSettings])

  return {
    settings,
    track,
    playing,
    loading,
    error,
    blocked,
    chooseTrack,
    playStream,
    togglePlay,
    setVolume,
    toggleLoop,
    setEnabled,
    setAutoplay,
    playNextFromTaste,
    removeTrack,
  }
}
