import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react'
import MallPreview from './MallPreview.jsx'
import { preloadMallAssets } from '../three/mallScenery.jsx'

const chapters = [
  { eyebrow: 'VIRTUAL MALL STUDIO', title: 'A world to step into.', copy: 'Follow the light through a living retail world, changing with every season.' },
  { eyebrow: 'SPRING · SUNRISE', title: 'A brighter beginning.', copy: 'Blossoms open around the entrance as soft morning light touches the glass.' },
  { eyebrow: 'SUMMER · DAYLIGHT', title: 'Long, sunlit days.', copy: 'Blue skies, vivid storefronts, and an open plaza invite you closer.' },
  { eyebrow: 'AUTUMN · GOLDEN HOUR', title: 'Warmth in every detail.', copy: 'Golden leaves drift across the approach as the mall glows from within.' },
  { eyebrow: 'WINTER · BLUE HOUR', title: 'A welcome in the cold.', copy: 'Snow settles outside. Behind the glass, colorful shops stay bright and warm.' },
  { eyebrow: 'AT THE FRONT DOOR', title: 'Step through the light.', copy: 'Keep scrolling and the doors open into your mall. Add a photo to a shelf, or make the space your own.' },
]

function BrandMark() {
  return <span className="cinematic-brand"><span className="brand-mark"><span /></span><span>VIRTUAL MALL <b>STUDIO</b></span></span>
}

export default function ScrollytellingLanding({ onEnterMall, onOpenProjects }) {
  const stageRef = useRef(null)
  const weatherParticles = useMemo(() => Array.from({ length: 34 }, (_, index) => ({
    x: (index * 37 + 13) % 100,
    delay: -((index * 1.7) % 16),
    duration: 10 + ((index * 3) % 9),
    drift: ((index * 17) % 81) - 40,
    size: 3 + ((index * 7) % 8),
  })), [])
  const [progress, setProgress] = useState(0)
  const [skipNextTime, setSkipNextTime] = useState(() => localStorage.getItem('vms.skipIntro') === 'true')
  const [reducedMotion, setReducedMotion] = useState(false)
  const [arrived, setArrived] = useState(false)
  const enterRef = useRef(onEnterMall)
  const enteredRef = useRef(false)
  enterRef.current = onEnterMall
  const chapterIndex = progress < 0.1 ? 0
    : progress < 0.3 ? 1
      : progress < 0.5 ? 2
        : progress < 0.7 ? 3
          : progress < 0.9 ? 4
            : 5
  const chapter = chapters[chapterIndex]
  const season = ['spring', 'summer', 'autumn', 'winter'][Math.min(3, Math.max(0, Math.floor((progress - 0.1) / 0.2)))]
  const time = ['sunrise', 'day', 'sunset', 'blue-hour', 'night'][Math.min(4, Math.floor(progress * 5))]
  const mallProgress = useMemo(() => Math.min(1, Math.max(0, progress)), [progress])
  const insideMall = mallProgress >= 0.955
  const entryGlow = reducedMotion ? 0 : Math.max(0, 1 - Math.abs(progress - 0.93) / 0.055) * 0.72

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = () => setReducedMotion(preference.matches)
    updatePreference()
    preference.addEventListener?.('change', updatePreference)
    let frame = 0
    const updateProgress = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const stage = stageRef.current
        if (!stage) return
        const distance = Math.max(1, stage.offsetHeight - window.innerHeight)
        const scrolled = Math.max(0, -stage.getBoundingClientRect().top)
        setProgress(Math.min(1, scrolled / distance))
      })
    }
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress)
    updateProgress()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
      preference.removeEventListener?.('change', updatePreference)
    }
  }, [])

  /* Warm the mall textures and shelf model while the visitor is still outside,
     so entering the 3D scene is instant instead of a stalled canvas. */
  useEffect(() => {
    if (progress < 0.78) return
    try {
      preloadMallAssets()
    } catch {
      // Preloading is a nice-to-have; the scene has its own fallbacks.
    }
  }, [progress >= 0.78])

  /* Reaching the end of the scroll takes the visitor inside automatically. */
  useEffect(() => {
    if (progress < 0.985) {
      setArrived(false)
      return undefined
    }
    setArrived(true)
    const timer = window.setTimeout(() => {
      if (enteredRef.current) return
      enteredRef.current = true
      enterRef.current?.()
    }, reducedMotion ? 400 : 1200)
    return () => window.clearTimeout(timer)
  }, [progress, reducedMotion])

  const enter = () => {
    if (enteredRef.current) return
    enteredRef.current = true
    onEnterMall()
  }
  const setSkipPreference = (checked) => {
    setSkipNextTime(checked)
    localStorage.setItem('vms.skipIntro', String(checked))
  }

  return <main className="cinematic-page">
    <header className="cinematic-nav">
      <button className="cinematic-brand-button" onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })} aria-label="Virtual Mall Studio home"><BrandMark /></button>
      <div className="cinematic-nav-links"><span><span className="live-dot" /> A LIVING RETAIL WORLD</span><button onClick={onOpenProjects}>Projects <ArrowUpRight size={14} /></button></div>
    </header>
    <section className={`cinematic-stage season-${season} time-${time}${insideMall ? ' inside-mall' : ''}${arrived ? ' arriving-inside' : ''}`} ref={stageRef} aria-label="Scroll through the seasons and into the virtual mall">
      <div className="cinematic-sticky">
        <MallPreview className="cinematic-preview" cinematic reducedMotion={reducedMotion} season={season} time={time} progress={mallProgress} />
        <div className="cinematic-vignette" />
        <div className="cinematic-atmosphere" />
        <div className={`cinematic-weather weather-${season}`} aria-hidden="true">
          {weatherParticles.map((particle, index) => <i key={index} style={{
            '--particle-x': `${particle.x}%`,
            '--particle-delay': `${particle.delay}s`,
            '--particle-duration': `${particle.duration}s`,
            '--particle-drift': `${particle.drift}px`,
            '--particle-size': `${particle.size}px`,
          }} />)}
        </div>
        <div className="cinematic-entry-glow" style={{ opacity: entryGlow }} aria-hidden="true" />
        <div className="cinematic-intro-copy">
          <span className="cinematic-eyebrow"><Sparkles size={13} /> {chapter.eyebrow}</span>
          <h1>{chapter.title}</h1>
          <p>{chapter.copy}</p>
        </div>
        <div className="cinematic-status"><span>{season.toUpperCase()}</span><i /><span>{time.replace('-', ' ').toUpperCase()}</span></div>
        <div className="cinematic-actions">
          <button className={`cinematic-enter${arrived ? ' cinematic-enter-busy' : ''}`} onClick={enter} disabled={arrived && enteredRef.current}>
            <span>{arrived ? 'Entering the mall' : 'Enter the mall'}</span>
            {arrived ? <i className="cinematic-enter-dot" aria-hidden="true" /> : <ArrowRight size={16} />}
          </button>
          {arrived && <span className="cinematic-auto-note" role="status">Taking you inside…</span>}
        </div>
        <label className="skip-preference"><input type="checkbox" checked={skipNextTime} onChange={(event) => setSkipPreference(event.target.checked)} /> Skip intro next time</label>
        <div className="cinematic-scroll-cue"><ArrowDown size={15} /><span>{arrived ? 'WELCOME IN' : 'SCROLL TO EXPLORE'}</span></div>
        <div className="cinematic-progress"><i style={{ transform: `scaleX(${progress})` }} /></div>
        <span className="cinematic-wordmark">A PLACE FOR WHAT'S NEXT</span>
      </div>
    </section>
  </main>
}
