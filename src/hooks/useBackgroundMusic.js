import { useCallback, useEffect, useRef, useState } from 'react'
import { loadMusicSettings, normalizeMusicSettings, saveMusicSettings } from '../services/musicSettings.js'
import { clearBackgroundTrack, loadBackgroundTrack, saveBackgroundTrack } from '../services/audioStore.js'

/*
 * One locally stored background track per browser. The audio blob lives in
 * IndexedDB, the volume/resume choice in localStorage, and playback resumes
 * after a refresh (after one tap where the browser blocks autoplay).
 */
export default function useBackgroundMusic() {
  const [settings, setSettings] = useState(() => loadMusicSettings())
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const [track, setTrack] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState(false)
  const audioRef = useRef(null)
  const urlRef = useRef('')

  const getAudio = useCallback(() => {
    if (typeof Audio === 'undefined') return null
    if (!audioRef.current) {
      const audio = new Audio()
      audio.preload = 'auto'
      audio.loop = settingsRef.current.loop
      audio.volume = settingsRef.current.volume
      audio.addEventListener('play', () => { setPlaying(true); setBlocked(false) })
      audio.addEventListener('pause', () => setPlaying(false))
      audioRef.current = audio
    }
    return audioRef.current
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

  /* Restore the saved track and resume it if the visitor left it playing. */
  useEffect(() => {
    let active = true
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
    if (audio) audio.loop = settings.loop
  }, [getAudio, settings.loop])

  useEffect(() => {
    if (!settings.enabled) audioRef.current?.pause()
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
      updateSettings({ enabled: true, trackName: record.name })
      await play()
    } catch (uploadError) {
      setError(uploadError.message || 'This audio file could not be saved.')
    }
  }, [getAudio, play, updateSettings])

  const togglePlay = useCallback(() => {
    const audio = getAudio()
    if (!audio || !audio.src) return
    if (!audio.paused) audio.pause()
    else play()
  }, [getAudio, play])

  const setVolume = useCallback((value) => updateSettings({ volume: Number(value) }), [updateSettings])
  const toggleLoop = useCallback(() => updateSettings({ loop: !settingsRef.current.loop }), [updateSettings])
  const setEnabled = useCallback((enabled) => updateSettings({ enabled: Boolean(enabled) }), [updateSettings])

  const removeTrack = useCallback(async () => {
    const audio = getAudio()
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
    updateSettings({ enabled: false, trackName: '' })
    await clearBackgroundTrack()
  }, [getAudio, updateSettings])

  return {
    settings,
    track,
    playing,
    loading,
    error,
    blocked,
    chooseTrack,
    togglePlay,
    setVolume,
    toggleLoop,
    setEnabled,
    removeTrack,
  }
}
