/* ---------------------------------------------------------------------------
 * Local sharing for shelf photos.
 *
 * The studio is a static app: photos live in the browser that uploaded them.
 * This small zero-dependency server adds the one thing that needs a shared
 * place on disk — an upload endpoint and a shelf list — so a phone on the same
 * Wi-Fi can add a photo to a shelf and every other device on the network sees
 * it in the mall.
 *
 * It runs two ways:
 *   - inside the Vite dev server (vite.config.js), so `npm run dev -- --host`
 *     is enough;
 *   - on its own (`npm run share`), serving the built dist folder.
 *
 * Only the uploader's browser key (kept in that device's localStorage) or the
 * owner code can delete a photo.
 * ------------------------------------------------------------------------- */

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SHARE_API_PREFIX = '/api/share'
const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
export const DEFAULT_SHARE_DIR = join(PROJECT_ROOT, 'local-share')
const DIST_DIR = join(PROJECT_ROOT, 'dist')
const MAX_BODY_BYTES = 14 * 1024 * 1024
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_SHELF_COUNT = 4000
const ACCEPTED_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.hdr': 'image/vnd.radiance',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

const clean = (value, limit = 120) => String(value ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .trim()
  .slice(0, limit)

const hash = (value) => createHash('sha256').update(String(value ?? '')).digest()
const sameSecret = (a, b) => Boolean(a) && Boolean(b) && timingSafeEqual(hash(a), hash(b))

function sendJson(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

function readJsonBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        rejectBody(Object.assign(new Error('That upload is too large for the local sharing server.'), { status: 413 }))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        rejectBody(Object.assign(new Error('That upload could not be read.'), { status: 400 }))
      }
    })
    request.on('error', (error) => rejectBody(error))
  })
}

async function readJsonFile(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return fallback
  }
}

