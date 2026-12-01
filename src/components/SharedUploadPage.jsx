import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ImagePlus, KeyRound, Trash2, Upload, Users } from 'lucide-react'
import { SHELF_SLOT_COUNT } from '../features/scheduling/shelfSlots.js'
import {
  ACCEPTED_SHARED_TYPES,
  MAX_SHARED_IMAGE_BYTES,
  deleteSharedDisplay,
  fetchSharedDisplays,
  getShareAdminCode,
  getShareAuthor,
  setShareAdminCode,
  setShareAuthor,
  uploadSharedDisplay,
} from '../services/sharedUploads.js'

const REFRESH_INTERVAL_MS = 15_000

const localDateInputValue = () => {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

const formatDate = (date) => date
  ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  : ''

const shelfLabel = (shelf) => `Shelf ${String(shelf.shelfNumber).padStart(2, '0')} · Aisle ${String(shelf.aisleNumber).padStart(2, '0')}`

/* ---------------------------------------------------------------------------
 * The upload page that lives outside the 3D mall (/upload).
 *
 * It runs on any phone or laptop on the same network as the mall. The mall
 * publishes its shelf list to the local sharing server, so this page can offer
 * the real shelves without knowing anything about the hosting device.
 * ------------------------------------------------------------------------- */
export default function SharedUploadPage() {
  const [data, setData] = useState({ available: false, layout: null, images: [], error: '' })
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [shelfId, setShelfId] = useState('')
  const [slot, setSlot] = useState(0)
  const [startDate, setStartDate] = useState(localDateInputValue)
  const [endDate, setEndDate] = useState('')
  const [author, setAuthor] = useState(getShareAuthor)
  const [adminDraft, setAdminDraft] = useState(getShareAdminCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inputRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const next = await fetchSharedDisplays()
      setData({ available: true, layout: next?.layout || null, images: Array.isArray(next?.images) ? next.images : [], error: '' })
    } catch (loadError) {
      setData({ available: false, layout: null, images: [], error: loadError.message || 'Shared uploads are unavailable.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, REFRESH_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const shelves = data.layout?.shelves || []
  const groups = useMemo(() => {
    const map = new Map()
    for (const shelf of shelves) {
      const key = `${shelf.floorName}·${shelf.shopId}`
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: [shelf.floorName, shelf.shopName].filter(Boolean).join(' · ') || 'Mall',
          shelves: [],
        })
      }
      map.get(key).shelves.push(shelf)
    }
    return [...map.values()]
  }, [shelves])

  const selectedShelf = shelves.find((shelf) => shelf.id === shelfId) || null

  useEffect(() => {
    if (!shelfId && shelves.length) setShelfId(shelves[0].id)
  }, [shelfId, shelves])

  const takenSlots = useMemo(() => {
    const taken = new Set()
    for (const image of data.images) {
      if (image.shelfId !== shelfId) continue
      if (image.startDate > startDate) continue
      if (image.endDate && image.endDate < startDate) continue
      taken.add(Math.min(SHELF_SLOT_COUNT - 1, Math.max(0, Number(image.slot) || 0)))
    }
    return taken
  }, [data.images, shelfId, startDate])

  useEffect(() => {
    if (!takenSlots.has(slot)) return
    const free = Array.from({ length: SHELF_SLOT_COUNT }, (_, index) => index).find((index) => !takenSlots.has(index))
    if (free !== undefined) setSlot(free)
  }, [slot, takenSlots])

  const chooseFile = (event) => {
    const nextFile = event.target.files?.[0] || null
    event.target.value = ''
    setError('')
    setNotice('')
    if (!nextFile) return
    if (!ACCEPTED_SHARED_TYPES.includes(nextFile.type)) {
      setError('Choose a JPG, PNG, or WEBP image.')
      return
    }
    if (!nextFile.size || nextFile.size > MAX_SHARED_IMAGE_BYTES) {
      setError('Images must be smaller than 10 MB.')
      return
    }
    setFile(nextFile)
    setPreview(URL.createObjectURL(nextFile))
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setNotice('')
    if (!file) {
      setError('Choose a photo to upload.')
      return
    }
    if (!selectedShelf) {
      setError('Choose a shelf for this photo.')
      return
    }
    if (endDate && endDate < startDate) {
      setError('End date must be the same as or later than the start date.')
      return
    }
    setBusy(true)
    try {
      setShareAuthor(author)
      await uploadSharedDisplay({
        file,
        author,
        projectId: data.layout?.projectId || '',
        shopId: selectedShelf.shopId,
        shopName: selectedShelf.shopName,
        floorName: selectedShelf.floorName,
        aisleNumber: selectedShelf.aisleNumber,
        shelfId: selectedShelf.id,
        shelfNumber: selectedShelf.shelfNumber,
        slot,
        startDate,
        endDate,
      })
      setNotice(`“${file.name}” is on ${selectedShelf.shopName || 'the shelf'} · ${shelfLabel(selectedShelf)}. Everyone on this network sees it in the mall.`)
      setFile(null)
      setPreview('')
      if (inputRef.current) inputRef.current.value = ''
      await load()
    } catch (uploadError) {
      setError(uploadError.message || 'That photo could not be shared.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (image) => {
    if (!window.confirm(`Delete “${image.name}” for every device?`)) return
    setError('')
    setNotice('')
    try {
      await deleteSharedDisplay(image.id)
      setNotice('Photo deleted.')
      await load()
    } catch (deleteError) {
      setError(deleteError.message || 'That photo could not be deleted.')
    }
  }

  const saveAdminCode = async () => {
    setShareAdminCode(adminDraft)
    setError('')
    setNotice('')
    await load()
    setNotice(adminDraft.trim() ? 'Owner access saved on this device.' : 'Owner access cleared on this device.')
  }

  return <div className="shared-upload-page">
    <div className="shared-upload-shell">
      <header className="shared-upload-head">
        <div>
          <span className="eyebrow"><Users size={13} /> SHARE A SHELF PHOTO</span>
          <h1>{data.layout?.projectName || 'Virtual Mall Studio'}</h1>
          <p>Upload a photo from any device on this network. It appears on the shelf you choose, for everyone.</p>
        </div>
        <a className="shared-upload-back" href="/"><ArrowLeft size={15} /> Open the mall</a>
      </header>

      {!data.available && !loading && <div className="shared-upload-offline" role="alert">
        <b>The local sharing server is not running.</b>
        <span>{data.error}</span>
        <span>On the computer that hosts the mall, run <code>npm run dev -- --host</code> (or <code>npm run build</code> then <code>npm run share</code>), then open the network address it prints on this device.</span>
      </div>}

      <div className="shared-upload-grid">
        <form className="shared-upload-card" onSubmit={submit}>
          <span className="property-label">PHOTO</span>
          <label className={`shared-upload-drop${preview ? ' shared-upload-drop-filled' : ''}`}>
            {preview
              ? <img src={preview} alt="Chosen photo preview" />
              : <span><ImagePlus size={22} /><b>Choose a photo</b><small>JPG, PNG or WEBP · up to 10 MB</small></span>}
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={chooseFile} aria-label="Choose a photo for a shelf" disabled={busy} />
          </label>

          <div className="shared-upload-fields">
            <label><span>SHELF</span>
              <select value={shelfId} onChange={(event) => setShelfId(event.target.value)} disabled={busy || !groups.length} aria-label="Shelf">
                {groups.map((group) => <optgroup key={group.key} label={group.label}>
                  {group.shelves.map((shelf) => <option key={shelf.id} value={shelf.id}>{shelfLabel(shelf)}</option>)}
                </optgroup>)}
                {!groups.length && <option value="">No shelves published yet</option>}
              </select>
            </label>
            <label><span>VISIBLE FROM</span>
              <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required disabled={busy} aria-label="Visible from" />
            </label>
            <label><span>VISIBLE UNTIL <small>OPTIONAL</small></span>
              <input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} disabled={busy} aria-label="Visible until" />
            </label>
            <label><span>YOUR NAME</span>
              <input type="text" value={author} maxLength={40} placeholder="So others know who uploaded it" onChange={(event) => setAuthor(event.target.value)} disabled={busy} aria-label="Your name" />
            </label>
          </div>

          <div className="shared-upload-slots">
            <span className="property-label">SHELF PANEL <small>{SHELF_SLOT_COUNT} PANELS PER SHELF</small></span>
            <div className="shared-slot-grid" role="group" aria-label="Panel position on this shelf">
              {Array.from({ length: SHELF_SLOT_COUNT }, (_, index) => {
                const taken = takenSlots.has(index)
                return <button
                  key={index}
                  type="button"
                  className={`shared-slot${slot === index ? ' shared-slot-active' : ''}${taken ? ' shared-slot-taken' : ''}`}
                  aria-pressed={slot === index}
                  aria-label={`Panel ${index + 1}${taken ? ', already used on this date' : ''}`}
                  title={taken ? `Panel ${index + 1} already holds a photo on this date` : `Panel ${index + 1}`}
                  onClick={() => setSlot(index)}
                  disabled={busy}
                >{index + 1}</button>
              })}
            </div>
          </div>

          {error && <p className="schedule-error" role="alert">{error}</p>}
          {notice && <p className="shared-upload-notice" role="status"><Check size={13} /> {notice}</p>}

          <button className="button button-primary shared-upload-submit" type="submit" disabled={busy || !data.available}>
            <Upload size={15} /> {busy ? 'Sharing…' : 'Put it on the shelf'}
          </button>

          <details className="shared-upload-owner">
            <summary><KeyRound size={12} /> Owner access</summary>
            <p>Only the person who uploaded a photo can delete it. As the mall owner, enter the delete code printed in the sharing server's terminal to delete any photo.</p>
            <div>
              <input type="text" value={adminDraft} onChange={(event) => setAdminDraft(event.target.value)} placeholder="Owner delete code" aria-label="Owner delete code" />
              <button type="button" className="button button-secondary" onClick={saveAdminCode}>Save code</button>
            </div>
          </details>
        </form>

        <section className="shared-upload-card shared-upload-gallery-card">
          <div className="shared-upload-gallery-head">
            <span className="property-label">ON THE SHELVES <small>{data.images.length} SHARED</small></span>
            <button type="button" className="shared-upload-refresh" onClick={load} disabled={loading}>Refresh</button>
          </div>
          {loading && <p className="shared-upload-empty">Looking for shared photos…</p>}
          {!loading && !data.images.length && <p className="shared-upload-empty">Nothing shared yet. The first photo you upload appears here for everyone.</p>}
          <div className="shared-upload-gallery">
            {data.images.map((image) => <article className="shared-upload-item" key={image.id}>
              <img src={image.path} alt={image.name} loading="lazy" />
              <div>
                <b title={image.name}>{image.name}</b>
                <span>{image.shopName || 'Mall'}{image.shelfNumber ? ` · Shelf ${String(image.shelfNumber).padStart(2, '0')}` : ''}</span>
                <span>{formatDate(image.startDate)}{image.endDate ? ` — ${formatDate(image.endDate)}` : ''}</span>
                <em>BY {String(image.author || 'A VISITOR').toUpperCase()}</em>
              </div>
              {image.canDelete && <button type="button" className="shared-upload-delete" onClick={() => remove(image)} aria-label={`Delete ${image.name}`} title="Delete for every device"><Trash2 size={13} /></button>}
            </article>)}
          </div>
        </section>
      </div>
    </div>
  </div>
}
