import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'

const makeRandom = (seed) => {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

const linear = (context, size, stops) => {
  const gradient = context.createLinearGradient(0, 0, 0, size)
  stops.forEach(([stop, color]) => gradient.addColorStop(stop, color))
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
}

const glow = (context, size, x, y, radius, color) => {
  const gradient = context.createRadialGradient(size * x, size * y, 0, size * x, size * y, size * radius)
  gradient.addColorStop(0, `${color}bb`)
  gradient.addColorStop(1, `${color}00`)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
}

/* Every finish is painted in code, so a new wallpaper costs nothing to ship
 * and nothing to download. 512px tiles are plenty for a 3m wall panel. */
export const WALLPAPERS = [
  {
    id: 'plaster',
    name: 'Warm plaster',
    swatch: '#e8dccb',
    roughness: 0.94,
    paint: (context, size) => {
      linear(context, size, [[0, '#ece1cf'], [0.55, '#e8dccb'], [1, '#e2d4c1']])
      const random = makeRandom(11)
      for (let index = 0; index < 900; index += 1) {
        context.fillStyle = `rgba(120,104,84,${0.015 + random() * 0.03})`
        context.fillRect(random() * size, random() * size, 1.4, 1.4)
      }
    },
  },
  {
    id: 'galaxy',
    name: 'Galaxy sunset',
    swatch: 'linear-gradient(160deg,#0b0724,#4c1a5e 45%,#c4494c 72%,#f7ab63)',
    roughness: 0.72,
    paint: (context, size) => {
      linear(context, size, [[0, '#0a0620'], [0.38, '#2b1046'], [0.62, '#6c2467'], [0.82, '#d6533f'], [1, '#f4a45f']])
      glow(context, size, 0.74, 0.24, 0.34, '#3d74d8')
      glow(context, size, 0.24, 0.36, 0.3, '#8d4bd8')
      glow(context, size, 0.5, 0.84, 0.32, '#ffb066')
      const random = makeRandom(7)
      for (let index = 0; index < 240; index += 1) {
        const radius = 0.3 + random() * 1.5
        context.globalAlpha = 0.2 + random() * 0.75
        context.fillStyle = random() > 0.86 ? '#ffe6bd' : '#ffffff'
        context.beginPath()
        context.arc(random() * size, random() * size * 0.62, radius, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
      context.strokeStyle = 'rgba(255,225,190,0.16)'
      context.lineWidth = 2
      for (let index = 0; index < 4; index += 1) {
        context.beginPath()
        context.moveTo(0, size * (0.48 + index * 0.1))
        context.bezierCurveTo(size * 0.35, size * (0.44 + index * 0.1), size * 0.62, size * (0.56 + index * 0.1), size, size * (0.5 + index * 0.1))
        context.stroke()
      }
    },
  },
  {
    id: 'aurora',
    name: 'Aurora night',
    swatch: 'linear-gradient(150deg,#04121f,#0f4a52 50%,#57d6a9)',
    roughness: 0.78,
    paint: (context, size) => {
      linear(context, size, [[0, '#050e18'], [0.6, '#0b2b33'], [1, '#12474a']])
      const bands = [
        ['#3ef0b0', 0.36, 0.06],
        ['#5bc8f5', 0.46, 0.05],
        ['#9b7df7', 0.56, 0.04],
      ]
      bands.forEach(([color, start, amplitude], band) => {
        context.strokeStyle = `${color}99`
        context.shadowColor = color
        context.shadowBlur = 26
        context.lineWidth = size * 0.055
        for (let layer = 0; layer < 2; layer += 1) {
          context.beginPath()
          for (let step = 0; step <= 48; step += 1) {
            const x = (step / 48) * size
            const y = size * start + Math.sin((step / 48) * Math.PI * 2 + band * 1.4) * size * (amplitude + layer * 0.02) + layer * size * 0.035
            if (step === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          }
          context.stroke()
        }
      })
      context.shadowBlur = 0
      const random = makeRandom(31)
      for (let index = 0; index < 140; index += 1) {
        context.globalAlpha = 0.15 + random() * 0.6
        context.fillStyle = '#ffffff'
        context.fillRect(random() * size, random() * size * 0.5, 1.2, 1.2)
      }
      context.globalAlpha = 1
    },
  },
  {
    id: 'marble',
    name: 'Carrara marble',
    swatch: 'linear-gradient(135deg,#f7f4ee,#e2ddd4 55%,#cfc9bf)',
    roughness: 0.4,
    paint: (context, size) => {
      linear(context, size, [[0, '#f8f5ef'], [0.5, '#efeae2'], [1, '#e3ddd3']])
      const random = makeRandom(3)
      for (let index = 0; index < 26; index += 1) {
        context.strokeStyle = `rgba(108,110,118,${0.06 + random() * 0.16})`
        context.lineWidth = 0.6 + random() * 2.6
        context.beginPath()
        let x = random() * size
        let y = random() * size
        context.moveTo(x, y)
        for (let step = 0; step < 5; step += 1) {
          const nextX = x + (random() - 0.5) * size * 0.5
          const nextY = y + (random() - 0.4) * size * 0.36
          context.quadraticCurveTo(x + (random() - 0.5) * size * 0.2, y + (random() - 0.5) * size * 0.2, nextX, nextY)
          x = nextX
          y = nextY
        }
        context.stroke()
      }
      glow(context, size, 0.2, 0.2, 0.4, '#ffffff')
    },
  },
  {
    id: 'terrazzo',
    name: 'Terrazzo confetti',
    swatch: 'linear-gradient(135deg,#f3ede3,#e7e2d8)',
    roughness: 0.55,
    paint: (context, size) => {
      context.fillStyle = '#f3eee5'
      context.fillRect(0, 0, size, size)
      const random = makeRandom(19)
      const colors = ['#c98f7d', '#8fa79a', '#d9c07a', '#7c8ba0', '#b58fa8', '#6f7d6c']
      for (let index = 0; index < 300; index += 1) {
        context.fillStyle = colors[Math.floor(random() * colors.length)]
        context.globalAlpha = 0.55 + random() * 0.45
        context.beginPath()
        context.ellipse(random() * size, random() * size, 2 + random() * 6, 1.5 + random() * 4.5, random() * Math.PI, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    },
  },
  {
    id: 'brick',
    name: 'Loft brick',
    swatch: 'linear-gradient(140deg,#a2624f,#8c4f40)',
    roughness: 0.9,
    paint: (context, size) => {
      context.fillStyle = '#d8cdbd'
      context.fillRect(0, 0, size, size)
      const random = makeRandom(23)
      const rows = 8
      const brickHeight = size / rows
      for (let row = 0; row < rows; row += 1) {
        const offset = row % 2 ? -size / 8 : 0
        for (let column = -1; column < 4; column += 1) {
          const x = offset + column * (size / 4) + 3
          const y = row * brickHeight + 3
          const shade = 150 + Math.floor(random() * 45)
          context.fillStyle = `rgb(${shade + 14},${Math.floor(shade * 0.58)},${Math.floor(shade * 0.46)})`
          context.fillRect(x, y, size / 4 - 6, brickHeight - 6)
          context.fillStyle = `rgba(60,32,24,${0.05 + random() * 0.09})`
          context.fillRect(x, y + brickHeight - 10, size / 4 - 6, 4)
        }
      }
    },
  },
  {
    id: 'tropical',
    name: 'Tropical leaf',
    swatch: 'linear-gradient(150deg,#0f3826,#2e6b45 55%,#7fb271)',
    roughness: 0.82,
    paint: (context, size) => {
      linear(context, size, [[0, '#0d3122'], [0.6, '#275b3b'], [1, '#3f7a4b']])
      const random = makeRandom(13)
      for (let index = 0; index < 16; index += 1) {
        const x = random() * size
        const y = random() * size
        const length = size * (0.16 + random() * 0.2)
        context.save()
        context.translate(x, y)
        context.rotate(random() * Math.PI * 2)
        context.fillStyle = random() > 0.5 ? 'rgba(126,178,113,0.5)' : 'rgba(66,124,86,0.55)'
        context.beginPath()
        context.ellipse(0, 0, length, length * 0.3, 0, 0, Math.PI * 2)
        context.fill()
        context.strokeStyle = 'rgba(220,242,205,0.22)'
        context.lineWidth = 1.6
        context.beginPath()
        context.moveTo(-length, 0)
        context.lineTo(length, 0)
        context.stroke()
        context.restore()
      }
    },
  },
  {
    id: 'neon',
    name: 'Neon grid',
    swatch: 'linear-gradient(150deg,#0a0618,#3a0f52 55%,#0d4d63)',
    roughness: 0.5,
    paint: (context, size) => {
      context.fillStyle = '#0a0617'
      context.fillRect(0, 0, size, size)
      glow(context, size, 0.2, 0.2, 0.5, '#d63aa0')
      glow(context, size, 0.82, 0.8, 0.5, '#22b8d6')
      const step = size / 8
      for (let index = 0; index <= 8; index += 1) {
        context.strokeStyle = index % 4 === 0 ? 'rgba(214,58,160,0.6)' : 'rgba(34,184,214,0.3)'
        context.lineWidth = index % 4 === 0 ? 2 : 1
        context.beginPath()
        context.moveTo(index * step, 0)
        context.lineTo(index * step, size)
        context.stroke()
        context.beginPath()
        context.moveTo(0, index * step)
        context.lineTo(size, index * step)
        context.stroke()
      }
    },
  },
  {
    id: 'ocean',
    name: 'Ocean glass',
    swatch: 'linear-gradient(160deg,#062b45,#1d7fa0 60%,#7fc9c4)',
    roughness: 0.45,
    paint: (context, size) => {
      linear(context, size, [[0, '#052539'], [0.5, '#0f5d7c'], [0.82, '#2d97a8'], [1, '#84cdc0']])
      const random = makeRandom(29)
      for (let index = 0; index < 12; index += 1) {
        context.strokeStyle = `rgba(196,241,238,${0.06 + random() * 0.13})`
        context.lineWidth = 1.5 + random() * 3
        context.beginPath()
        for (let step = 0; step <= 24; step += 1) {
          const x = (step / 24) * size
          const y = size * (0.15 + index * 0.07) + Math.sin(step * 0.6 + index) * 7
          if (step === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        }
        context.stroke()
      }
      glow(context, size, 0.7, 0.18, 0.4, '#b6e7ff')
    },
  },
  {
    id: 'forest',
    name: 'Forest mist',
    swatch: 'linear-gradient(150deg,#1c3226,#3f5b45 60%,#7d9284)',
    roughness: 0.9,
    paint: (context, size) => {
      linear(context, size, [[0, '#233a2c'], [0.62, '#405b46'], [1, '#7f9487']])
      const random = makeRandom(17)
      for (let layer = 0; layer < 3; layer += 1) {
        context.fillStyle = `rgba(${18 + layer * 12},${34 + layer * 14},${26 + layer * 12},0.75)`
        for (let index = 0; index < 9; index += 1) {
          const x = random() * size
          const baseY = size * (0.55 + layer * 0.15) + random() * size * 0.08
          const height = size * (0.22 + random() * 0.18)
          const width = height * 0.38
          context.beginPath()
          context.moveTo(x, baseY - height)
          context.lineTo(x - width, baseY)
          context.lineTo(x + width, baseY)
          context.closePath()
          context.fill()
        }
      }
      context.fillStyle = 'rgba(226,236,226,0.09)'
      context.fillRect(0, size * 0.55, size, size * 0.25)
    },
  },
  {
    id: 'linen',
    name: 'Raffia linen',
    swatch: '#e9e2d5',
    roughness: 0.96,
    paint: (context, size) => {
      context.fillStyle = '#eae3d6'
      context.fillRect(0, 0, size, size)
      for (let index = 0; index < size; index += 4) {
        context.fillStyle = index % 8 ? 'rgba(176,162,140,0.16)' : 'rgba(255,250,240,0.2)'
        context.fillRect(index, 0, 1.6, size)
        context.fillRect(0, index, size, 1.6)
      }
      glow(context, size, 0.5, 0.1, 0.8, '#fffdf6')
    },
  },
  {
    id: 'candy',
    name: 'Candy stripes',
    swatch: 'repeating-linear-gradient(45deg,#f7c6cf 0 12px,#f6e2b5 12px 24px,#c9e3d6 24px 36px)',
    roughness: 0.7,
    paint: (context, size) => {
      const colors = ['#f7c6cf', '#f6e2b5', '#c9e3d6', '#cdd9f0']
      context.fillStyle = '#fbf6f0'
      context.fillRect(0, 0, size, size)
      const stripe = size / 6
      context.save()
      context.translate(-size * 0.3, 0)
      context.rotate(-Math.PI / 4)
      for (let index = 0; index < 18; index += 1) {
        context.fillStyle = colors[index % colors.length]
        context.globalAlpha = 0.85
        context.fillRect(index * stripe, -size, stripe * 0.5, size * 3)
      }
      context.restore()
      context.globalAlpha = 1
    },
  },
]

const presetFor = (id) => WALLPAPERS.find((preset) => preset.id === id) || WALLPAPERS[0]

const textureCache = new Map()
const materialCache = new Map()

export function getWallpaperTexture(id) {
  const preset = presetFor(id)
  let texture = textureCache.get(preset.id)
  if (texture) return texture
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const context = canvas.getContext('2d')
  preset.paint(context, 512)
  texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  texture.needsUpdate = true
  textureCache.set(preset.id, texture)
  return texture
}

export function getWallpaperMaterial(id, repeatX = 3, repeatY = 2) {
  const preset = presetFor(id)
  const key = `${preset.id}:${repeatX}:${repeatY}`
  const cached = materialCache.get(key)
  if (cached) return cached
  const map = getWallpaperTexture(preset.id).clone()
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.repeat.set(repeatX, repeatY)
  map.needsUpdate = true
  const material = new MeshStandardMaterial({
    map,
    roughness: preset.roughness,
    metalness: 0.02,
  })
  materialCache.set(key, material)
  return material
}

const previewCache = new Map()

export function getWallpaperPreview(id) {
  const preset = presetFor(id)
  if (previewCache.has(preset.id)) return previewCache.get(preset.id)
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  preset.paint(context, 128)
  const url = canvas.toDataURL('image/jpeg', 0.82)
  previewCache.set(preset.id, url)
  return url
}

/* ---------------------------------------------------------------------------
 * Which wall gets which finish.
 *
 * `wallpaperId` stays the finish for the whole building; `wallFinishes` holds
 * the walls the user has picked individually, and falls back to the global
 * finish for every wall they have not touched.
 * ------------------------------------------------------------------------- */
export const WALL_SURFACES = [
  { id: 'all', name: 'Every wall', hint: 'One finish across the whole mall' },
  { id: 'shopBack', name: 'Back walls', hint: 'The long wall behind each shop' },
  { id: 'shopEnds', name: 'Side walls', hint: 'The short walls that divide shops' },
  { id: 'corridor', name: 'Corridor bands', hint: 'The band above every shopfront' },
  { id: 'atrium', name: 'Atrium wall', hint: 'The wall that closes the far end' },
]

export const DEFAULT_WALL_FINISH = 'plaster'

export const getWallSurface = (id) => WALL_SURFACES.find((surface) => surface.id === id) || WALL_SURFACES[0]

/** The finish actually painted on one wall surface. */
export function getWallFinishId(design, surfaceId = 'all') {
  const globalFinish = design?.wallpaperId || DEFAULT_WALL_FINISH
  if (!surfaceId || surfaceId === 'all') return globalFinish
  return design?.wallFinishes?.[surfaceId] || globalFinish
}

/** Returns a copy of the design with one surface re-finished. 'all' clears overrides. */
export function applyWallFinish(design, surfaceId, wallpaperId) {
  const next = { ...(design || {}) }
  if (!surfaceId || surfaceId === 'all') {
    next.wallpaperId = wallpaperId
    delete next.wallFinishes
    return next
  }
  next.wallFinishes = { ...(next.wallFinishes || {}), [surfaceId]: wallpaperId }
  return next
}

/** How many surfaces use a finish other than the global one. */
export function countWallOverrides(design) {
  return Object.keys(design?.wallFinishes || {}).length
}

/* ---------------------------------------------------------------------------
 * Floors. Marble uses the photographed 1k PBR set that ships with the app;
 * the rest are painted in code, like the wallpapers.
 * ------------------------------------------------------------------------- */
const floorRandom = (seed) => {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

export const FLOOR_FINISHES = [
  {
    id: 'marble',
    name: 'Carrara marble',
    swatch: 'linear-gradient(135deg,#f6f5f1 0%,#e7e5df 38%,#fbfaf7 52%,#d8d6cf 74%,#efece6 100%)',
    roughness: 0.34,
  },
  {
    id: 'terrazzo',
    name: 'Terrazzo',
    swatch: 'linear-gradient(135deg,#eeeae1,#ddd7cb)',
    roughness: 0.28,
    paint: (context, size) => {
      context.fillStyle = '#ece7dc'
      context.fillRect(0, 0, size, size)
      const random = floorRandom(23)
      const chips = ['#b6ac9b', '#8c8b82', '#c8b39a', '#6f7a72', '#d8cdb8', '#a58d76']
      for (let index = 0; index < 1500; index += 1) {
        context.fillStyle = chips[Math.floor(random() * chips.length)]
        context.globalAlpha = 0.35 + random() * 0.5
        const radius = size * (0.002 + random() * 0.007)
        context.beginPath()
        context.ellipse(random() * size, random() * size, radius, radius * (0.6 + random()), random() * Math.PI, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    },
  },
  {
    id: 'oak',
    name: 'Oak planks',
    swatch: 'repeating-linear-gradient(90deg,#c9a878 0 14px,#bb986a 14px 15px,#d3b487 15px 30px)',
    roughness: 0.55,
    paint: (context, size) => {
      const random = floorRandom(61)
      const rows = 6
      const rowHeight = size / rows
      for (let row = 0; row < rows; row += 1) {
        const light = 0.82 + random() * 0.2
        context.fillStyle = `rgb(${Math.round(196 * light)},${Math.round(160 * light)},${Math.round(112 * light)})`
        context.fillRect(0, row * rowHeight, size, rowHeight)
        for (let grain = 0; grain < 40; grain += 1) {
          context.strokeStyle = `rgba(108,78,44,${0.03 + random() * 0.07})`
          context.lineWidth = 0.8 + random() * 1.4
          const y = row * rowHeight + random() * rowHeight
          context.beginPath()
          context.moveTo(0, y)
          context.bezierCurveTo(size * 0.34, y + (random() - 0.5) * 4, size * 0.7, y + (random() - 0.5) * 4, size, y + (random() - 0.5) * 3)
          context.stroke()
        }
        context.fillStyle = 'rgba(78,56,32,0.4)'
        context.fillRect(0, row * rowHeight, size, 1.4)
        const joint = (row % 2 ? 0.33 : 0.66) * size
        context.fillRect(joint, row * rowHeight, 1.3, rowHeight)
      }
    },
  },
  {
    id: 'travertine',
    name: 'Travertine',
    swatch: 'linear-gradient(160deg,#e4d6bf,#d3c0a3)',
    roughness: 0.46,
    paint: (context, size) => {
      context.fillStyle = '#e0d2bb'
      context.fillRect(0, 0, size, size)
      const random = floorRandom(7)
      for (let band = 0; band < 42; band += 1) {
        const y = random() * size
        context.fillStyle = `rgba(180,156,124,${0.05 + random() * 0.1})`
        context.fillRect(0, y, size, size * (0.004 + random() * 0.02))
      }
      for (let pit = 0; pit < 420; pit += 1) {
        context.fillStyle = `rgba(126,105,80,${0.08 + random() * 0.14})`
        context.beginPath()
        context.ellipse(random() * size, random() * size, size * 0.003, size * 0.0015, random(), 0, Math.PI * 2)
        context.fill()
      }
      context.strokeStyle = 'rgba(150,128,100,0.35)'
      context.lineWidth = 1.2
      context.strokeRect(0.5, 0.5, size - 1, size - 1)
    },
  },
  {
    id: 'slate',
    name: 'Slate tiles',
    swatch: 'repeating-conic-gradient(#4b5054 0 25%,#3f4448 0 50%) 0 0/16px 16px',
    roughness: 0.48,
    paint: (context, size) => {
      const random = floorRandom(37)
      const columns = 2
      const rows = 4
      const tileWidth = size / columns
      const tileHeight = size / rows
      context.fillStyle = '#3c4246'
      context.fillRect(0, 0, size, size)
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const shade = 44 + random() * 26
          context.fillStyle = `rgb(${Math.round(shade)},${Math.round(shade + 6)},${Math.round(shade + 10)})`
          context.fillRect(column * tileWidth + 1.5, row * tileHeight + 1.5, tileWidth - 3, tileHeight - 3)
          for (let vein = 0; vein < 18; vein += 1) {
            context.strokeStyle = `rgba(28,32,36,${0.06 + random() * 0.14})`
            context.lineWidth = 0.7
            const y = row * tileHeight + random() * tileHeight
            context.beginPath()
            context.moveTo(column * tileWidth, y)
            context.lineTo((column + 1) * tileWidth, y + (random() - 0.5) * 8)
            context.stroke()
          }
        }
      }
    },
  },
  {
    id: 'concrete',
    name: 'Polished concrete',
    swatch: 'linear-gradient(135deg,#c7c5bd,#b3b1a8)',
    roughness: 0.38,
    paint: (context, size) => {
      context.fillStyle = '#bcbab2'
      context.fillRect(0, 0, size, size)
      const random = floorRandom(83)
      for (let blot = 0; blot < 220; blot += 1) {
        context.fillStyle = `rgba(${120 + random() * 60},${120 + random() * 60},${112 + random() * 56},${0.03 + random() * 0.06})`
        context.beginPath()
        context.ellipse(random() * size, random() * size, size * (0.02 + random() * 0.09), size * (0.02 + random() * 0.09), random() * Math.PI, 0, Math.PI * 2)
        context.fill()
      }
      context.strokeStyle = 'rgba(96,94,88,0.4)'
      context.lineWidth = 1.6
      context.strokeRect(0.8, 0.8, size - 1.6, size - 1.6)
    },
  },
]

const floorFor = (id) => FLOOR_FINISHES.find((finish) => finish.id === id) || FLOOR_FINISHES[0]
const floorTextureCache = new Map()
const floorMaterialCache = new Map()

/** A 512px tile of one floor finish, painted in code. */
export function getFloorFinishTexture(id) {
  const finish = floorFor(id)
  const cached = floorTextureCache.get(finish.id)
  if (cached) return cached
  if (typeof document === 'undefined' || !finish.paint) return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const context = canvas.getContext('2d')
  finish.paint(context, 512)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  texture.needsUpdate = true
  floorTextureCache.set(finish.id, texture)
  return texture
}

/** PBR material for a painted floor finish. Marble is handled by its texture set. */
export function getFloorFinishMaterial(id, repeatX = 4, repeatY = 4) {
  const finish = floorFor(id)
  const key = `${finish.id}:${repeatX}:${repeatY}`
  const cached = floorMaterialCache.get(key)
  if (cached) return cached
  const source = getFloorFinishTexture(finish.id)
  const map = source ? source.clone() : null
  if (map) {
    map.wrapS = RepeatWrapping
    map.wrapT = RepeatWrapping
    map.repeat.set(repeatX, repeatY)
    map.needsUpdate = true
  }
  const material = new MeshStandardMaterial({
    map,
    color: map ? '#ffffff' : '#bcbab2',
    roughness: finish.roughness,
    metalness: 0.04,
    envMapIntensity: 1.05,
  })
  floorMaterialCache.set(key, material)
  return material
}

export const getFloorFinish = (id) => floorFor(id)
