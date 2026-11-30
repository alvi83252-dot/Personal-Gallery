import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'

/* ---------------------------------------------------------------------------
 * Reusable PBR material library.
 *
 * Every preset ships a full map set — base colour, tangent-space normal,
 * roughness, metalness and ambient occlusion — instead of a colour + bump pair.
 * The maps are generated once into offscreen canvases and cached, so adding a
 * new marble column costs a draw call, not a download. Resolution follows the
 * graphics tier, which is how "lower texture resolution" is implemented.
 *
 * `aoMap` consumes the second UV channel, so `applyUv1` copies the primaries'
 * UVs onto `uv1` before a mesh is given an AO-mapped material.
 * ------------------------------------------------------------------------- */

export const TEXTURE_RESOLUTION = { low: 128, medium: 256, high: 512 }
export const PHOTO_TEXTURE_RESOLUTION = { low: 256, medium: 512, high: 1024 }

const makeCanvas = (size, fill) => {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  if (fill) {
    context.fillStyle = fill
    context.fillRect(0, 0, size, size)
  }
  return { canvas, context }
}

const seededRandom = (seed) => {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

const vein = (context, size, random, color, width, alpha = 1) => {
  context.strokeStyle = color
  context.lineWidth = width
  context.globalAlpha = alpha
  context.beginPath()
  let x = random() * size
  let y = random() * size
  context.moveTo(x, y)
  for (let step = 0; step < 5; step += 1) {
    const nextX = x + (random() - 0.5) * size * 0.55
    const nextY = y + (random() - 0.35) * size * 0.42
    context.quadraticCurveTo(x + (random() - 0.5) * size * 0.2, y + (random() - 0.5) * size * 0.2, nextX, nextY)
    x = nextX
    y = nextY
  }
  context.stroke()
  context.globalAlpha = 1
}

/* Albedo, height, roughness and metalness painters. Each returns nothing; the
 * normal and AO maps are derived from the height map afterwards. */
const PAINTERS = {
  marble: {
    seed: 3,
    albedo: (context, size, random) => {
      const gradient = context.createLinearGradient(0, 0, size, size)
      gradient.addColorStop(0, '#f7f4ed')
      gradient.addColorStop(0.55, '#eee9df')
      gradient.addColorStop(1, '#e4ded2')
      context.fillStyle = gradient
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 22; index += 1) {
        vein(context, size, random, `rgba(96,104,112,${0.1 + random() * 0.22})`, 0.5 + random() * 2.4)
      }
      for (let index = 0; index < 5; index += 1) {
        vein(context, size, random, `rgba(188,164,124,${0.12 + random() * 0.16})`, 1 + random() * 3)
      }
    },
    height: (context, size, random) => {
      context.fillStyle = '#8c8c8c'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 22; index += 1) {
        vein(context, size, random, 'rgba(40,40,40,0.55)', 0.6 + random() * 2)
      }
      context.globalAlpha = 0.12
      for (let index = 0; index < 1400; index += 1) {
        context.fillStyle = random() > 0.5 ? '#ffffff' : '#000000'
        context.fillRect(random() * size, random() * size, 1.5, 1.5)
      }
      context.globalAlpha = 1
    },
    roughness: (context, size, random) => {
      context.fillStyle = '#5c5c5c'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 26; index += 1) {
        vein(context, size, random, 'rgba(150,150,150,0.5)', 1 + random() * 4)
      }
    },
    metalness: '#000000',
    roughnessValue: 0.32,
    metalnessValue: 0.04,
    clearcoat: 0.4,
    clearcoatRoughness: 0.18,
    normalScale: 0.35,
    aoIntensity: 0.45,
  },
  concrete: {
    seed: 13,
    albedo: (context, size, random) => {
      context.fillStyle = '#9b978d'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 5200; index += 1) {
        const tone = 118 + Math.floor(random() * 50)
        context.fillStyle = `rgba(${tone},${tone - 2},${tone - 8},${0.2 + random() * 0.5})`
        context.beginPath()
        context.arc(random() * size, random() * size, 0.6 + random() * 1.8, 0, Math.PI * 2)
        context.fill()
      }
      for (let index = 0; index < 60; index += 1) {
        context.fillStyle = `rgba(70,68,64,${0.08 + random() * 0.14})`
        context.beginPath()
        context.ellipse(random() * size, random() * size, 1 + random() * 4, 1 + random() * 3, random() * Math.PI, 0, Math.PI * 2)
        context.fill()
      }
    },
    height: (context, size, random) => {
      context.fillStyle = '#9a9a9a'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 3200; index += 1) {
        context.fillStyle = random() > 0.55 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)'
        context.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2)
      }
    },
    roughness: (context, size, random) => {
      context.fillStyle = '#d0d0d0'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 2400; index += 1) {
        context.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.3)' : 'rgba(90,90,90,0.3)'
        context.fillRect(random() * size, random() * size, 2, 2)
      }
    },
    metalness: '#000000',
    roughnessValue: 0.9,
    metalnessValue: 0,
    normalScale: 0.28,
    aoIntensity: 0.55,
  },
  plaster: {
    seed: 29,
    albedo: (context, size, random) => {
      const gradient = context.createLinearGradient(0, 0, 0, size)
      gradient.addColorStop(0, '#f0eade')
      gradient.addColorStop(0.55, '#ebe4d6')
      gradient.addColorStop(1, '#e3dbc9')
      context.fillStyle = gradient
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 1800; index += 1) {
        context.fillStyle = `rgba(120,108,88,${0.012 + random() * 0.03})`
        context.fillRect(random() * size, random() * size, 1.6, 1.6)
      }
    },
    height: (context, size, random) => {
      context.fillStyle = '#a8a8a8'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 4200; index += 1) {
        context.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)'
        context.fillRect(random() * size, random() * size, 1.4, 1.4)
      }
    },
    roughness: '#dcdcdc',
    metalness: '#000000',
    roughnessValue: 0.94,
    metalnessValue: 0,
    normalScale: 0.12,
    aoIntensity: 0.25,
  },
  wood: {
    seed: 41,
    albedo: (context, size, random) => {
      const gradient = context.createLinearGradient(0, 0, 0, size)
      gradient.addColorStop(0, '#b08b5c')
      gradient.addColorStop(0.5, '#a17a4d')
      gradient.addColorStop(1, '#b68f61')
      context.fillStyle = gradient
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 220; index += 1) {
        const x = random() * size
        context.strokeStyle = `rgba(92,62,32,${0.05 + random() * 0.16})`
        context.lineWidth = 0.5 + random() * 2.4
        context.beginPath()
        context.moveTo(x, 0)
        context.bezierCurveTo(x + (random() - 0.5) * 18, size * 0.33, x + (random() - 0.5) * 22, size * 0.66, x + (random() - 0.5) * 12, size)
        context.stroke()
      }
      for (let index = 0; index < 5; index += 1) {
        const x = random() * size
        const y = random() * size
        for (let radius = 2; radius < 14; radius += 2.5) {
          context.strokeStyle = `rgba(88,58,30,${Math.max(0, 0.2 - radius * 0.012)})`
          context.beginPath()
          context.ellipse(x, y, radius, radius * 1.8, 0.3, 0, Math.PI * 2)
          context.stroke()
        }
      }
    },
    height: (context, size, random) => {
      context.fillStyle = '#9c9c9c'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 200; index += 1) {
        const x = random() * size
        context.strokeStyle = `rgba(48,48,48,${0.15 + random() * 0.3})`
        context.lineWidth = 0.8 + random() * 1.6
        context.beginPath()
        context.moveTo(x, 0)
        context.bezierCurveTo(x + (random() - 0.5) * 16, size * 0.35, x + (random() - 0.5) * 20, size * 0.7, x + (random() - 0.5) * 12, size)
        context.stroke()
      }
    },
    roughness: '#a6a6a6',
    metalness: '#000000',
    roughnessValue: 0.56,
    metalnessValue: 0,
    normalScale: 0.32,
    aoIntensity: 0.4,
  },
  metal: {
    seed: 53,
    albedo: (context, size, random) => {
      context.fillStyle = '#b3b8bd'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 900; index += 1) {
        const y = random() * size
        context.strokeStyle = random() > 0.5 ? `rgba(255,255,255,${0.03 + random() * 0.12})` : `rgba(52,58,64,${0.03 + random() * 0.12})`
        context.lineWidth = 0.5 + random() * 1.1
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(size, y + (random() - 0.5) * 3)
        context.stroke()
      }
    },
    height: (context, size, random) => {
      context.fillStyle = '#909090'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 700; index += 1) {
        const y = random() * size
        context.strokeStyle = random() > 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.22)'
        context.lineWidth = 0.5 + random()
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(size, y + (random() - 0.5) * 2)
        context.stroke()
      }
    },
    roughness: (context, size, random) => {
      context.fillStyle = '#5e5e5e'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 600; index += 1) {
        const y = random() * size
        context.strokeStyle = random() > 0.45 ? 'rgba(150,150,150,0.4)' : 'rgba(30,30,30,0.3)'
        context.lineWidth = 0.6 + random() * 1.4
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(size, y)
        context.stroke()
      }
    },
    metalness: (context, size, random) => {
      context.fillStyle = '#dcdcdc'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 400; index += 1) {
        context.fillStyle = `rgba(120,120,120,${0.1 + random() * 0.2})`
        context.fillRect(0, random() * size, size, 1 + random() * 2)
      }
    },
    roughnessValue: 0.3,
    metalnessValue: 0.88,
    normalScale: 0.18,
    aoIntensity: 0.3,
  },
  tile: {
    seed: 61,
    grid: 4,
    albedo: (context, size, random) => {
      const cell = size / 4
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 4; column += 1) {
          const tone = 232 + Math.floor(random() * 12)
          context.fillStyle = `rgb(${tone},${tone - 3},${tone - 10})`
          context.fillRect(column * cell + 3, row * cell + 3, cell - 6, cell - 6)
          for (let index = 0; index < 32; index += 1) {
            context.fillStyle = `rgba(150,144,132,${0.02 + random() * 0.06})`
            context.fillRect(column * cell + random() * (cell - 8), row * cell + random() * (cell - 8), 1.6, 1.6)
          }
        }
      }
      context.strokeStyle = '#bdb6a8'
      context.lineWidth = 5
      for (let index = 0; index <= 4; index += 1) {
        context.beginPath()
        context.moveTo(index * cell, 0)
        context.lineTo(index * cell, size)
        context.moveTo(0, index * cell)
        context.lineTo(size, index * cell)
        context.stroke()
      }
    },
    height: (context, size, random) => {
      const cell = size / 4
      context.fillStyle = '#d8d8d8'
      context.fillRect(0, 0, size, size)
      context.strokeStyle = '#3a3a3a'
      context.lineWidth = 7
      for (let index = 0; index <= 4; index += 1) {
        context.beginPath()
        context.moveTo(index * cell, 0)
        context.lineTo(index * cell, size)
        context.moveTo(0, index * cell)
        context.lineTo(size, index * cell)
        context.stroke()
      }
      context.globalAlpha = 0.1
      for (let index = 0; index < 2600; index += 1) {
        context.fillStyle = random() > 0.5 ? '#ffffff' : '#000000'
        context.fillRect(random() * size, random() * size, 1.4, 1.4)
      }
      context.globalAlpha = 1
    },
    roughness: (context, size, random) => {
      const cell = size / 4
      context.fillStyle = '#787878'
      context.fillRect(0, 0, size, size)
      context.strokeStyle = '#e0e0e0'
      context.lineWidth = 8
      for (let index = 0; index <= 4; index += 1) {
        context.beginPath()
        context.moveTo(index * cell, 0)
        context.lineTo(index * cell, size)
        context.moveTo(0, index * cell)
        context.lineTo(size, index * cell)
        context.stroke()
      }
      for (let index = 0; index < 500; index += 1) {
        context.fillStyle = `rgba(140,140,140,${0.08 + random() * 0.12})`
        context.fillRect(random() * size, random() * size, 3, 3)
      }
    },
    metalness: '#0a0a0a',
    roughnessValue: 0.34,
    metalnessValue: 0.03,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
    normalScale: 0.5,
    aoIntensity: 0.5,
  },
  terrazzo: {
    seed: 71,
    albedo: (context, size, random) => {
      context.fillStyle = '#efeae0'
      context.fillRect(0, 0, size, size)
      const chips = ['#c9907c', '#8ca69a', '#d8c079', '#7e8ba0', '#b58fa8', '#6f7d6c', '#a9a294']
      for (let index = 0; index < 520; index += 1) {
        context.fillStyle = chips[Math.floor(random() * chips.length)]
        context.globalAlpha = 0.55 + random() * 0.4
        context.beginPath()
        context.ellipse(random() * size, random() * size, 1.5 + random() * 5, 1 + random() * 3.6, random() * Math.PI, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    },
    height: (context, size, random) => {
      context.fillStyle = '#a0a0a0'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < 500; index += 1) {
        context.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.24)'
        context.beginPath()
        context.arc(random() * size, random() * size, 1 + random() * 3, 0, Math.PI * 2)
        context.fill()
      }
    },
    roughness: '#909090',
    metalness: '#000000',
    roughnessValue: 0.5,
    metalnessValue: 0.02,
    clearcoat: 0.25,
    clearcoatRoughness: 0.24,
    normalScale: 0.2,
    aoIntensity: 0.3,
  },
}

