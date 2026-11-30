import { useEffect, useRef, useState } from 'react'
import { Music4, Pause, Play, Repeat, Trash2, Upload, Volume2 } from 'lucide-react'
import useBackgroundMusic from '../hooks/useBackgroundMusic.js'

/* A small, self-contained soundtrack panel: upload one local audio file, then
 * play, pause, loop and set the volume. Everything stays in this browser. */
export default function MusicControl() {
  const music = useBackgroundMusic()
  const [open, setOpen] = useState(false)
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

  const percent = Math.round(music.settings.volume * 100)
  const pickFile = () => inputRef.current?.click()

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
          <button type="button" onClick={pickFile}><Upload size={12} /> Replace</button>
          <button type="button" className="music-remove" onClick={music.removeTrack}><Trash2 size={12} /> Remove</button>
        </div>
        <label className="music-volume">
          <Volume2 size={13} />
          <input type="range" min="0" max="100" value={percent} aria-label="Music volume" onChange={(event) => music.setVolume(Number(event.target.value) / 100)} />
          <span>{percent}%</span>
        </label>
        <div className="music-toggles">
          <label><input type="checkbox" checked={music.settings.loop} onChange={music.toggleLoop} /> <Repeat size={11} /> Loop</label>
          <label><input type="checkbox" checked={music.settings.enabled} onChange={(event) => music.setEnabled(event.target.checked)} /> Resume after refresh</label>
        </div>
      </> : <button type="button" className="music-choose" onClick={pickFile}><Upload size={14} /> Choose your music</button>}
      {music.loading && <p className="music-note">Looking for saved music…</p>}
      {music.blocked && <p className="music-note">Tap anywhere once to start the music — browsers block sound until you interact.</p>}
      {music.error && <p className="music-error" role="alert">{music.error}</p>}
      <small>Your audio is stored in this browser and survives a refresh.</small>
    </div>}
  </div>
}
