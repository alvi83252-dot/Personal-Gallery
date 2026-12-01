import { useCallback, useEffect, useMemo, useState } from 'react'
import ScrollytellingLanding from './components/ScrollytellingLanding.jsx'
import MallEditor from './three/MallEditor.jsx'
import { loadProjects, makeProject, saveProjects } from './services/projectStore.js'
import { loadSession, saveSession } from './services/sessionStore.js'
import BootSplash from './components/BootSplash.jsx'

/* ---------------------------------------------------------------------------
 * One studio, one workspace.
 *
 * There is no project picker: the saved mall is the workspace. Its shelves,
 * wallpapers, schedule, viewpoint and camera all live in the same record, so
 * the whole app opens exactly where it was left.
 * ------------------------------------------------------------------------- */

const readSkipIntro = () => {
  try {
    return localStorage.getItem('vms.skipIntro') === 'true'
  } catch {
    return false
  }
}

const newestFirst = (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)

export default function App() {
  const [session] = useState(() => loadSession())
  const [project, setProject] = useState(() => {
    const saved = loadProjects()
    if (!saved.length) return makeProject('My Virtual Mall')
    /* Keep whichever mall was open last; older saves simply age out. */
    return saved.find((item) => item.id === session?.activeProjectId) || saved.slice().sort(newestFirst)[0]
  })
  const [booting, setBooting] = useState(true)
  const skipIntro = useMemo(readSkipIntro, [])
  const [page, setPage] = useState(() => {
    /* "dashboard" was the old multi-project screen; it now opens the workspace. */
    if (session?.page === 'editor' || session?.page === 'dashboard') return 'editor'
    if (session?.page === 'home' && !skipIntro) return 'home'
    return skipIntro ? 'editor' : 'home'
  })

  const closeSplash = useCallback(() => setBooting(false), [])
  useEffect(() => { saveSession({ page, activeProjectId: project.id }) }, [page, project.id])
  useEffect(() => { saveProjects([project]) }, [project])

  const enterWorkspace = useCallback(() => setPage('editor'), [])
  const backToOverview = useCallback(() => setPage('home'), [])

  return <>
    {booting && <BootSplash onDone={closeSplash} />}
    {page === 'home' && <ScrollytellingLanding projectName={project.name} onEnterMall={enterWorkspace} />}
    {page === 'editor' && <MallEditor project={project} onBack={backToOverview} onUpdate={setProject} />}
  </>
}