async function writeJsonFile(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

/** The owner code: SHARE_ADMIN_CODE when set, otherwise generated once on disk. */
export async function resolveAdminCode(adminCodePath = join(DEFAULT_SHARE_DIR, 'admin-code.txt')) {
  const fromEnv = clean(process.env.SHARE_ADMIN_CODE, 120)
  if (fromEnv) return fromEnv
  try {
    const saved = clean(await readFile(adminCodePath, 'utf8'), 120)
    if (saved) return saved
  } catch {
    // First run: the code below is written for next time.
  }
  const created = randomUUID().replace(/-/g, '').slice(0, 12)
  await mkdir(dirname(adminCodePath), { recursive: true })
  await writeFile(adminCodePath, `${created}\n`, 'utf8')
  return created
}

/**
 * Connect-style middleware for `/api/share` (Vite dev and preview servers).
 * Anything outside that prefix is passed straight through.
 */
export function createShareMiddleware({ dataDir = DEFAULT_SHARE_DIR } = {}) {
  const mediaDir = join(dataDir, 'media')
  const recordsPath = join(dataDir, 'records.json')
  const layoutPath = join(dataDir, 'layout.json')
  const adminPath = join(dataDir, 'admin-code.txt')

  let prepared
  let queue = Promise.resolve()
  /* Records are read-modify-written, so requests take turns instead of racing. */
  const serial = (task) => {
    const started = queue.then(task, task)
    queue = started.catch(() => {})
    return started
  }
  const ready = () => {
    if (!prepared) {
      prepared = mkdir(mediaDir, { recursive: true })
        .then(() => resolveAdminCode(adminPath))
        .then(() => undefined)
        .catch((error) => {
          prepared = undefined
          throw error
        })
    }
    return prepared
  }

  const publicRecord = (record, owner, isOwner) => ({
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    type: record.type,
    size: record.size,
    width: record.width,
    height: record.height,
    author: record.author,
    shopId: record.shopId,
    shopName: record.shopName,
    floorName: record.floorName,
    aisleNumber: record.aisleNumber,
    shelfId: record.shelfId,
    shelfNumber: record.shelfNumber,
    slot: record.slot,
    startDate: record.startDate,
    endDate: record.endDate,
    createdAt: record.createdAt,
    path: `${SHARE_API_PREFIX}/media/${record.fileName}`,
    canDelete: isOwner || Boolean(owner && record.owner && owner === record.owner),
  })

  const serveMedia = async (response, fileName) => {
    if (!/^[0-9a-f-]+\.(jpg|png|webp)$/i.test(fileName)) {
      sendJson(response, 404, { error: 'That photo is no longer shared.' })
      return
    }
    const filePath = join(mediaDir, fileName)
    let info
    try {
      info = await stat(filePath)
    } catch {
      sendJson(response, 404, { error: 'That photo is no longer shared.' })
      return
    }
    if (!info.isFile()) {
      sendJson(response, 404, { error: 'That photo is no longer shared.' })
      return
    }
    response.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'content-length': info.size,
      /* File names are UUIDs: a photo never changes once stored. */
      'cache-control': 'public, max-age=31536000, immutable',
    })
    createReadStream(filePath).on('error', () => response.destroy()).pipe(response)
  }

  return async function shareMiddleware(request, response, next) {
    const url = new URL(request.url || '/', 'http://localhost')
    const { pathname } = url
    if (!pathname.startsWith(SHARE_API_PREFIX)) {
      next()
      return
    }

    try {
      await ready()
      const owner = clean(request.headers['x-share-owner'], 80)
      const isOwner = sameSecret(request.headers['x-share-admin'], await resolveAdminCode(adminPath))

      if (pathname.startsWith(`${SHARE_API_PREFIX}/media/`)) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          sendJson(response, 405, { error: 'Method not allowed.' })
          return
        }
        await serveMedia(response, decodeURIComponent(pathname.slice(`${SHARE_API_PREFIX}/media/`.length)))
        return
      }

      if (pathname === `${SHARE_API_PREFIX}/layout`) {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: 'Method not allowed.' })
          return
        }
        const body = await readJsonBody(request)
        const layout = {
          projectId: clean(body.projectId, 80),
          projectName: clean(body.projectName, 120) || 'Virtual Mall',
          shelves: Array.isArray(body.shelves)
            ? body.shelves.slice(0, MAX_SHELF_COUNT).map((item) => ({
              id: clean(item?.id, 80),
              shopId: clean(item?.shopId, 80),
              shopName: clean(item?.shopName, 120),
              floorId: clean(item?.floorId, 80),
              floorName: clean(item?.floorName, 120),
              aisleNumber: Number(item?.aisleNumber) || 1,
              shelfNumber: Number(item?.shelfNumber) || 1,
            })).filter((item) => item.id)
            : [],
          updatedAt: new Date().toISOString(),
        }
        await writeJsonFile(layoutPath, layout)
        sendJson(response, 200, { available: true, layout })
        return
      }

      if (pathname === SHARE_API_PREFIX) {
        if (request.method === 'GET') {
          const [records, layout] = await Promise.all([
            readJsonFile(recordsPath, []),
            readJsonFile(layoutPath, null),
          ])
          sendJson(response, 200, {
            available: true,
            layout,
            images: (Array.isArray(records) ? records : [])
              .slice()
              .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
              .map((record) => publicRecord(record, owner, isOwner)),
          })
          return
        }

        if (request.method === 'POST') {
          const body = await readJsonBody(request)
          const uploader = clean(body.owner || owner, 80)
          if (!uploader) {
            sendJson(response, 400, { error: 'This upload could not be identified. Reload the page and try again.' })
            return
          }
          const type = clean(body.type, 40)
          const extension = ACCEPTED_TYPES[type]
          if (!extension) {
            sendJson(response, 400, { error: 'Choose a JPG, PNG, or WEBP image.' })
            return
          }
          const match = /^data:[^;]+;base64,(.+)$/s.exec(String(body.dataUrl || ''))
          const bytes = match ? Buffer.from(match[1], 'base64') : null
          if (!bytes || !bytes.length) {
            sendJson(response, 400, { error: 'Choose a JPG, PNG, or WEBP image.' })
            return
          }
          if (bytes.length > MAX_IMAGE_BYTES) {
            sendJson(response, 400, { error: 'Images must be smaller than 10 MB.' })
            return
          }
          const shelfId = clean(body.shelfId, 80)
          const startDate = clean(body.startDate, 10)
          const endDate = clean(body.endDate, 10)
          if (!shelfId) {
            sendJson(response, 400, { error: 'Choose a shelf for this photo.' })
            return
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
            sendJson(response, 400, { error: 'Choose the date this photo becomes visible.' })
            return
          }
          if (endDate && endDate < startDate) {
            sendJson(response, 400, { error: 'End date must be the same as or later than the start date.' })
            return
          }

          const id = randomUUID()
          const fileName = `${id}.${extension}`
          const filePath = join(mediaDir, fileName)
          await writeFile(filePath, bytes)
          const record = {
            id,
            fileName,
            projectId: clean(body.projectId, 80),
            name: clean(body.name, 160) || 'Shared photo',
            type,
            size: bytes.length,
            width: Math.max(1, Math.round(Number(body.width) || 1)),
            height: Math.max(1, Math.round(Number(body.height) || 1)),
            author: clean(body.author, 40) || 'A visitor',
            owner: uploader,
            shopId: clean(body.shopId, 80),
            shopName: clean(body.shopName, 120),
            floorName: clean(body.floorName, 120),
            aisleNumber: Number(body.aisleNumber) || 1,
            shelfId,
            shelfNumber: Number(body.shelfNumber) || 1,
            slot: Math.min(8, Math.max(0, Number(body.slot) || 0)),
            startDate,
            endDate,
            createdAt: new Date().toISOString(),
          }
          try {
            await serial(async () => {
              const records = await readJsonFile(recordsPath, [])
              const list = Array.isArray(records) ? records : []
              list.push(record)
              await writeJsonFile(recordsPath, list)
            })
          } catch (error) {
            await unlink(filePath).catch(() => {})
            throw error
          }
          sendJson(response, 201, { available: true, image: publicRecord(record, uploader, isOwner) })
          return
        }

        sendJson(response, 405, { error: 'Method not allowed.' })
        return
      }

      if (pathname.startsWith(`${SHARE_API_PREFIX}/`)) {
        if (request.method !== 'DELETE') {
          sendJson(response, 405, { error: 'Method not allowed.' })
          return
        }
        const id = decodeURIComponent(pathname.slice(SHARE_API_PREFIX.length + 1))
        await serial(async () => {
          const records = await readJsonFile(recordsPath, [])
          const list = Array.isArray(records) ? records : []
          const record = list.find((item) => item.id === id)
          if (!record) {
            throw Object.assign(new Error('That photo is no longer shared.'), { status: 404 })
          }
          /* Only the uploader, or the owner of the mall, may remove a photo. */
          if (!isOwner && !(owner && record.owner && owner === record.owner)) {
            throw Object.assign(new Error('Only the person who uploaded this photo — or the mall owner — can delete it.'), { status: 403 })
          }
          await writeJsonFile(recordsPath, list.filter((item) => item.id !== id))
          await unlink(join(mediaDir, record.fileName)).catch(() => {})
        })
        sendJson(response, 200, { available: true, deleted: id })
        return
      }

      sendJson(response, 404, { error: 'Not found.' })
    } catch (error) {
      if (response.headersSent) {
        response.destroy()
        return
      }
      sendJson(response, error?.status || 500, { error: error?.message || 'The local sharing server could not finish that request.' })
    }
  }
}

