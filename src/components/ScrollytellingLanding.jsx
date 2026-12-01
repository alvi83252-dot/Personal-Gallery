import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ImagePlus, Play, Smartphone, Sparkles, Sun } from 'lucide-react'
import MallPreview from './MallPreview.jsx'

/* ---------------------------------------------------------------------------
 * The game page.
 *
 * One screen, one mall, one Play button. There is no nav, no chapter list and
 * no settings here: everything that used to compete with the mall lives inside
 * the workspace now. Below the hero the page is a plain scrollable dashboard —
 * four static notes and a Play button — with no scroll-driven animation, so
 * nothing moves or fades while the page is scrolled.
 *
 * Only the hero canvas is watched: past the first screen the turntable stops
 * rendering instead of costing frames for the rest of the page.
 * ------------------------------------------------------------------------- */

const SECTIONS = [
  {
    icon: Play,
    title: 'Walk the whole mall.',
    copy: 'First-person, at eye height, through every aisle. Drag to look around, use the arrow pad to move, and take the glass lift between floors.',
  },
  {
    icon: ImagePlus,
    title: 'Your photos on the shelves.',
    copy: 'Add one photo and it appears on a shelf today. Schedule it for a later date and it shows up on its own, ready for you to walk over and see.',
  },
  {
    icon: Sun,
    title: 'A mall that lives.',
    copy: 'The glass looks out on a real hill. Sunrise, weather and season follow your own clock, so the light outside changes while you walk through.',
  },
  {
    icon: Smartphone,
    title: 'Made to be played.',
    copy: 'Nothing to install and no menus in the way. Big touch controls on a phone, the same mall in full screen on a desktop or tablet.',
  },
]

const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']

const LIGHT_LABELS = {
  sunrise: 'Morning light',
  day: 'Daylight',
  sunset: 'Golden hour',
  'blue-hour': 'Blue hour',
  night: 'Lights on',
}

function currentLight() {
  const now = new Date()
  const hour = now.getHours() + now.getMinutes() / 60
  const time = hour < 6 ? 'night' : hour < 9 ? 'sunrise' : hour < 18 ? 'day' : hour < 20 ? 'sunset' : hour < 21 ? 'blue-hour' : 'night'
  return {
    season: SEASONS[now.getMonth()] || 'spring',
    time,
    label: LIGHT_LABELS[time] || 'Daylight',
    seasonLabel: `${(SEASONS[now.getMonth()] || 'spring').toUpperCase()} · ${(LIGHT_LABELS[time] || 'Daylight').toUpperCase()}`,
  }
}

function BrandMark() {
  return <span className="game-brand"><span className="brand-mark"><span /></span><span>VIRTUAL MALL <b>STUDIO</b></span></span>
}

export default function ScrollytellingLanding({ projectName = 'My Virtual Mall', onEnterMall }) {
  const heroRef = useRef(null)
  const detailsRef = useRef(null)
  const [heroVisible, setHeroVisible] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)
  const light = useRef(currentLight())

  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!motion) return undefined
    const sync = () => setReducedMotion(motion.matches)
    sync()
    motion.addEventListener?.('change', sync)
    return () => motion.removeEventListener?.('change', sync)
  }, [])

  /* Scrolling past the hero pauses the turntable instead of rendering a
     full-screen canvas for the whole page. The context is kept, so scrolling
     back up costs nothing. */
  useEffect(() => {
    const hero = heroRef.current
    if (!hero || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting), { threshold: 0.01 })
    observer.observe(hero)
    return () => observer.disconnect()
  }, [])

  const enter = () => onEnterMall?.()
  const scrollDown = () => detailsRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })

  return <main className="game-page">
    <header className="game-topbar">
      <BrandMark />
      <button className="game-topbar-play" onClick={enter}><Play size={14} /> Play</button>
    </header>

    <section className="game-hero" ref={heroRef} aria-label={`${projectName} — play the virtual mall`}>
      <div className="game-hero-canvas" aria-hidden="true">
        <MallPreview reducedMotion={reducedMotion} paused={!heroVisible} season={light.current.season} />
      </div>
      <div className="game-hero-shade" aria-hidden="true" />
      <div className="game-hero-body">
        <span className="game-chip"><Sparkles size={12} /> {light.current.seasonLabel}</span>
        <h1>{projectName}</h1>
        <p>Step inside your own mall: walk it, look around, and put a photo on any shelf.</p>
        <div className="game-hero-actions">
          <button className="game-play" onClick={enter}><Play size={19} /> Play</button>
          <button className="game-walk-detail" onClick={scrollDown}>What&rsquo;s inside <ArrowDown size={14} /></button>
        </div>
      </div>
    </section>

    <section className="game-details" ref={detailsRef} aria-label="What you can do in the mall">
      <div className="game-sections">
        {SECTIONS.map((section, index) => {
          const Icon = section.icon
          return <article key={section.title} className="game-section">
            <span className="game-section-mark"><Icon size={15} /></span>
            <span className="game-section-index">{String(index + 1).padStart(2, '0')}</span>
            <h2>{section.title}</h2>
            <p>{section.copy}</p>
          </article>
        })}
        <div className="game-end">
          <button className="game-play" onClick={enter}><Play size={18} /> Play now</button>
          <button className="game-topbar-play game-end-edit" onClick={enter}>Open the workspace <ArrowRight size={14} /></button>
        </div>
      </div>
    </section>

    <footer className="game-footer">
      <BrandMark />
      <span>Everything stays on this device.</span>
    </footer>
  </main>
}
