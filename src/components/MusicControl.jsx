import { useEffect, useRef, useState } from 'react'
import { Music4, Pause, Play, Repeat, Search, Trash2, Upload, Volume2, X } from 'lucide-react'
import useBackgroundMusic from '../hooks/useBackgroundMusic.js'
import { searchMusic, searchMusicJsonp } from '../services/musicSearch.js'
import { recordSearchTerm } from '../services/musicTaste.js'

/* A small, self-contained soundtrack panel. Search any song or artist in two
 * worldwide catalogues and stream the 30-second preview, or keep an uploaded
 * local file. Play, pause, loop and volume all survive a refresh. */
export default function MusicControl() {
  const music = useBackgroundMusic()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const inputRef = useRef(null)
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  /* Debounced worldwide search. Aborting the previous request means a fast
   * typist never sees results for a half-typed word. */
  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) {
      setResults([])
      setSearching(false)
      setSearchError('')
      return undefined
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearching(true)
      setSearchError('')
      try {
        let found = await searchMusic(term, { signal: controller.signal })
        /* Some catalogues omit CORS headers; the JSONP endpoint still works. */
        if (!found.length && !controller.signal.aborted) found = await searchMusicJsonp(term)
        if (controller.signal.aborted) return
        setResults(found)
        /* A search that found something becomes an interest for auto-next. */
        if (found.length) recordSearchTerm(term)
        if (!found.length) setSearchError('No tracks found. Try another spelling, or upload a file.')
      } catch {
        if (!controller.signal.aborted) setSearchError('Music search is unavailable right now. You can still upload a file.')
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 380)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const percent = Math.round(music.settings.volume * 100)
  const pickFile = () => inputRef.current?.click()
  const chooseResult = async (track) => {
    await music.playStream(track)
    setQuery('')
    setResults([])
  }

  return <div className="music-menu-wrap" ref={wrapRef}>
    <button
      type="button"
      className={`viewport-icon${music.playing ? ' viewport-icon-active' : ''}`}
      title={music.playing ? `Music: ${music.track?.name || 'playing'}` : 'Background music'}
      aria-label="Background music"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    >
      <Music4 size={16} />
    </button>
    {open && <div className="music-menu" role="dialog" aria-label="Background music">
      <div className="music-menu-head">
        <span className="eyebrow">SOUNDTRACK</span>
        <b>{music.track ? music.track.name : 'No music yet'}</b>
        {music.track?.artist && <small className="music-menu-artist">{music.track.artist}</small>}
      </div>

      <div className="music-search">
        <label className="music-search-field">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search songs worldwide"
            aria-label="Search songs and artists worldwide"
            autoComplete="off"
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={12} /></button>}
        </label>
        {searching && <p className="music-note">Searching worldwide…</p>}
        {searchError && !searching && <p className="music-note">{searchError}</p>}
        {results.length > 0 && <div className="music-results" role="list">
          {results.map((track) => <button key={track.id} type="button" className="music-result" role="listitem" onClick={() => chooseResult(track)} title={`Play ${track.title}`}>
            {track.artwork
              ? <img src={track.artwork} alt="" loading="lazy" />
              : <span className="music-result-art"><Music4 size={14} /></span>}
            <span className="music-result-copy">
              <b>{track.title}</b>
              <small>{track.artist} · 30s preview</small>
            </span>
            <Play size={12} />
          </button>)}
        </div>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) music.chooseTrack(file)
          event.target.value = ''
        }}
      />
      {music.track ? <>
        <div className="music-actions">
          <button type="button" onClick={music.togglePlay}>{music.playing ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Play</>}</button>
          <button type="button" onClick={pickFile}><Upload size={12} /> Upload</button>
          <button type="button" className="music-remove" onClick={music.removeTrack}><Trash2 size={12} /> Remove</button>
        </div>
        <label className="music-volume">
          <Volume2 size={13} />
          <input type="range" min="0" max="100" value={percent} aria-label="Music volume" onChange={(event) => music.setVolume(Number(event.target.value) / 100)} />
          <span>{percent}%</span>
        </label>
        <div className="music-toggles">
          {!music.track?.stream && <label><input type="checkbox" checked={music.settings.loop} onChange={music.toggleLoop} /> <Repeat size={11} /> Loop</label>}
          <label><input type="checkbox" checked={music.settings.autoplay} onChange={(event) => music.setAutoplay(event.target.checked)} /> Auto-next</label>
          <label><input type="checkbox" checked={music.settings.enabled} onChange={(event) => music.setEnabled(event.target.checked)} /> Resume after refresh</label>
        </div>
        {music.track?.stream && music.settings.autoplay && <p className="music-note">When the preview ends, a random track from your recent searches plays next.</p>}
      </> : <button type="button" className="music-choose" onClick={pickFile}><Upload size={14} /> Or upload your own file</button>}
      {music.loading && <p className="music-note">Looking for saved music…</p>}
      {music.blocked && <p className="music-note">Tap anywhere once to start the music — browsers block sound until you interact.</p>}
      {music.error && <p className="music-error" role="alert">{music.error}</p>}
      <small>{music.track?.stream ? 'Preview streamed from the catalogue. The choice is remembered on this device.' : 'Your audio is stored in this browser and survives a refresh.'}</small>
    </div>}
  </div>
}