export const MATERIAL_PRESETS = Object.fromEntries(Object.entries(PAINTERS).map(([id, painter]) => [id, {
  id,
  color: null,
  normalScale: painter.normalScale,
  aoIntensity: painter.aoIntensity,
}]))

MATERIAL_PRESETS.glass = {
  id: 'glass',
  label: 'Architectural glass',
  transparent: true,
  opacity: 0.16,
  roughness: 0.03,
  metalness: 0,
  ior: 1.5,
  clearcoat: 1,
  clearcoatRoughness: 0.03,
  envMapIntensity: 1.4,
}

export const SURFACE_PRESET_IDS = [...Object.keys(PAINTERS), 'glass']

/* ---------------------------------------------------------------------------
 * Map generation and caching
 * ------------------------------------------------------------------------- */
const mapCache = new Map()

function normalMapFromHeight(heightCanvas, strength) {
  const size = heightCanvas.width
  const source = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data
  const output = document.createElement('canvas')
  output.width = size
  output.height = size
  const context = output.getContext('2d')
  const image = context.createImageData(size, size)
  const heightAt = (x, y) => source[((((y + size) % size) * size) + ((x + size) % size)) * 4] / 255
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (heightAt(x - 1, y) - heightAt(x + 1, y)) * strength
      const dy = (heightAt(x, y - 1) - heightAt(x, y + 1)) * strength
      const length = Math.hypot(dx, dy, 1)
      const index = (y * size + x) * 4
      image.data[index] = ((dx / length) * 0.5 + 0.5) * 255
      image.data[index + 1] = ((dy / length) * 0.5 + 0.5) * 255
      image.data[index + 2] = ((1 / length) * 0.5 + 0.5) * 255
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return output
}

