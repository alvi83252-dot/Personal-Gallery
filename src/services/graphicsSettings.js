/* Graphics tiers. Every tier is a complete, working configuration: nothing is
 * a switch that turns a feature into a placeholder. The tiers are consumed by
 * the renderer (pixel ratio, shadows, anti-aliasing), by the material library
 * (texture resolution and anisotropy) and by the interior detail budget. */
export const GRAPHICS_PRESET_ORDER = ['low', 'medium', 'high']

export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Low',
    description: 'Lightweight: no shadow maps, smaller textures, simplified detail.',
    dpr: [0.7, 0.95],
    antialias: false,
    shadows: false,
    shadowMapSize: 1024,
    softShadows: false,
    environmentMap: false,
    environmentIntensity: 0.6,
    textureSize: 128,
    anisotropy: 1,
    postProcessing: false,
    exposure: 1.02,
    interiorDetail: 'reduced',
    skylightLights: 0,
    pendantLights: 0,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description: 'Balanced: crisp enough textures, one shadow cascade, no post FX.',
    dpr: [0.9, 1.2],
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    softShadows: false,
    environmentMap: true,
    environmentIntensity: 0.8,
    textureSize: 256,
    anisotropy: 2,
    postProcessing: false,
    exposure: 1.03,
    interiorDetail: 'full',
    skylightLights: 2,
    pendantLights: 2,
  },
  high: {
    id: 'high',
    label: 'High',
    description: 'Full quality: 2k shadows, 512px materials, soft light and post FX.',
    dpr: [1, 1.5],
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    softShadows: true,
    environmentMap: true,
    environmentIntensity: 1,
    textureSize: 512,
    anisotropy: 4,
    postProcessing: true,
    exposure: 1.04,
    interiorDetail: 'full',
    skylightLights: 4,
    pendantLights: 6,
  },
}

export const GRAPHICS_STORAGE_KEY = 'vms.graphics.preset.v1'

export function normalizePresetId(value) {
  return GRAPHICS_PRESET_ORDER.includes(value) ? value : null
}

export function getGraphicsPreset(value) {
  return GRAPHICS_PRESETS[normalizePresetId(value) || 'medium']
}

/* Device class, not device name: a small laptop with eight cores and 16 GB is
 * perfectly capable, while a tablet with a coarse pointer is not. `deviceMemory`
 * is Chromium-only, so every signal is optional. */
export function recommendGraphicsPreset({ cores = 4, memory = 4, coarsePointer = false, mobile = false } = {}) {
  const limited = !Number.isFinite(cores) || cores <= 2 || !Number.isFinite(memory) || memory <= 2
  if (limited) return 'low'
  if (coarsePointer || mobile || cores <= 4 || memory <= 4) return 'medium'
  return 'high'
}

export function detectGraphicsPreset() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'medium'
  const cores = navigator.hardwareConcurrency || 4
  const memory = navigator.deviceMemory || 4
  const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
  return recommendGraphicsPreset({ cores, memory, coarsePointer, mobile })
}

export function loadGraphicsPreset() {
  try {
    return normalizePresetId(window.localStorage.getItem(GRAPHICS_STORAGE_KEY))
  } catch {
    return null
  }
}

export function saveGraphicsPreset(id) {
  const next = normalizePresetId(id)
  if (!next) return null
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, next)
  } catch {
    // Private browsing can refuse storage; the choice still applies this session.
  }
  return next
}
