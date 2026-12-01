/* ---------------------------------------------------------------------------
 * Shelf photos shared between devices.
 *
 * A photo uploaded here is stored by the local sharing server (server/
 * localShareServer.mjs) instead of this browser's IndexedDB, so a phone that
 * adds a photo to a shelf shows up in the mall on every other device on the
 * same network.
 *
 * Each browser keeps a private owner key in localStorage. The server stores it
 * with the upload and only accepts a delete from that key, or from the owner
 * code (shown in the server's terminal). The key never leaves this device
 * except to prove ownership to that local server.
 * ------------------------------------------------------------------------- */

const SHARE_API = '/api/share'
const OWNER_STORAGE_KEY = 'vms.share.owner'
const AUTHOR_STORAGE_KEY = 'vms.share.author'
const ADMIN_STORAGE_KEY = 'vms.share.admin'

export const MAX_SHARED_IMAGE_BYTES = 10 * 1024 * 1024
export const ACCEPTED_SHARED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SHARED_DIMENSION = 1280

function readSetting(key) {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeSetting(key, value) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // Private browsing can block storage; the upload still works for this visit.
  }
}

/** This browser's private upload identity. */
export function getShareOwner() {
  let owner = readSetting(OWNER_STORAGE_KEY)
  if (!owner) {
    owner = crypto.randomUUID()
    writeSetting(OWNER_STORAGE_KEY, owner)
  }
  return owner
}

export const getShareAuthor = () => readSetting(AUTHOR_STORAGE_KEY)
export const setShareAuthor = (name) => writeSetting(AUTHOR_STORAGE_KEY, String(name || '').trim().slice(0, 40))
export const getShareAdminCode = () => readSetting(ADMIN_STORAGE_KEY)
export const setShareAdminCode = (code) => writeSetting(ADMIN_STORAGE_KEY, String(code || '').trim().slice(0, 120))

const shareHeaders = () => ({
  'x-share-owner': getShareOwner(),
  'x-share-admin': getShareAdminCode(),
})

async function readResponse(response) {
  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    throw new Error(body?.error || 'The local sharing server could not finish that request.')
  }
  return body || {}
}

const unavailable = () => new Error('The local sharing server is not running on this network. Start the mall with "npm run dev -- --host" or "npm run share" on the computer that hosts it.')

/** Everything shared so far, plus the shelf list the mall published. */
export async function fetchSharedDisplays() {
  let response
  try {
    response = await fetch(SHARE_API, { headers: shareHeaders(), cache: 'no-store' })
  } catch {
    throw unavailable()
  }
  const body = await readResponse(response)
  /* A static deployment answers any path with index.html, so only a real
     sharing server may claim the feature is on. */
  if (body?.available !== true) throw unavailable()
  return body
}

/** Publish the mall's shelves so the upload page can offer real shelf names. */
export async function publishSharedLayout(project) {
  const floors = project.floors?.length ? project.floors : [{ id: 'floor-1', name: 'Ground floor' }]
  const shelves = (project.shops || []).flatMap((shop) => (shop.aisles || []).flatMap((aisle) => (aisle.shelves || []).map((shelf) => ({
    id: shelf.id,
    shopId: shop.id,
    shopName: shop.name,
    floorId: shop.floorId,
    floorName: floors.find((floor) => floor.id === shop.floorId)?.name || '',
    aisleNumber: aisle.number,
    shelfNumber: shelf.number,
  }))))
  try {
    const response = await fetch(`${SHARE_API}/layout`, {
      method: 'POST',
      headers: { ...shareHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: project.id, projectName: project.name, shelves }),
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Re-encode the photo the same way the in-mall upload does before sharing it,
 * so a phone snapshot never reaches the shelf at camera resolution.
 */
export async function prepareSharedImage(file) {
  if (!ACCEPTED_SHARED_TYPES.includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WEBP image.')
  }
  if (!file.size || file.size > MAX_SHARED_IMAGE_BYTES) {
    throw new Error('Images must be smaller than 10 MB.')
  }
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be decoded. Choose a valid JPG, PNG, or WEBP file.')
  }
  const scale = Math.min(1, MAX_SHARED_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('This browser could not prepare the image for the shelf.')
  }
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.86),
    width,
    height,
    type: 'image/jpeg',
    name: `${file.name.replace(/\.(jpe?g|png|webp)$/i, '')}.jpg`,
  }
}

export async function uploadSharedDisplay({ file, author, projectId, ...meta }) {
  const prepared = await prepareSharedImage(file)
  const base64 = prepared.dataUrl.slice(prepared.dataUrl.indexOf(',') + 1)
  let response
  try {
    response = await fetch(SHARE_API, {
      method: 'POST',
      headers: { ...shareHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify({
        ...meta,
        projectId,
        owner: getShareOwner(),
        author: String(author || '').trim(),
        name: prepared.name,
        type: prepared.type,
        width: prepared.width,
        height: prepared.height,
        size: Math.round(base64.length * 0.75),
        dataUrl: prepared.dataUrl,
      }),
    })
  } catch {
    throw unavailable()
  }
  const body = await readResponse(response)
  if (!body?.image) throw new Error('The local sharing server did not accept that photo.')
  return body.image
}

export async function deleteSharedDisplay(imageId) {
  let response
  try {
    response = await fetch(`${SHARE_API}/${encodeURIComponent(imageId)}`, {
      method: 'DELETE',
      headers: shareHeaders(),
    })
  } catch {
    throw unavailable()
  }
  return readResponse(response)
}
