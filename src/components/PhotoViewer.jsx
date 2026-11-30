import { Component, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Canvas, useLoader } from '@react-three/fiber'
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei'
import { CanvasTexture, ClampToEdgeWrapping, SRGBColorSpace, TextureLoader } from 'three'
import { ArrowLeftRight, CalendarDays, MapPin, Rotate3d, RotateCcw, X, ZoomIn } from 'lucide-react'

/* ---------------------------------------------------------------------------
 * A photo taken off the shelf and presented like a gallery object: the image
 * sits in a real 3D frame the visitor can grab and spin all the way around —
 * front, sides, back, above and below.
 * ------------------------------------------------------------------------- */

const FRAME_WIDTH = 2.56
const FRAME_HEIGHT = 3.26
const IMAGE_BOX = [2.02, 2.66]
const FRAME_DEPTH = 0.16
const FRAME_FRONT = -0.01
const FRAME_BACK = FRAME_FRONT - FRAME_DEPTH
const BACK_BOARD_Z = FRAME_BACK - 0.016
const BACK_DETAIL_Z = FRAME_BACK - 0.038

class TextureBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const formatDay = (value) => {
  if (!value) return ''
  const date = new Date(`${value}T12:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/* The paper label on the back of the frame, so the back is a real side of the
 * object rather than a blank slab. */
function useBackLabel(photo) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const context = canvas.getContext('2d')
    context.fillStyle = '#efe7d5'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = '#c8bca0'
    context.lineWidth = 5
    context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24)
    context.textAlign = 'center'
    context.fillStyle = '#2b2b24'
    context.font = '700 26px "DM Sans", Arial, sans-serif'
    context.fillText(String(photo?.name || 'Scheduled photo').slice(0, 32), 256, 86, 452)
    context.fillStyle = '#6b6658'
    context.font = '500 19px "DM Sans", Arial, sans-serif'
    const place = [photo?.shopName, photo?.aisleNumber ? `Aisle ${photo.aisleNumber}` : null, photo?.shelfNumber ? `Shelf ${photo.shelfNumber}` : null].filter(Boolean).join(' · ')
    if (place) context.fillText(place.slice(0, 54), 256, 128, 452)
    const dates = photo?.startDate ? `${formatDay(photo.startDate)}${photo.endDate ? ` — ${formatDay(photo.endDate)}` : ' — no end date'}` : ''
    if (dates) context.fillText(dates.slice(0, 48), 256, 164, 452)
    context.fillStyle = '#8b8371'
    context.font = '600 14px "DM Sans", Arial, sans-serif'
    context.fillText('VIRTUAL MALL STUDIO', 256, 214)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 4
    return map
  }, [photo])

  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

function PhotoPanel({ src, onSize, aspect, photo }) {
  const texture = useLoader(TextureLoader, src)
  const backLabel = useBackLabel(photo)
  useEffect(() => {
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = ClampToEdgeWrapping
    texture.wrapT = ClampToEdgeWrapping
    texture.anisotropy = 8
    texture.needsUpdate = true
    const width = texture.image?.naturalWidth || texture.image?.width || 1
    const height = texture.image?.naturalHeight || texture.image?.height || 1
    onSize(width, height)
  }, [texture, onSize])

  const [imageWidth, imageHeight] = useMemo(() => {
    const boxAspect = IMAGE_BOX[0] / IMAGE_BOX[1]
    if (aspect >= boxAspect) return [IMAGE_BOX[0], IMAGE_BOX[0] / aspect]
    return [IMAGE_BOX[1] * aspect, IMAGE_BOX[1]]
  }, [aspect])

  /* Hanging wire: two thin steel strands from the D-rings up to a centre hook. */
  const wire = useMemo(() => [1, -1].map((side) => {
    const from = [side * 0.86, 1.06]
    const to = [0, 1.32]
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    return {
      side,
      midpoint: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
      length: Math.hypot(dx, dy),
      angle: Math.atan2(-dx, dy),
      ring: from,
    }
  }), [])

  return <group>
    {/* moulding, brass fillet, mat board and the photograph */}
    <mesh position={[0, 0, FRAME_FRONT - FRAME_DEPTH / 2]}>
      <boxGeometry args={[FRAME_WIDTH, FRAME_HEIGHT, FRAME_DEPTH]} />
      <meshPhysicalMaterial color="#2b2a24" metalness={0.72} roughness={0.34} clearcoat={0.6} clearcoatRoughness={0.28} />
    </mesh>
    <mesh position={[0, 0, FRAME_FRONT + 0.006]}>
      <boxGeometry args={[FRAME_WIDTH - 0.11, FRAME_HEIGHT - 0.11, 0.014]} />
      <meshStandardMaterial color="#b08d52" metalness={0.88} roughness={0.3} />
    </mesh>
    <mesh position={[0, 0, FRAME_FRONT + 0.016]}>
      <planeGeometry args={[FRAME_WIDTH - 0.18, FRAME_HEIGHT - 0.18]} />
      <meshStandardMaterial color="#f1ebdd" roughness={0.92} />
    </mesh>
    <mesh position={[0, 0, FRAME_FRONT + 0.028]}>
      <planeGeometry args={[imageWidth, imageHeight]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>

    {/* the back: backing board, printed studio label, D-rings and hanging wire */}
    <mesh position={[0, 0, BACK_BOARD_Z]}>
      <boxGeometry args={[FRAME_WIDTH - 0.16, FRAME_HEIGHT - 0.16, 0.032]} />
      <meshStandardMaterial color="#41382c" roughness={0.86} metalness={0.04} />
    </mesh>
    <mesh position={[0, -0.8, BACK_DETAIL_Z]} rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[0.92, 0.46]} />
      <meshBasicMaterial map={backLabel} toneMapped={false} />
    </mesh>
    {wire.map(({ side, midpoint, length, angle, ring }) => <group key={side}>
      <mesh position={[ring[0], ring[1], BACK_DETAIL_Z]}>
        <torusGeometry args={[0.035, 0.007, 8, 20]} />
        <meshStandardMaterial color="#b9b6ac" metalness={0.92} roughness={0.32} />
      </mesh>
      <mesh position={[midpoint[0], midpoint[1], BACK_DETAIL_Z]} rotation={[0, 0, angle]}>
        <cylinderGeometry args={[0.0045, 0.0045, length, 6]} />
        <meshStandardMaterial color="#c3c0b6" metalness={0.9} roughness={0.36} />
      </mesh>
    </group>)}
    <mesh position={[0, 1.32, BACK_DETAIL_Z - 0.004]}>
      <torusGeometry args={[0.032, 0.008, 8, 20]} />
      <meshStandardMaterial color="#a98a4e" metalness={0.9} roughness={0.3} />
    </mesh>

    {/* museum cradle foot */}
    <mesh position={[0, -FRAME_HEIGHT / 2 - 0.13, -0.04]}>
      <boxGeometry args={[0.62, 0.05, 0.3]} />
      <meshStandardMaterial color="#26251f" metalness={0.6} roughness={0.4} />
    </mesh>
  </group>
}

export default function PhotoViewer({ photo, onClose }) {
  const [spinning, setSpinning] = useState(true)
  const [aspect, setAspect] = useState(1)
  const [viewKey, setViewKey] = useState(0)
  const [view, setView] = useState('front')

  useEffect(() => {
    if (!photo) return undefined
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [photo, onClose])

  const setSize = useCallback((width, height) => {
    const next = width > 0 && height > 0 ? width / height : 1
    setAspect((current) => Math.abs(current - next) > 0.0001 ? next : current)
  }, [])

  if (!photo?.src) return null

  const location = [photo.shopName, photo.aisleNumber ? `Aisle ${String(photo.aisleNumber).padStart(2, '0')}` : null, photo.shelfNumber ? `Shelf ${String(photo.shelfNumber).padStart(2, '0')}` : null].filter(Boolean).join(' · ')
  const dates = photo.startDate ? `${formatDay(photo.startDate)}${photo.endDate ? ` — ${formatDay(photo.endDate)}` : ' — no end date'}` : ''
  const cameraPosition = view === 'back' ? [0, 0.1, -5.4] : [0, 0.08, 5.5]

  const resetView = () => {
    setView('front')
    setViewKey((current) => current + 1)
  }

  return <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={`Photo viewer: ${photo.name || 'shelf image'}`}>
    <button type="button" className="photo-viewer-scrim" aria-label="Close photo viewer" onClick={onClose} />
    <div className="photo-viewer-shell">
      <header className="photo-viewer-head">
        <div className="photo-viewer-title">
          <span className="photo-viewer-eyebrow">SHELF DISPLAY</span>
          <b>{photo.name || 'Scheduled photo'}</b>
        </div>
        <button type="button" className="photo-viewer-close" onClick={onClose} aria-label="Close photo viewer"><X size={18} /></button>
      </header>

      <div className="photo-viewer-stage">
        <TextureBoundary fallback={<div className="photo-viewer-fallback"><img src={photo.src} alt={photo.name || 'Shelf display'} /></div>}>
          <Canvas key={`${viewKey}-${view}`} camera={{ position: cameraPosition, fov: 38 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
            <ambientLight intensity={0.72} />
            <directionalLight position={[3.4, 4.2, 4.8]} intensity={2.1} color="#fff4e2" />
            <directionalLight position={[-4, 2.4, -2.6]} intensity={0.85} color="#9fb8cc" />
            <directionalLight position={[-3.2, 2.8, -5.4]} intensity={1.35} color="#dbe6f2" />
            <pointLight position={[0, -2.4, 2.6]} intensity={7} color="#ffd9a4" distance={9} />
            <Suspense fallback={null}>
              <PhotoPanel src={photo.src} onSize={setSize} aspect={aspect} photo={photo} />
              <Environment files="/environments/leadenhall_market_1k.hdr" background={false} resolution={64} />
            </Suspense>
            <ContactShadows position={[0, -1.8, 0]} opacity={0.42} scale={9} blur={2.8} far={2.2} resolution={512} color="#000000" />
            <OrbitControls
              makeDefault
              enablePan={false}
              autoRotate={spinning}
              autoRotateSpeed={1.4}
              minDistance={2.8}
              maxDistance={7.4}
              minPolarAngle={0.12}
              maxPolarAngle={Math.PI - 0.12}
              dampingFactor={0.075}
              rotateSpeed={0.9}
              zoomSpeed={0.8}
            />
          </Canvas>
        </TextureBoundary>
        <div className="photo-viewer-actions">
          <button type="button" className={spinning ? 'photo-viewer-tool is-active' : 'photo-viewer-tool'} onClick={() => setSpinning((current) => !current)} aria-pressed={spinning}>
            <Rotate3d size={14} /> Spin
          </button>
          <button type="button" className="photo-viewer-tool" onClick={() => setView((current) => current === 'back' ? 'front' : 'back')} aria-pressed={view === 'back'} title={view === 'back' ? 'Show the front of the frame' : 'Show the back of the frame'}>
            <ArrowLeftRight size={14} /> {view === 'back' ? 'Front' : 'Back'}
          </button>
          <button type="button" className="photo-viewer-tool" onClick={resetView}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
        <div className="photo-viewer-hint"><Rotate3d size={13} /> Drag to orbit all around <span /> <ZoomIn size={13} /> Scroll to zoom</div>
      </div>

      <footer className="photo-viewer-foot">
        {location && <span><MapPin size={13} /> {location}</span>}
        {dates && <span><CalendarDays size={13} /> {dates}</span>}
      </footer>
    </div>
  </div>
}