function aoMapFromHeight(heightCanvas) {
  const size = heightCanvas.width
  const source = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data
  const output = document.createElement('canvas')
  output.width = size
  output.height = size
  const context = output.getContext('2d')
  const image = context.createImageData(size, size)
  for (let index = 0; index < source.length; index += 4) {
    const value = Math.round(186 + (source[index] / 255) * 69)
    image.data[index] = value
    image.data[index + 1] = value
    image.data[index + 2] = value
    image.data[index + 3] = 255
  }
  context.putImageData(image, 0, 0)
  return output
}

const toTexture = (canvas, { srgb = false } = {}) => {
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  return texture
}

/* The full map set for a preset at one resolution. Cached forever; each entry
 * shares its canvas between every material that reuses the preset. */
export function getSurfaceMaps(presetId, size = TEXTURE_RESOLUTION.high) {
  const painter = PAINTERS[presetId]
  if (!painter) return null
  const key = `${presetId}:${size}`
  if (mapCache.has(key)) return mapCache.get(key)
  if (typeof document === 'undefined') return null

  const random = seededRandom(painter.seed)
  const albedo = makeCanvas(size, '#808080')
  const height = makeCanvas(size, '#808080')
  const roughness = makeCanvas(size, '#ffffff')
  const metalness = makeCanvas(size, '#000000')
  if (!albedo || !height || !roughness || !metalness) return null

  painter.albedo(albedo.context, size, random)
  painter.height(height.context, size, random)
  const roughnessCanvas = makeCanvas(size)
  if (typeof painter.roughness === 'function') painter.roughness(roughnessCanvas.context, size, random)
  else {
    roughnessCanvas.context.fillStyle = painter.roughness || '#ffffff'
    roughnessCanvas.context.fillRect(0, 0, size, size)
  }
  const metalnessCanvas = makeCanvas(size)
  if (typeof painter.metalness === 'function') painter.metalness(metalnessCanvas.context, size, random)
  else {
    metalnessCanvas.context.fillStyle = painter.metalness || '#000000'
    metalnessCanvas.context.fillRect(0, 0, size, size)
  }

  const maps = {
    map: toTexture(albedo.canvas, { srgb: true }),
    normalMap: toTexture(normalMapFromHeight(height.canvas, 2.6 * (painter.normalScale || 0.3) * 4)),
    roughnessMap: toTexture(roughnessCanvas.canvas),
    metalnessMap: toTexture(metalnessCanvas.canvas),
    aoMap: toTexture(aoMapFromHeight(height.canvas)),
  }
  maps.color = albedo.canvas
  maps.height = height.canvas
  mapCache.set(key, maps)
  return maps
}

