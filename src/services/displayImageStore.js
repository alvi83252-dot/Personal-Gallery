const DATABASE_NAME = 'virtual-mall-studio.display-images'
const DATABASE_VERSION = 1
const STORE_NAME = 'images'
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024
const MAX_TEXTURE_DIMENSION = 1280
// Anything above this is re-encoded so a phone photo never lands in shelf
// storage at full camera resolution.
const MAX_INLINE_BYTES = 1.5 * 1024 * 1024
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

let databasePromise

function openDatabase() {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('This browser does not support persistent image storage.'))
  }

  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' })
          store.createIndex('projectId', 'projectId', { unique: false })
        }
      }
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => database.close()
        resolve(database)
      }
      request.onerror = () => reject(request.error || new Error('Unable to open image storage.'))
      request.onblocked = () => reject(new Error('Image storage is blocked by another open tab. Close older studio tabs and try again.'))
    }).catch((error) => {
      databasePromise = undefined
      throw error
    })
  }

  return databasePromise
}

async function runTransaction(mode, action) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const store = transaction.objectStore(STORE_NAME)
    let result
    try {
      result = action(store)
    } catch (error) {
      transaction.abort()
      reject(error)
      return
    }
    transaction.oncomplete = () => resolve(result?.result)
    transaction.onerror = () => reject(transaction.error || new Error('Image storage transaction failed.'))
    transaction.onabort = () => reject(transaction.error || new Error('Image storage transaction was aborted.'))
  })
}

export async function saveDisplayImage(file, projectId) {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Choose a JPG, PNG, or WEBP image.')
  }
  if (file.size === 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Images must be smaller than 10 MB.')
  }

  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be decoded. Choose a valid JPG, PNG, or WEBP file.')
  }
  const { width, height } = bitmap
  bitmap.close()
  const scale = Math.min(1, MAX_TEXTURE_DIMENSION / Math.max(width, height))
  const storedWidth = Math.max(1, Math.round(width * scale))
  const storedHeight = Math.max(1, Math.round(height * scale))
  let blob = file
  if (scale < 1 || file.size > MAX_INLINE_BYTES) {
    const canvas = document.createElement('canvas')
    canvas.width = storedWidth
    canvas.height = storedHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser could not prepare the image for display.')
    const resizedBitmap = await createImageBitmap(file)
    context.drawImage(resizedBitmap, 0, 0, storedWidth, storedHeight)
    resizedBitmap.close()
    blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result)
        else reject(new Error('This browser could not optimize the image for storage.'))
      }, file.type, 0.88)
    })
    if (blob.size > MAX_IMAGE_SIZE_BYTES) {
      throw new Error('The optimized image is still larger than 10 MB.')
    }
  }

  const image = {
    id: crypto.randomUUID(),
    projectId,
    name: file.name,
    type: file.type,
    size: blob.size,
    width: storedWidth,
    height: storedHeight,
    blob,
    createdAt: new Date().toISOString(),
  }
  await runTransaction('readwrite', (store) => store.add(image))
  return image
}

export async function listDisplayImages(projectId) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).index('projectId').getAll(projectId)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Unable to read display images.'))
    transaction.onabort = () => reject(transaction.error || new Error('Image storage read was aborted.'))
  })
}

export async function deleteDisplayImage(imageId) {
  await runTransaction('readwrite', (store) => store.delete(imageId))
}

/** Removes every stored image for a project, including images no schedule uses. */
export async function clearProjectDisplayImages(projectId) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.index('projectId').getAllKeys(projectId)
    request.onsuccess = () => {
      request.result.forEach((key) => store.delete(key))
    }
    request.onerror = () => reject(request.error || new Error('Unable to read saved display images.'))
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error || new Error('Unable to clear display images.'))
    transaction.onabort = () => reject(transaction.error || new Error('Clearing display images was aborted.'))
  })
}
