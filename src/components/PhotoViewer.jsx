import { Component, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Canvas, useLoader } from '@react-three/fiber'
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei'
import { ClampToEdgeWrapping, SRGBColorSpace, TextureLoader } from 'three'
import { CalendarDays, MapPin, Rotate3d, RotateCcw, X, ZoomIn } from 'lucide-react'

/* ---------------------------------------------------------------------------
 * A photo taken off the shelf and presented like a gallery object: the image
 * sits in a real 3D frame the visitor can grab, spin and zoom.
 * ------------------------------------------------------------------------- */

const FRAME_WIDTH = 2.56
const FRAME_HEIGHT = 3.26
const IMAGE_BOX = [2.02, 2.66]

class TextureBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function PhotoPanel({ src, onSize, aspect }) {
  const texture = useLoader(TextureLoader, src)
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

  return <group>
    <mesh position={[0, 0, -0.09]}>
      <boxGeometry args={[FRAME_WIDTH, FRAME_HEIGHT, 0.16]} />
      <meshPhysicalMaterial color="#2b2a24" metalness={0.72} roughness={0.34} clearcoat={0.6} clearcoatRoughness={0.28} />
    </mesh>
    <mesh position={[0, 0, 0.005]}>
      <boxGeometry args={[FRAME_WIDTH - 0.09, FRAME_HEIGHT - 0.09, 0.02]} />
      <meshStandardMaterial color="#171813" roughness={0.62} />
    </mesh>
    <mesh position={[0, 0, 0.022]}>
      <planeGeometry args={[IMAGE_BOX[0] + 0.1, IMAGE_BOX[1] + 0.1]} />
      <meshStandardMaterial color="#f1ebdd" roughness={0.92} />
    </mesh>
    <mesh position={[0, 0, 0.038]}>
      <planeGeometry args={[imageWidth, imageHeight]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
    <mesh position={[0, -FRAME_HEIGHT / 2 - 0.13, -0.04]}>
      <boxGeometry args={[0.62, 0.05, 0.3]} />
      <meshStandardMaterial color="#26251f" metalness={0.6} roughness={0.4} />
    </mesh>
  </group>
}

const formatDay = (value) => {
  if (!value) return ''
  const date = new Date(`${value}T12:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function PhotoViewer({ photo, onClose }) {
  const [spinning, setSpinning] = useState(true)
  const [aspect, setAspect] = useState(1)
  const [viewKey, setViewKey] = useState(0)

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

  if (!photo?.src) return null

  const setSize = useCallback((width, height) => {
    const next = width > 0 && height > 0 ? width / height : 1
    setAspect((current) => Math.abs(current - next) > 0.0001 ? next : current)
  }, [])

  const location = [photo.shopName, photo.aisleNumber ? `Aisle ${String(photo.aisleNumber).padStart(2, '0')}` : null, photo.shelfNumber ? `Shelf ${String(photo.shelfNumber).padStart(2, '0')}` : null].filter(Boolean).join(' · ')
  const dates = photo.startDate ? `${formatDay(photo.startDate)}${photo.endDate ? ` — ${formatDay(photo.endDate)}` : ' — no end date'}` : ''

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
          <Canvas key={viewKey} camera={{ position: [0, 0.08, 5.5], fov: 38 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
            <ambientLight intensity={0.75} />
            <directionalLight position={[3.4, 4.2, 4.8]} intensity={2.1} color="#fff4e2" />
            <directionalLight position={[-4, 2.4, -2.6]} intensity={0.85} color="#9fb8cc" />
            <pointLight position={[0, -2.4, 2.6]} intensity={7} color="#ffd9a4" distance={9} />
            <Suspense fallback={null}>
              <PhotoPanel src={photo.src} onSize={setSize} aspect={aspect} />
              <Environment files="/environments/leadenhall_market_1k.hdr" background={false} resolution={64} />
            </Suspense>
            <ContactShadows position={[0, -1.8, 0]} opacity={0.42} scale={9} blur={2.8} far={2.2} resolution={512} color="#000000" />
            <OrbitControls
              makeDefault
              enablePan={false}
              autoRotate={spinning}
              autoRotateSpeed={1.4}
              minDistance={3.1}
              maxDistance={6.6}
              minPolarAngle={0.62}
              maxPolarAngle={2.28}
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
          <button type="button" className="photo-viewer-tool" onClick={() => setViewKey((current) => current + 1)}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
        <div className="photo-viewer-hint"><Rotate3d size={13} /> Drag to rotate <span /> <ZoomIn size={13} /> Scroll to zoom</div>
      </div>

      <footer className="photo-viewer-foot">
        {location && <span><MapPin size={13} /> {location}</span>}
        {dates && <span><CalendarDays size={13} /> {dates}</span>}
      </footer>
    </div>
  </div>
}
