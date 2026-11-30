const DATABASE_NAME = 'virtual-mall-studio.background-audio'
const DATABASE_VERSION = 1
const STORE_NAME = 'tracks'
const TRACK_ID = 'background'
export const MAX_AUDIO_SIZE_BYTES = 25 * 1024 * 1024
const ACCEPTED_EXTENSIONS = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i

let databasePromise

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('This browser does not support persistent music storage.'))
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => database.close()
        resolve(database)
      }
      request.onerror = () => reject(request.error || new Error('Unable to open music storage.'))
      request.onblocked = () => reject(new Error('Music storage is blocked by another open studio tab.'))
    }).catch((error) => {
      databasePromise = undefined
      throw error
    })
  }
  return databasePromise
}

const isAudioFile = (file) => Boolean(file) && (
  (typeof file.type === 'string' && file.type.startsWith('audio/')) ||
  ACCEPTED_EXTENSIONS.test(file.name || '')
)

export async function saveBackgroundTrack(file) {
  if (!isAudioFile(file)) throw new Error('Choose an MP3, WAV, OGG, M4A or FLAC audio file.')
  if (!file.size) throw new Error('That audio file is empty.')
  if (file.size > MAX_AUDIO_SIZE_BYTES) throw new Error('Music must be smaller than 25 MB.')

  const record = {
    id: TRACK_ID,
    name: String(file.name || 'Background music').slice(0, 160),
    type: file.type || 'audio/mpeg',
    size: file.size,
    blob: file,
    createdAt: new Date().toISOString(),
  }
  const database = await openDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(record)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error || new Error('Unable to save the music track.'))
    transaction.onabort = () => reject(transaction.error || new Error('Saving the music track was aborted.'))
  })
  return record
}

export async function loadBackgroundTrack() {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(TRACK_ID)
    request.onsuccess = () => resolve(request.result || null)
    request.onerror = () => reject(request.error || new Error('Unable to read the saved music.'))
    transaction.onabort = () => reject(transaction.error || new Error('Reading the saved music was aborted.'))
  })
}

export async function clearBackgroundTrack() {
  try {
    const database = await openDatabase()
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).delete(TRACK_ID)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error || new Error('Unable to remove the saved music.'))
      transaction.onabort = () => reject(transaction.error || new Error('Removing the saved music was aborted.'))
    })
  } catch {
    // Removing a track that was never stored is already the desired state.
  }
}
