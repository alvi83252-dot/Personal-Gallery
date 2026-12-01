import { useCallback, useEffect, useMemo, useState } from 'react'
import { deleteSharedDisplay, fetchSharedDisplays } from '../services/sharedUploads.js'
import { getScheduleLocation } from '../features/scheduling/scheduleUtils.js'

const REFRESH_INTERVAL_MS = 15_000

/**
 * Photos uploaded to a shelf from another device (or the /upload page), ready
 * to render next to this browser's own schedules.
 *
 * They are read-only here: the record lives on the local sharing server, so
 * editing happens by re-uploading from the upload page, and deleting only works
 * for the uploader or the mall owner.
 */
export default function useSharedDisplays(project) {
  const [data, setData] = useState({ available: false, layout: null, images: [], error: '' })
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const next = await fetchSharedDisplays()
      /* Missing keys fall back so a stale server response can never crash the mall. */
      setData({
        available: true,
        layout: next?.layout || null,
        images: Array.isArray(next?.images) ? next.images : [],
        error: '',
      })
      setLoading(false)
    } catch (error) {
      setData({ available: false, layout: null, images: [], error: error.message || 'Shared uploads are unavailable.' })
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const tick = () => {
      if (!active) return
      if (document.visibilityState === 'hidden') return
      refresh()
    }
    refresh()
    const timer = window.setInterval(tick, REFRESH_INTERVAL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const shops = project.shops
  const projectId = project.id
  const derived = useMemo(() => {
    const schedules = []
    const images = []
    for (const record of data.images) {
      if (!record?.id) continue
      if (record.projectId && record.projectId !== projectId) continue
      /* A photo for a shelf this mall no longer has must not break the scene. */
      if (!getScheduleLocation({ shops }, record.shelfId)) continue
      schedules.push({
        id: `shared-${record.id}`,
        uploadId: record.id,
        shared: true,
        canDelete: Boolean(record.canDelete),
        author: record.author,
        shopId: record.shopId,
        shopName: record.shopName,
        aisleNumber: record.aisleNumber,
        shelfId: record.shelfId,
        shelfNumber: record.shelfNumber,
        slot: record.slot,
        startDate: record.startDate,
        endDate: record.endDate || '',
        imageId: `shared-${record.id}`,
        imageName: record.name,
        createdAt: record.createdAt,
        updatedAt: record.createdAt,
      })
      images.push({
        id: `shared-${record.id}`,
        name: record.name,
        src: record.path,
        width: record.width,
        height: record.height,
        shared: true,
      })
    }
    return { schedules, images }
  }, [data.images, projectId, shops])

  const remove = useCallback(async (uploadId) => {
    await deleteSharedDisplay(uploadId)
    await refresh()
  }, [refresh])

  return {
    available: data.available,
    error: data.error,
    layout: data.layout,
    loading,
    images: derived.images,
    schedules: derived.schedules,
    refresh,
    remove,
  }
}