const materialCache = new Map()

/* Clone the shared maps so one material can tile independently of another
 * without re-rasterising the canvases. */
const tiledMaps = (maps, repeatX, repeatY, anisotropy) => {
  const apply = (texture, isColor) => {
    const clone = texture.clone()
    clone.wrapS = RepeatWrapping
    clone.wrapT = RepeatWrapping
    clone.repeat.set(repeatX, repeatY)
    clone.anisotropy = anisotropy
    clone.colorSpace = isColor ? SRGBColorSpace : NoColorSpace
    clone.needsUpdate = true
    return clone
  }
  return {
    map: apply(maps.map, true),
    normalMap: apply(maps.normalMap, false),
    roughnessMap: apply(maps.roughnessMap, false),
    metalnessMap: apply(maps.metalnessMap, false),
    aoMap: apply(maps.aoMap, false),
  }
}

/* Preset material honouring the graphics tier's texture resolution. */
export function getSurfaceMaterial(presetId, {
  quality = 'high',
  repeatX = 1,
  repeatY = 1,
  color = null,
  roughness = null,
  metalness = null,
} = {}) {
  const preset = MATERIAL_PRESETS[presetId]
  if (!preset) return getSurfaceMaterial('plaster', { quality, repeatX, repeatY })
  if (presetId === 'glass') {
    if (!materialCache.has('glass')) {
      materialCache.set('glass', new MeshPhysicalMaterial({
        color: '#cfe3e5',
        transparent: true,
        opacity: preset.opacity,
        roughness: preset.roughness,
        metalness: 0,
        ior: preset.ior,
        clearcoat: preset.clearcoat,
        clearcoatRoughness: preset.clearcoatRoughness,
        envMapIntensity: preset.envMapIntensity,
        side: 2,
        depthWrite: false,
      }))
    }
    return materialCache.get('glass')
  }
  const size = TEXTURE_RESOLUTION[quality] || TEXTURE_RESOLUTION.high
  const anisotropy = quality === 'low' ? 1 : quality === 'medium' ? 2 : 4
  const key = `${presetId}:${size}:${repeatX}:${repeatY}:${color || ''}:${roughness ?? ''}:${metalness ?? ''}`
  const cached = materialCache.get(key)
  if (cached) return cached
  const maps = getSurfaceMaps(presetId, size)
  const painter = PAINTERS[presetId]
  const material = maps ? new MeshPhysicalMaterial({
    ...tiledMaps(maps, repeatX, repeatY, anisotropy),
    color: color || '#ffffff',
    roughness: roughness ?? painter.roughnessValue,
    metalness: metalness ?? painter.metalnessValue,
    normalScale: { x: painter.normalScale, y: painter.normalScale },
    aoMapIntensity: painter.aoIntensity,
    clearcoat: painter.clearcoat || 0,
    clearcoatRoughness: painter.clearcoatRoughness || 0.3,
    envMapIntensity: quality === 'low' ? 0.6 : 1,
  }) : new MeshStandardMaterial({
    color: color || '#cfc7b8',
    roughness: roughness ?? 0.8,
    metalness: metalness ?? 0,
  })
  material.name = `surface-${presetId}`
  materialCache.set(key, material)
  return material
}

