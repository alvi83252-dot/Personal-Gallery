import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Boxes, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Command, Eye, Grid2X2, LayoutDashboard, LogOut, MoreHorizontal, Plus, Search, Settings2, Share2, ShoppingBag, Sparkles, Store, Users, X } from 'lucide-react'
import MallPreview from './components/MallPreview.jsx'
import ScrollytellingLanding from './components/ScrollytellingLanding.jsx'
import MallEditor from './three/MallEditor.jsx'
import { loadProjects, makeProject, saveProjects } from './services/projectStore.js'
import { loadSession, saveSession } from './services/sessionStore.js'
import BootSplash from './components/BootSplash.jsx'

const dateLabel = (date) => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function Brand({ onClick }) {
  return <button className="brand-lockup" onClick={onClick} aria-label="Virtual Mall Studio home"><span className="brand-mark"><span /></span><span className="brand-name">VIRTUAL MALL <b>STUDIO</b></span></button>
}

function Avatar({ initials = 'YO', tone = 'olive' }) {
  return <span className={`avatar avatar-${tone}`}>{initials}</span>
}

function TopNav({ page, setPage, onNew }) {
  return (
    <header className="topnav">
      <Brand onClick={() => setPage('home')} />
      <nav className="nav-links" aria-label="Main navigation">
        <button className={page === 'home' ? 'nav-active' : ''} onClick={() => setPage('home')}>Overview</button>
        <button className={page === 'dashboard' ? 'nav-active' : ''} onClick={() => setPage('dashboard')}>My projects</button>
        <button onClick={() => { setPage('home'); window.setTimeout(() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' }), 0) }}>How it works</button>
      </nav>
      <div className="nav-actions"><button className="nav-help" onClick={() => window.alert('Help documentation will be available as the editor grows.')}><CircleHelp size={16} /> Help center</button><Avatar /><span className="user-menu">You <ChevronDown size={14} /></span><button className="mobile-menu" onClick={() => setPage('dashboard')}><LayoutDashboard size={18} /></button></div>
    </header>
  )
}

function ProjectModal({ onClose, onCreate }) {
  const [name, setName] = useState('')
  const submit = (event) => {
    event.preventDefault()
    onCreate(name.trim() || 'My new mall')
  }
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="create-modal" onSubmit={submit}>
    <button className="modal-close" type="button" onClick={onClose}><X size={18} /></button>
    <span className="eyebrow"><Sparkles size={14} /> NEW WORKSPACE</span><h2>Start with a blank canvas.</h2><p>Give your mall a name. You can rename it or invite your team any time.</p>
    <label htmlFor="project-name">Project name</label><input id="project-name" autoFocus maxLength={54} placeholder="e.g. Northpoint flagship" value={name} onChange={(event) => setName(event.target.value)} />
    <div className="modal-note"><span className="status-dot" /> Saved locally on this device</div><button className="button button-primary modal-submit" type="submit">Create project <ArrowRight size={16} /></button>
  </form></div>
}

function HomePage({ projects, onCreate, onDashboard, onOpen }) {
  return <main className="home-page">
    <section className="hero-section">
      <div className="hero-copy"><span className="eyebrow"><span className="eyebrow-line" /> A NEW WAY TO SHAPE RETAIL</span><h1>Your store,<br />in <span>another dimension.</span></h1><p className="hero-description">A thoughtful space to design, visualize, and evolve the places people love to shop.</p>
        <div className="hero-buttons"><button className="button button-primary" onClick={onCreate}><Plus size={17} /> Create a project <ArrowUpRight size={15} /></button><button className="button button-secondary" onClick={onDashboard}><Grid2X2 size={16} /> Open a project</button></div>
        <div className="hero-proof"><div className="avatar-stack"><Avatar initials="AL" tone="cream" /><Avatar initials="MK" tone="rose" /><Avatar initials="JR" tone="blue" /></div><div><strong>Made for teams who think in spaces.</strong><span>From first sketch to final shelf.</span></div></div>
      </div>
      <div className="hero-visual">
        <div className="visual-topline"><span><span className="live-dot" /> LIVE MALL PREVIEW</span><span>01 — 03</span></div>
        <MallPreview />
        <div className="visual-card visual-card-left"><span className="mini-icon"><Store size={15} /></span><span><b>Atelier Market</b><small>East wing · 3 aisles</small></span><ArrowUpRight size={14} /></div>
        <div className="visual-card visual-card-right"><span className="mini-icon mini-icon-light"><Boxes size={15} /></span><span><b>Space, in context.</b><small>Explore every detail</small></span></div>
        <div className="visual-caption"><span>01</span><span>THE ATRIUM COLLECTION</span><span className="caption-line" /></div>
      </div>
    </section>
    <section className="metrics-strip"><div><span className="metric-number">01</span><span className="metric-label">One connected<br />retail universe</span></div><div><span className="metric-number">∞</span><span className="metric-label">Room to imagine<br />what’s next</span></div><div><span className="metric-number">24<span className="metric-small">/7</span></span><span className="metric-label">Your projects, right<br />where you left them</span></div><div className="metrics-quote">“The future of retail is not just seen.<br /><i>It’s experienced.</i>”</div></section>
    <section className="features-section" id="features">
      <div className="section-heading"><span className="eyebrow"><span className="eyebrow-line" /> A BETTER WAY TO BUILD</span><h2>From the big picture<br />to the little details.</h2><p>One calm, considered workspace for every part of your retail vision.</p></div>
      <div className="feature-grid">
        <article className="feature-card"><div className="feature-icon"><Eye size={18} /></div><span className="feature-index">01 / VISUALIZE</span><h3>Walk the space<br />before it exists.</h3><p>Explore a living 3D view of your mall, from the atrium to every aisle.</p><span className="feature-swatch swatch-visual"><span /><span /><span /></span></article>
        <article className="feature-card"><div className="feature-icon"><ShoppingBag size={18} /></div><span className="feature-index">02 / MERCHANDISE</span><h3>Every shelf has<br />a point of view.</h3><p>Shape product displays with the context and clarity they deserve.</p><span className="feature-aisle"><i /><i /><i /><i /></span></article>
        <article className="feature-card"><div className="feature-icon"><CalendarDays size={18} /></div><span className="feature-index">03 / PLAN AHEAD</span><h3>Design for what’s<br />around the corner.</h3><p>Plan seasonal changes and keep a clear history of every iteration.</p><div className="feature-calendar"><span>OCT</span><b>18</b><small>HOLIDAY EDIT</small><span className="calendar-dot" /></div></article>
      </div>
    </section>
    <section className="bottom-cta"><div><span className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT GREAT SPACE STARTS HERE</span><h2>See what you can make.</h2></div><button className="button button-primary" onClick={projects.length ? onDashboard : onCreate}>{projects.length ? 'Explore your projects' : 'Create your first project'} <ArrowRight size={16} /></button></section>
    <footer className="site-footer"><Brand onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} /><span>© 2025 Virtual Mall Studio</span><span>Thoughtfully designed for what’s next.</span></footer>
  </main>
}

function RenameProjectModal({ project, onClose, onSave }) {
  const [name, setName] = useState(project.name)
  const submit = (event) => {
    event.preventDefault()
    if (name.trim()) onSave(name.trim())
  }
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="create-modal" onSubmit={submit}>
    <button className="modal-close" type="button" onClick={onClose}><X size={18} /></button>
    <span className="eyebrow"><Settings2 size={13} /> PROJECT SETTINGS</span><h2>Make it yours.</h2><p>Update the name of this mall environment.</p>
    <label htmlFor="rename-project">Project name</label><input id="rename-project" autoFocus maxLength={54} value={name} onChange={(event) => setName(event.target.value)} />
    <button className="button button-primary modal-submit" type="submit">Save settings <Check size={15} /></button>
  </form></div>
}

function ProjectCard({ project, onOpen, onDelete, onRename }) {
  const [menuOpen, setMenuOpen] = useState(false)
  return <article className="project-card">
    <button className="project-thumb" onClick={() => onOpen(project)} aria-label={`Open ${project.name}`}><MallPreview className="thumb-preview" /><span className="thumb-open"><ArrowUpRight size={17} /></span><span className="project-type"><span className="live-dot" /> MALL ENVIRONMENT</span></button>
    <div className="project-card-content"><div className="project-card-heading"><div><h3>{project.name}</h3><span>Updated {dateLabel(project.updatedAt)}</span></div><div className="project-menu-wrap"><button className="icon-button" aria-label="Project options" onClick={() => setMenuOpen(!menuOpen)}><MoreHorizontal size={19} /></button>{menuOpen && <div className="project-menu"><button onClick={() => { setMenuOpen(false); onOpen(project) }}>Open project</button><button onClick={() => { setMenuOpen(false); onRename(project) }}>Project settings</button><button className="danger-text" onClick={() => onDelete(project)}>Delete project</button></div>}</div></div>
      <div className="project-card-footer"><div className="member-stack">{project.members?.slice(0, 3).map((member, index) => <Avatar key={member.id} initials={member.initials} tone={['olive', 'cream', 'rose'][index % 3]} />)}</div><span><Users size={14} /> {project.members?.length || 1} {project.members?.length === 1 ? 'member' : 'members'}</span><button className="text-link" onClick={() => onOpen(project)}>Open <ArrowRight size={14} /></button></div>
    </div>
  </article>
}

function Dashboard({ projects, onCreate, onOpen, onDelete, onRename }) {
  const [query, setQuery] = useState('')
  const [sortByName, setSortByName] = useState(false)
  const visible = projects
    .filter((project) => project.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => sortByName ? a.name.localeCompare(b.name) : new Date(b.updatedAt) - new Date(a.updatedAt))
  return <main className="dashboard-page">
    <div className="dashboard-top"><div><span className="eyebrow"><span className="eyebrow-line" /> YOUR WORKSPACE</span><h1>Good to see you again.</h1><p>Pick up where you left off, or give your next idea a place to grow.</p></div><button className="button button-primary" onClick={onCreate}><Plus size={17} /> New project</button></div>
    <div className="dashboard-toolbar"><div className="dashboard-tabs"><span className="active-project-tab"><Grid2X2 size={15} /> All projects <span>{projects.length}</span></span><span className="disabled-tab" title="Shared workspaces require an online backend"><Users size={15} /> Shared with me</span></div><label className="search-field"><Search size={16} /><input placeholder="Find a project..." value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label><button className="sort-button" onClick={() => setSortByName((current) => !current)}><Clock3 size={15} /> {sortByName ? 'Name A–Z' : 'Recently updated'} <ChevronDown size={14} /></button></div>
    {visible.length > 0 ? <div className="project-grid">{visible.map((project) => <ProjectCard key={project.id} project={project} onOpen={onOpen} onDelete={onDelete} onRename={onRename} />)}
      <button className="new-project-card" onClick={onCreate}><span className="new-project-icon"><Plus size={21} /></span><b>Create a new project</b><span>Start with a blank mall environment</span><ArrowRight size={16} className="new-card-arrow" /></button>
    </div> : <div className="empty-projects"><div className="empty-icon"><Grid2X2 size={20} /></div><h2>{query ? 'No projects found.' : 'Your next big idea starts here.'}</h2><p>{query ? 'Try another search term.' : 'Create a mall environment and make the space your own.'}</p>{!query && <button className="button button-primary" onClick={onCreate}><Plus size={16} /> Create your first project</button>}</div>}
    <div className="dashboard-footnote"><span><span className="status-dot" /> Local workspace</span><span>Your projects are saved in this browser. Shared collaboration is coming soon.</span><button onClick={() => window.alert('Invite links and shared editing will be available when an online workspace is connected.')}>About sharing <ArrowUpRight size={13} /></button></div>
  </main>
}

function Editor({ project, onBack, onUpdate }) {
  return <MallEditor project={project} onBack={onBack} onUpdate={onUpdate} />
}

const readSkipIntro = () => {
  try {
    return localStorage.getItem('vms.skipIntro') === 'true'
  } catch {
    return false
  }
}

export default function App() {
  const [projects, setProjects] = useState(loadProjects)
  const [session] = useState(() => loadSession())
  const [booting, setBooting] = useState(true)
  const skipIntro = useMemo(readSkipIntro, [])
  const [page, setPage] = useState(() => {
    if (session?.page === 'editor' && projects.length) return 'editor'
    if (session?.page === 'dashboard') return 'dashboard'
    if (session?.page === 'home' && !skipIntro) return 'home'
    return skipIntro && projects.length ? 'editor' : 'home'
  })
  const [activeProjectId, setActiveProjectId] = useState(() => {
    if (session?.activeProjectId && projects.some((project) => project.id === session.activeProjectId)) return session.activeProjectId
    return skipIntro ? projects[0]?.id || null : null
  })
  const closeSplash = useCallback(() => setBooting(false), [])
  useEffect(() => { saveSession({ page, activeProjectId }) }, [page, activeProjectId])
  const [showCreate, setShowCreate] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [renameTarget, setRenameTarget] = useState(null)
  useEffect(() => { saveProjects(projects) }, [projects])
  const activeProject = useMemo(() => projects.find((project) => project.id === activeProjectId), [projects, activeProjectId])
  const createProject = (name) => {
    const project = makeProject(name)
    setProjects((current) => [project, ...current])
    setShowCreate(false)
    setActiveProjectId(project.id)
    setPage('editor')
  }
  const updateProject = (updated) => setProjects((current) => current.map((project) => project.id === updated.id ? updated : project))
  const openProject = (project) => { setActiveProjectId(project.id); setPage('editor') }
  const enterMall = () => {
    const project = projects[0] || makeProject('My Virtual Mall')
    if (!projects.length) setProjects([project])
    setActiveProjectId(project.id)
    setPage('editor')
  }
  const renameProject = (name) => {
    updateProject({ ...renameTarget, name, updatedAt: new Date().toISOString() })
    setRenameTarget(null)
  }
  const backToDashboard = () => { setPage('dashboard'); setActiveProjectId(null) }
  const deleteProject = () => {
    if (!deleteTarget) return
    setProjects((current) => current.filter((project) => project.id !== deleteTarget.id))
    setDeleteTarget(null)
  }
  return <>
    {booting && <BootSplash onDone={closeSplash} />}
    {page === 'dashboard' && <TopNav page={page} setPage={setPage} onNew={() => setShowCreate(true)} />}
    {page === 'home' && <ScrollytellingLanding onEnterMall={enterMall} onOpenProjects={() => setPage('dashboard')} projectCount={projects.length} />}
    {page === 'dashboard' && <Dashboard projects={projects} onCreate={() => setShowCreate(true)} onOpen={openProject} onDelete={setDeleteTarget} onRename={setRenameTarget} />}
    {page === 'editor' && activeProject && <Editor project={activeProject} onBack={backToDashboard} onUpdate={updateProject} />}
    {page === 'editor' && !activeProject && <div className="empty-projects"><h2>Project not found.</h2><button className="button button-primary" onClick={backToDashboard}>Back to projects</button></div>}
    {showCreate && <ProjectModal onClose={() => setShowCreate(false)} onCreate={createProject} />}
    {renameTarget && <RenameProjectModal project={renameTarget} onClose={() => setRenameTarget(null)} onSave={renameProject} />}
    {deleteTarget && <div className="modal-backdrop"><div className="delete-modal"><button className="modal-close" onClick={() => setDeleteTarget(null)}><X size={18} /></button><span className="eyebrow">REMOVE PROJECT</span><h2>Delete “{deleteTarget.name}”?</h2><p>This permanently removes the project from this browser. This cannot be undone.</p><div className="delete-actions"><button className="button button-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="button button-danger" onClick={deleteProject}>Delete project</button></div></div></div>}
  </>
}
