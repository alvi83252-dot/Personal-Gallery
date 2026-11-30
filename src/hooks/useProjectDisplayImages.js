import { useEffect, useState } from 'react'
import { listDisplayImages } from '../services/displayImageStore.js'

export default function useProjectDisplayImages(projectId) {
  const [images, setImages] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    const objectUrls = []
    setError('')
    setLoading(true)
    setImages([])
    listDisplayImages(projectId).then((records) => {
      if (!active) return
      const hydrated = records.map(({ blob, ...record }) => {
        const src = URL.createObjectURL(blob)
        objectUrls.push(src)
        return { ...record, src }
      })
      setImages(hydrated)
      setLoading(false)
    }).catch((storageError) => {
      if (active) {
        setError(storageError.message || 'Unable to load saved display images.')
        setLoading(false)
      }
    })
    return () => {
      active = false
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [projectId, refreshKey])

  return {
    images,
    error,
    loading,
    refresh: () => setRefreshKey((key) => key + 1),
  }
}
