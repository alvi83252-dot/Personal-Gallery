import { useEffect, useState } from 'react'

/* A short, cute opening animation that covers the first paint of a load or a
 * refresh. Reduced-motion visitors get a quick fade instead. */
export default function BootSplash({ label = 'Opening your mall', onDone }) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const hold = reduced ? 260 : 1150
    const fade = window.setTimeout(() => setLeaving(true), hold)
    const finish = window.setTimeout(() => onDone?.(), hold + (reduced ? 140 : 560))
    return () => {
      window.clearTimeout(fade)
      window.clearTimeout(finish)
      document.body.style.overflow = previousOverflow
    }
  }, [onDone])

  return <div className={`boot-splash${leaving ? ' boot-splash-leaving' : ''}`} role="status" aria-live="polite" aria-label={`${label}. Loading Virtual Mall Studio.`}>
    <div className="boot-scene" aria-hidden="true">
      <div className="boot-awning"><i /><i /><i /><i /><i /></div>
      <div className="boot-windows"><span /><span /><span /></div>
      <div className="boot-sign"><b>VM</b><span>STUDIO</span></div>
      <div className="boot-bag"><span /></div>
      <div className="boot-sparkles"><i /><i /><i /></div>
    </div>
    <div className="boot-copy">
      <span className="boot-mark"><span className="brand-mark"><span /></span> VIRTUAL MALL <b>STUDIO</b></span>
      <span className="boot-label">{label}…</span>
    </div>
    <div className="boot-progress" aria-hidden="true"><i /></div>
  </div>
}