/* AO maps read the second UV set. Geometry is generated per-mesh here rather
 * than in JSX, so copying the attribute once is enough. */
export function applyUv1(geometry) {
  if (!geometry) return geometry
  if (!geometry.attributes.uv1 && geometry.attributes.uv) {
    geometry.setAttribute('uv1', geometry.attributes.uv.clone())
  }
  geometry.computeBoundingSphere()
  return geometry
}

/* Loads a texture from disk and downsamples it to the tier's budget. The
 * `image` is drawn into a canvas at `maxSize`, which both reduces memory and
 * gives the GPU a power-of-two source for mipmaps. Cached by url + size. */
const scaledTextureCache = new Map()

export function downscaleTexture(source, maxSize = 512, { srgb = true } = {}) {
  const image = source?.image
  if (!image || typeof document === 'undefined') return source
  const width = image.width || maxSize
  const height = image.height || maxSize
  const size = Math.min(maxSize, Math.max(width, height))
  const scale = size / Math.max(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (!context) return source
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = source.wrapS
  texture.wrapT = source.wrapT
  texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  texture.anisotropy = source.anisotropy
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

export function getScaledTexture(url, loadedTexture, quality = 'high', { srgb = true } = {}) {
  const size = PHOTO_TEXTURE_RESOLUTION[quality] || PHOTO_TEXTURE_RESOLUTION.high
  const key = `${url}:${size}:${srgb ? 'srgb' : 'linear'}`
  if (!scaledTextureCache.has(key)) {
    scaledTextureCache.set(key, downscaleTexture(loadedTexture, size, { srgb }))
  }
  return scaledTextureCache.get(key)
}

export function disposeSurfaceMaterials() {
  materialCache.forEach((material) => material.dispose())
  materialCache.clear()
}
