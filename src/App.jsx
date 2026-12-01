import { useCallback, useEffect, useMemo, useState } from 'react'
import ScrollytellingLanding from './components/ScrollytellingLanding.jsx'
import MallEditor from './three/MallEditor.jsx'
import SharedUploadPage from './components/SharedUploadPage.jsx'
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

/* /upload is the photo page for other devices on the network: it never loads
 * the 3D mall, only the local sharing server's shelf list and gallery. */
const isSharedUploadPage = () => {
  try {
    if (/(^|\/)upload\/?$/i.test(window.location.pathname)) return true
    return new URLSearchParams(window.location.search).get('upload') === '1'
  } catch {
    return false
  }
}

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
  const sharedUploadPage = useMemo(isSharedUploadPage, [])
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

  if (sharedUploadPage) return <SharedUploadPage />
  return <>
    {booting && <BootSplash onDone={closeSplash} />}
    {page === 'home' && <ScrollytellingLanding projectName={project.name} onEnterMall={enterWorkspace} />}
    {page === 'editor' && <MallEditor project={project} onBack={backToOverview} onUpdate={setProject} />}
  </>
}
