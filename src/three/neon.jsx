import { useMemo } from 'react'
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three'

/* ---------------------------------------------------------------------------
 * RGB neon.
 *
 * The mall switches its shelf frames, shopfronts and signage to neon after
 * dark. Everything is procedural: no extra downloads, and every emitter is a
 * cheap emissive strip that the existing bloom pass turns into a soft glow.
 * `level` is 0 by day, ~0.5 at dusk and 1 at night, so the same components
 * fade instead of popping.
 * ------------------------------------------------------------------------- */

export const NEON_PALETTE = ['#ff2f92', '#22e7ff', '#8a5cff', '#3dff7a', '#ffd23f', '#ff6b35']

export function neonColorFor(index = 0) {
  const count = NEON_PALETTE.length
  return NEON_PALETTE[((Math.round(index) % count) + count) % count]
}

const clamp01 = (value) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

const materialCache = new Map()

/** A cached emissive tube material. Three levels keep the material count tiny. */
export function getNeonMaterial(color = '#22e7ff', level = 0) {
  const intensity = clamp01(level)
  const band = intensity > 0.75 ? 'on' : intensity > 0.15 ? 'dusk' : 'off'
  const key = `${color}:${band}`
  const cached = materialCache.get(key)
  if (cached) return cached
  const emissive = new Color(color)
  const material = new MeshStandardMaterial({
    color: band === 'off' ? emissive.clone().multiplyScalar(0.22) : emissive.clone().lerp(new Color('#ffffff'), 0.35),
    emissive,
    emissiveIntensity: band === 'on' ? 3.4 : band === 'dusk' ? 1.35 : 0.04,
    roughness: 0.26,
    metalness: 0.1,
    toneMapped: false,
  })
  material.name = `neon-${key}`
  materialCache.set(key, material)
  return material
}

/** A hot white core for tube ends so the strip reads as a lit tube, not paint. */
export function getNeonCoreMaterial(color = '#ffffff', level = 0) {
  const key = `core:${color}:${clamp01(level) > 0.15 ? 'lit' : 'dark'}`
  const cached = materialCache.get(key)
  if (cached) return cached
  const lit = clamp01(level) > 0.15
  const material = new MeshBasicMaterial({
    color: lit ? new Color(color).lerp(new Color('#ffffff'), 0.65) : new Color('#2b3036'),
    toneMapped: false,
  })
  materialCache.set(key, material)
  return material
}

let glowTexture = null
function getGlowTexture() {
  if (glowTexture || typeof document === 'undefined') return glowTexture
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return null
  const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.42)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  glowTexture = new CanvasTexture(canvas)
  glowTexture.colorSpace = SRGBColorSpace
  return glowTexture
}

const glowMaterialCache = new Map()
/** Additive halo behind a fitting: soft light spill on the surrounding surface. */
export function getNeonGlowMaterial(color = '#22e7ff', level = 0) {
  const key = `${color}:${clamp01(level) > 0.35 ? 'on' : clamp01(level) > 0.1 ? 'dusk' : 'off'}`
  const cached = glowMaterialCache.get(key)
  if (cached) return cached
  const lit = clamp01(level)
  const material = new MeshBasicMaterial({
    map: getGlowTexture(),
    color: new Color(color),
    transparent: true,
    opacity: lit > 0.35 ? 0.55 : lit > 0.1 ? 0.3 : 0,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  material.name = `neon-glow-${key}`
  glowMaterialCache.set(key, material)
  return material
}

/**
 * A neon picture frame: four tubes around a rectangle plus an additive halo
 * that spills onto the shelf behind it.
 */
export function NeonFrame({
  width = 0.32,
  height = 0.42,
  thickness = 0.013,
  color = '#22e7ff',
  level = 0,
  z = 0,
  glow = true,
}) {
  const material = useMemo(() => getNeonMaterial(color, level), [color, level])
  const core = useMemo(() => getNeonCoreMaterial(color, level), [color, level])
  const glowMaterial = useMemo(() => (glow ? getNeonGlowMaterial(color, level) : null), [color, glow, level])
  const halfWidth = width / 2 + thickness / 2
  const halfHeight = height / 2 + thickness / 2
  return <group position={[0, 0, z]}>
    {[
      { position: [0, halfHeight, 0], size: [width + thickness * 2, thickness, thickness] },
      { position: [0, -halfHeight, 0], size: [width + thickness * 2, thickness, thickness] },
      { position: [halfWidth, 0, 0], size: [thickness, height, thickness] },
      { position: [-halfWidth, 0, 0], size: [thickness, height, thickness] },
    ].map((bar, index) => <group key={index} position={bar.position}>
      <mesh material={material}>
        <boxGeometry args={bar.size} />
      </mesh>
      <mesh material={core} position={[0, 0, thickness * 0.55]}>
        <boxGeometry args={[bar.size[0] * 0.72, bar.size[1] * 0.38, bar.size[2] * 0.3]} />
      </mesh>
    </group>)}
    {glowMaterial && <mesh position={[0, 0, -thickness * 1.6]} material={glowMaterial}>
      <planeGeometry args={[width * 2.4, height * 2.1]} />
    </mesh>}
  </group>
}