/** Serves the built app, for `npm run share`. Returns false when nothing matched. */
export async function serveStaticFile(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  const url = new URL(request.url || '/', 'http://localhost')
  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return false
  }
  if (pathname.endsWith('/')) pathname += 'index.html'
  const target = resolve(DIST_DIR, `.${pathname}`)
  if (target !== DIST_DIR && !target.startsWith(`${DIST_DIR}${sep}`)) return false

  let filePath = target
  try {
    const info = await stat(filePath)
    if (!info.isFile()) return false
  } catch {
    /* Single-page app: every unknown route falls back to index.html. */
    filePath = join(DIST_DIR, 'index.html')
    try {
      const info = await stat(filePath)
      if (!info.isFile()) return false
    } catch {
      return false
    }
  }

  const info = await stat(filePath)
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'content-length': info.size,
    'cache-control': extname(filePath) === '.html' ? 'no-store' : 'public, max-age=3600',
  })
  if (request.method === 'HEAD') {
    response.end()
    return true
  }
  createReadStream(filePath).on('error', () => response.destroy()).pipe(response)
  return true
}

function lanAddresses() {
  const addresses = []
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address)
    }
  }
  return addresses
}

async function startLocalShare() {
  const port = Number(process.env.PORT || 4173)
  const middleware = createShareMiddleware()
  const adminCode = await resolveAdminCode()

  const server = createServer((request, response) => {
    middleware(request, response, async () => {
      if ((request.url || '').startsWith('/api/')) {
        sendJson(response, 404, { error: 'Not found.' })
        return
      }
      try {
        if (await serveStaticFile(request, response)) return
      } catch (error) {
        if (!response.headersSent) {
          response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
          response.end('The shared mall could not be served.')
        }
        console.warn('Static file error:', error.message)
        return
      }
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Not found. Run "npm run build" first, then "npm run share" again.')
    })
  })

  server.listen(port, '0.0.0.0', () => {
    const hosts = lanAddresses()
    console.log('\n  Virtual Mall Studio — shared mall on this network\n')
    console.log(`  This device:   http://localhost:${port}/upload`)
    for (const address of hosts) console.log(`  Other devices: http://${address}:${port}/upload`)
    if (!hosts.length) console.log('  No network address found — connect to Wi-Fi to share with other devices.')
    console.log(`\n  Owner delete code: ${adminCode}`)
    console.log('  Enter it under “Owner access” on the upload page to delete any photo.')
    console.log('\n  Photos stay in local-share/ on this computer. Press Ctrl+C to stop.\n')
  })
}

const startedDirectly = process.argv[1]
  && resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()

if (startedDirectly) {
  startLocalShare().catch((error) => {
    console.error('The local sharing server could not start.', error)
    process.exitCode = 1
  })
}
