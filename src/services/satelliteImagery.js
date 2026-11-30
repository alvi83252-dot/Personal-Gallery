import { CanvasTexture, SRGBColorSpace } from 'three'
import { FINIS } from '../data/finis.js'

/* ---------------------------------------------------------------------------
 * Satellite ground for the outside view.
 *
 * Cesium ion hands out the Bing Maps key behind its World Imagery asset, and
 * Bing's tile servers send `Access-Control-Allow-Origin: *`, so a small grid of
 * real aerial tiles around Finiș can be stitched into one canvas texture.
 *
 * This is a client-side Cesium ion token: it can be rotated at cesium.com and
 * overridden with VITE_CESIUM_ION_TOKEN. If the network or the token fails, the
 * caller keeps its procedural meadow and nothing else changes.
 * ------------------------------------------------------------------------- */

const ION_TOKEN = import.meta.env?.VITE_CESIUM_ION_TOKEN
  || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6InhzWm5uZmQtbmdCZlJzQm0iLCJqdGkiOiJjYTM3YTA1YS01OGUxLTQyZTEtYTkxNC02ZTEyZDA2MmIwYTgiLCJpZCI6NTU5ODc1LCJzdWIiOiJhbHZpODMyNTItZG90IiwiaXNzIjoiaHR0cHM6Ly9hcGkuY2VzaXVtLmNvbSIsImF1ZCI6IkZJUlNUIiwiaWF0IjoxNzk2MDQxODI3fQ.tY7hez3i9SoxLtBM-AFHc_wykvYIl86NRM1fzf1lusI'

export const FINIS_IMAGERY_ATTRIBUTION = 'Imagery © Microsoft (Bing Maps) · Cesium ion · World Imagery'

const TILE_SIZE = 256
const WEB_MERCATOR_EQUATOR = 156543.03392

/** Slippy-map tile that contains a latitude/longitude at a zoom level. */
export function lonLatToTile(latitude, longitude, zoom) {
  const scale = 2 ** zoom
  const x = Math.floor((longitude + 180) / 360 * scale)
  const radians = latitude * Math.PI / 180
  const y = Math.floor((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2 * scale)
  return { x, y }
}

/** Bing's quadkey for a tile, built by interleaving the x and y bits. */
export function tileQuadKey(x, y, zoom) {
  let key = ''
  for (let level = zoom; level > 0; level -= 1) {
    const mask = 1 << (level - 1)
    let digit = 0
    if (x & mask) digit += 1
    if (y & mask) digit += 2
    key += digit
  }
  return key
}

/** Ground resolution of one tile pixel, in metres, at this latitude. */
export function metersPerPixel(latitude, zoom) {
  return WEB_MERCATOR_EQUATOR * Math.cos(latitude * Math.PI / 180) / 2 ** zoom
}

function decodeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Imagery tile failed to load: ${url}`))
    image.src = url
  })
}

function tileUrl(template, subdomains, x, y, zoom, index) {
  return template
    .replace('{subdomain}', subdomains[index % subdomains.length])
    .replace('{quadkey}', tileQuadKey(x, y, zoom))
    .replace('{culture}', '')
    .replace('{z}', String(zoom))
    .replace('{x}', String(x))
    .replace('{y}', String(y))
}

async function stitchedGrid({ zoom, grid, token, origin }) {
  const endpoint = await fetch(`https://api.cesium.com/v1/assets/2/endpoint?access_token=${encodeURIComponent(token)}`)
  if (!endpoint.ok) throw new Error('Cesium ion refused the World Imagery request.')
  const { options } = await endpoint.json()
  if (!options?.key) throw new Error('Cesium ion returned no Bing key.')

  const metadataResponse = await fetch(`https://dev.virtualearth.net/REST/v1/Imagery/Metadata/Aerial?key=${options.key}&uriScheme=https&include=ImageryProviders&atlTag=`)
  const metadata = await metadataResponse.json()
  const resource = metadata?.resourceSets?.[0]?.resources?.[0]
  if (!resource?.imageUrl) throw new Error('Bing Maps returned no aerial imagery.')
  const subdomains = resource.imageUrlSubdomains?.length ? resource.imageUrlSubdomains : ['t0']

  const center = lonLatToTile(origin.latitude, origin.longitude, zoom)
  const startX = center.x - Math.floor(grid / 2)
  const startY = center.y - Math.floor(grid / 2)
  const canvas = document.createElement('canvas')
  canvas.width = grid * TILE_SIZE
  canvas.height = grid * TILE_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('A 2D canvas is unavailable for the satellite ground.')

  const jobs = []
  for (let row = 0; row < grid; row += 1) {
    for (let column = 0; column < grid; column += 1) {
      const x = startX + column
      const y = startY + row
      const url = tileUrl(resource.imageUrl, subdomains, x, y, zoom, row * grid + column)
      jobs.push(decodeImage(url).then((image) => {
        context.drawImage(image, column * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE)
      }))
    }
  }
  await Promise.all(jobs)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return {
    texture,
    attribution: FINIS_IMAGERY_ATTRIBUTION,
    sizeMeters: grid * TILE_SIZE * metersPerPixel(origin.latitude, zoom),
    zoom,
    center: { latitude: origin.latitude, longitude: origin.longitude },
    quadkey: tileQuadKey(center.x, center.y, zoom),
  }
}

const cache = new Map()
const pending = new Map()

/**
 * A stitched aerial texture of Finiș. Resolves once; failures are retried on
 * the next call, and callers are expected to fall back to their own ground.
 */
export function loadFinisImagery({ zoom = 19, grid = 5, token = ION_TOKEN, origin = FINIS } = {}) {
  const key = `${origin.latitude}:${origin.longitude}:${zoom}:${grid}`
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  if (pending.has(key)) return pending.get(key)
  const promise = stitchedGrid({ zoom, grid, token, origin })
    .then((result) => {
      cache.set(key, result)
      return result
    })
    .finally(() => pending.delete(key))
  pending.set(key, promise)
  return promise
}
