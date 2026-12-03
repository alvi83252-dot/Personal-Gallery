import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, OrbitControls, SoftShadows } from '@react-three/drei'
import { EffectComposer, Bloom, SSAO, Vignette } from '@react-three/postprocessing'
import { ArrowLeft, ArrowRight, Box, CalendarDays, Check, ChevronRight, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Eye, EyeOff, Gauge, Grid2X2, ImagePlus, Layers3, MapPin, Maximize2, Minimize2, Palette, Pencil, Plus, RefreshCw, Redo2, RotateCcw, Save, Search, Settings2, Share2, Sparkles, Store, Sun, Trash2, Undo2, Upload, Play, Wrench, X } from 'lucide-react'
import { ACESFilmicToneMapping, PMREMGenerator, Vector2 } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import useProjectDisplayImages from '../hooks/useProjectDisplayImages.js'
import { clearProjectDisplayImages, deleteDisplayImage, MAX_IMAGE_SIZE_BYTES, saveDisplayImage } from '../services/displayImageStore.js'
import { countActiveDisplays, getActiveDisplaySlots, getScheduleLocation, isValidScheduleRange, removeDisplaySchedule } from '../features/scheduling/scheduleUtils.js'
import { SHELF_SLOT_COUNT, firstFreeSlot, getTakenSlots, normalizeSlot } from '../features/scheduling/shelfSlots.js'
import { learnFromSchedule, learnFromWallpaper, loadProfile, recommend, saveProfile } from '../services/preferencesStore.js'
import MallAssistant from '../components/MallAssistant.jsx'
import PhotoViewer from '../components/PhotoViewer.jsx'
import MusicControl from '../components/MusicControl.jsx'
import useSharedDisplays from '../hooks/useSharedDisplays.js'
import { publishSharedLayout } from '../services/sharedUploads.js'
import ElevatorPanel from '../components/ElevatorPanel.jsx'
import useLiveEnvironment from '../hooks/useLiveEnvironment.js'
import { SEASON_LABELS, applyWeatherToSky } from '../services/weather.js'
import { FLOOR_HEIGHT, MALL_ROW_DEPTH, getAisleLocalZ, getShelfLocalX, getShelfWorldPosition, getShopWorldPosition } from './mallLayout.js'
import { AtriumGarden, DirectoryTotems, ELEVATOR, GlassElevator, LIFT_TRAVEL_SECONDS, MallShell, SHOP_ENTRY_HALF_WIDTH, SPAWN_Z, Shop, preloadMallAssets, shopDepth } from './mallScenery.jsx'
import { WALLPAPERS, WALL_SURFACES, FLOOR_FINISHES, applyWallFinish, countWallOverrides, getFloorFinish, getWallFinishId, getWallpaperPreview } from '../data/wallpapers.js'
import { VIEWPOINTS, getViewpoint, viewpointLabel } from '../data/viewpoint.js'
import { SKY_MODES, formatSunTime, getSkyState, loadSkyLocation, saveSkyLocation } from '../data/daylight.js'
import MallExterior from './mallExterior.jsx'
import MallInterior from './mallInterior.jsx'
import { GRAPHICS_PRESETS, GRAPHICS_PRESET_ORDER, detectGraphicsPreset, getGraphicsPreset, loadGraphicsPreset, saveGraphicsPreset } from '../services/graphicsSettings.js'
import { loadView, saveView } from '../services/viewStore.js'

const shelfId = (shop, aisle, shelf) => `${shop.id}-aisle-${aisle.number}-shelf-${shelf.number}`
const localDateInputValue = () => {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}


function SceneEnvironmentIntensity({ value }) {
  const { scene } = useThree()
  useEffect(() => {
    const previous = scene.environmentIntensity
    scene.environmentIntensity = value
    return () => { scene.environmentIntensity = previous }
  }, [scene, value])
  return null
}

/* ---------------------------------------------------------------------------
 * Guaranteed reflections.
 *
 * Glass, chrome and bronze are metal-ish materials: with no environment they
 * render black or flat white, which is what made parts of the mall look like
 * untextured placeholder models on low-end devices (the tier drops the HDR) and
 * whenever the HDR itself failed to load. This paints a small procedural room
 * into a prefiltered environment, so every reflective surface always has
 * something to reflect. No download involved.
 * ------------------------------------------------------------------------- */
function RoomFallbackEnvironment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    let target = null
    let room = null
    try {
      const pmrem = new PMREMGenerator(gl)
      room = new RoomEnvironment()
      target = pmrem.fromScene(room, 0.04)
      pmrem.dispose()
    } catch (error) {
      console.warn('The fallback lighting environment could not be built.', error)
      return undefined
    }
    const previous = scene.environment
    scene.environment = target.texture
    return () => {
      if (scene.environment === target.texture) scene.environment = previous
      target.dispose()
      room?.dispose?.()
    }
  }, [gl, scene])
  return null
}

function ContextGuard({ onLost }) {
  const { gl } = useThree()
  useEffect(() => {
    const canvas = gl.domElement
    const handleLoss = (event) => {
      event.preventDefault()
      onLost()
    }
    canvas.addEventListener('webglcontextlost', handleLoss)
    return () => canvas.removeEventListener('webglcontextlost', handleLoss)
  }, [gl, onLost])
  return null
}

class SceneErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    /* `silent` guards optional assets: losing one must not blank the mall. */
    if (this.props.silent) {
      console.warn('An optional 3D asset could not be loaded; the rest of the scene keeps rendering.', error)
      return
    }
    console.error('The 3D mall view stopped rendering.', error)
    this.props.onError?.(error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/* ---------------------------------------------------------------------------
 * Architectural camera. Orbit, pan and zoom are owned here and kept completely
 * separate from the first-person camera. Re-entering the mode restores the last
 * orbit position and target instead of snapping back to the overview.
 * ------------------------------------------------------------------------- */
function ArchitecturalCamera({ baseHeight, mallLength, viewRef, resetKey, topY }) {
  const controls = useRef(null)
  const { camera } = useThree()
  useLayoutEffect(() => {
    const control = controls.current
    if (!control) return
    const view = viewRef.current
    const position = view?.position || [0, topY + 3.5, Math.max(26, mallLength * 0.64)]
    const target = view?.target || [0, baseHeight + 1.4, 2]
    camera.position.set(...position)
    control.target.set(...target)
    control.update()
    camera.updateMatrixWorld()
  }, [camera, baseHeight, mallLength, viewRef, resetKey, topY])
  return <OrbitControls
    ref={controls}
    makeDefault
    target={[0, baseHeight + 1.4, 2]}
    enablePan
    enableDamping
    dampingFactor={0.08}
    rotateSpeed={0.75}
    panSpeed={1.1}
    zoomSpeed={1.15}
    minDistance={4}
    maxDistance={Math.max(90, mallLength * 2.5)}
    maxPolarAngle={Math.PI / 2.02}
    onChange={() => {
      const control = controls.current
      if (!control) return
      viewRef.current = { position: camera.position.toArray(), target: control.target.toArray() }
    }}
  />
}

/* ---------------------------------------------------------------------------
 * First-person + orbit scene. Keeps the walk simulation, destination routing
 * and shelf raycasting; the mall geometry itself lives in mallScenery.jsx.
 * ------------------------------------------------------------------------- */
function MallScene({ project, selectedShelfId, onSelectShelf, onHoverShelf, onInteract, onPointerLockError, onNavigationComplete, hiddenShops, mode, floorId, cameraResetToken, destination, destinationToken, displaysByShelf, imagesById, onPointerLockChange, onContextLost, quality, walkInput, sky, onOpenPhoto = null, onHoverPhoto = null, initialView = null, onViewChange = null, suppressPointerLock = null, onPickWall = null, onElevatorArrive = null, onFloorLanded = null, neon = 0, season = null, weather = null, onElevatorRideReady = null, onElevatorProximity = null, onHoverLift = null, onStepOutside = null, onStepInside = null, viewpoint = null }) {
  const { camera, gl, raycaster } = useThree()
  const keys = useRef({})
  const rotation = useRef({
    yaw: Number.isFinite(initialView?.walk?.yaw) ? initialView.walk.yaw : 0,
    pitch: Number.isFinite(initialView?.walk?.pitch) ? initialView.walk.pitch : 0,
  })
  const movement = useRef(Array.isArray(initialView?.walk?.position) ? [...initialView.walk.position] : [0, 1.7, SPAWN_Z])
  const velocity = useRef([0, 0, 0])
  const verticalSpeed = useRef(0)
  const hoveredShelf = useRef(null)
  const hoveredPhoto = useRef(null)
  const hoveredLift = useRef(null)
  const route = useRef([])
  const hitTargets = useRef([])
  const photoTargets = useRef([])
  const liftTargets = useRef([])
  const nearLift = useRef(false)
  const proximityElapsed = useRef(0)
  const raycastElapsed = useRef(0)
  const raycastCenter = useMemo(() => new Vector2(0, 0), [])
  const mallViewDepth = useRef(0)
  const ride = useRef(null)
  const skipReset = useRef(false)
  const fallReported = useRef(false)
  /* Last architectural orbit view, restored when the user switches back. */
  const savedEditView = useRef(initialView?.orbit
    ? { position: [...initialView.orbit.position], target: [...initialView.orbit.target] }
    : null)
  const seenResetToken = useRef(cameraResetToken)
  const coarsePointer = useMemo(() => window.matchMedia?.('(pointer: coarse)')?.matches ?? false, [])
  const registerHitTarget = useCallback((object) => {
    if (!object) return undefined
    hitTargets.current = [...hitTargets.current, object]
    return () => {
      hitTargets.current = hitTargets.current.filter((item) => item !== object)
    }
  }, [])
  const registerPhotoTarget = useCallback((object) => {
    if (!object) return undefined
    photoTargets.current = [...photoTargets.current, object]
    return () => {
      photoTargets.current = photoTargets.current.filter((item) => item !== object)
    }
  }, [])
  const registerLiftTarget = useCallback((object) => {
    if (!object) return undefined
    liftTargets.current = [...liftTargets.current, object]
    return () => {
      liftTargets.current = liftTargets.current.filter((item) => item !== object)
    }
  }, [])
  const baseHeight = useMemo(
    () => mode === 'outside' ? 0 : Math.max(0, (project.floors || []).findIndex((floor) => floor.id === floorId)) * FLOOR_HEIGHT,
    [project.floors, floorId, mode],
  )
  useEffect(() => {
    if (mode === 'walk') return
    hoveredPhoto.current = null
    onHoverPhoto?.(null)
    hoveredLift.current = null
    onHoverLift?.(null)
    if (nearLift.current) {
      nearLift.current = false
      onElevatorProximity?.(false)
    }
  }, [mode, onHoverPhoto, onHoverLift, onElevatorProximity])
  const maxDepth = Math.max(MALL_ROW_DEPTH, ...project.shops.map((shop) => getShopWorldPosition(project, shop)[2] + shopDepth(shop) / 2))
  mallViewDepth.current = maxDepth
  const floorShops = project.shops.filter((shop) => getShopWorldPosition(project, shop)[1] === baseHeight)

  const startElevatorRide = useCallback((targetFloorId = null) => {
    const list = project.floors?.length ? project.floors : [{ id: 'floor-1', name: 'Ground floor' }]
    if (list.length < 2 || ride.current) return
    const currentIndex = Math.max(0, list.findIndex((floor) => floor.id === floorId))
    const requested = targetFloorId ? list.findIndex((floor) => floor.id === targetFloorId) : -1
    const nextIndex = requested >= 0 ? requested : (currentIndex + 1) % list.length
    if (nextIndex === currentIndex) return
    const inside = Math.abs(movement.current[0] - ELEVATOR.x) < ELEVATOR.cabHalf - 0.14
      && Math.abs(movement.current[2] - ELEVATOR.z) < ELEVATOR.cabHalf - 0.14
    ride.current = {
      t: 0,
      fromY: movement.current[1],
      toY: nextIndex * FLOOR_HEIGHT + 1.7,
      duration: LIFT_TRAVEL_SECONDS,
      entry: inside ? 1 : 0,
      startX: movement.current[0],
      startZ: movement.current[2],
    }
    skipReset.current = true
    onElevatorArrive?.(list[nextIndex].id)
  }, [floorId, onElevatorArrive, project.floors])

  /* The HUD reaches the ride directly through this ref: no state round trip,
   * so a floor button works the moment it is pressed. */
  useEffect(() => {
    onElevatorRideReady?.(startElevatorRide)
    return () => onElevatorRideReady?.(null)
  }, [onElevatorRideReady, startElevatorRide])

  useEffect(() => {
    if (seenResetToken.current !== cameraResetToken) {
      seenResetToken.current = cameraResetToken
      savedEditView.current = null
    }
  }, [cameraResetToken])

  useEffect(() => {
    if (skipReset.current) {
      skipReset.current = false
      return
    }
    /* A fresh mount (token 0) keeps the saved spot instead of snapping back to
     * the entrance. Any mode switch or reset increments the token. */
    if (cameraResetToken === 0) {
      if ((mode === 'walk' || mode === 'outside') && initialView?.walk) {
        velocity.current = [0, 0, 0]
        verticalSpeed.current = 0
        camera.position.set(...movement.current)
        camera.rotation.order = 'YXZ'
        camera.rotation.y = rotation.current.yaw
        camera.rotation.x = rotation.current.pitch
        camera.updateMatrixWorld()
        return
      }
      if (mode === 'editor' && savedEditView.current) return
    }
    if (mode === 'walk') {
      movement.current = [0, baseHeight + 1.7, SPAWN_Z]
      camera.position.set(...movement.current)
      rotation.current = { yaw: 0, pitch: 0 }
      return
    }
    if (mode === 'outside') {
      /* Step out onto the forecourt facing the entrance. */
      movement.current = [0, 1.7, -34]
      velocity.current = [0, 0, 0]
      verticalSpeed.current = 0
      camera.position.set(...movement.current)
      rotation.current = { yaw: Math.PI, pitch: 0 }
      return
    }
    if (!savedEditView.current) {
      /* A three-quarter overview from the entrance shows the atrium, the
       * galleries and the escalators at once; it is also a useful place to
       * start orbiting from. */
      const topY = (floors.length - 1) * FLOOR_HEIGHT + 4.5
      /* Axial cutaway from beyond the far end: the atrium stays open down the
       * middle at any floor count, unlike a side view where the slabs stack. */
      const overview = [0, topY + 3.5, Math.max(26, mallLength * 0.64)]
      const target = [0, baseHeight + 1.4, 2]
      camera.position.set(...overview)
      camera.lookAt(...target)
      savedEditView.current = { position: overview, target }
    }
    rotation.current = { yaw: 0, pitch: 0 }
  }, [camera, cameraResetToken, mode, baseHeight])

  useEffect(() => {
    if (!destination || mode !== 'walk') {
      route.current = []
      onNavigationComplete()
      return
    }
    const [x, y, z] = destination
    const targetHeight = y + 1.7
    if (Math.abs(movement.current[1] - targetHeight) > FLOOR_HEIGHT / 2) movement.current = [0, targetHeight, SPAWN_Z]
    velocity.current = [0, 0, 0]
    route.current = [[movement.current[0], z], [x, z]]
    rotation.current = { yaw: 0, pitch: 0 }
  }, [camera, destinationToken, destination, baseHeight, mode, onNavigationComplete])

  useEffect(() => {
    const down = (event) => {
      keys.current[event.code] = true
      if (event.code === 'Space' && (mode === 'walk' || mode === 'outside') && document.pointerLockElement === gl.domElement && movement.current[1] <= baseHeight + 1.72) {
        verticalSpeed.current = 6.4
        event.preventDefault()
      }
      if (event.code === 'KeyE' && mode === 'walk') {
        if (hoveredPhoto.current) {
          const open = hoveredPhoto.current.userData.onOpen
          hoveredPhoto.current = null
          onHoverPhoto?.(null)
          open?.()
        } else if (hoveredLift.current) {
          const targetFloorId = hoveredLift.current.userData.floorId
          hoveredLift.current = null
          onHoverLift?.(null)
          startElevatorRide(targetFloorId)
        } else if (hoveredShelf.current) onInteract(hoveredShelf.current)
        else if (Math.hypot(movement.current[0] - ELEVATOR.x, movement.current[2] - ELEVATOR.z) < 3.4) startElevatorRide()
      }
    }
    const up = (event) => { keys.current[event.code] = false }
    const mouse = (event) => {
      if (mode === 'editor' || document.pointerLockElement !== gl.domElement) return
      rotation.current.yaw -= event.movementX * 0.002
      rotation.current.pitch = Math.max(-1.3, Math.min(1.3, rotation.current.pitch - event.movementY * 0.002))
    }
    const requestLock = (event) => {
      /* A centred poster takes priority over grabbing the mouse. */
      if (hoveredPhoto.current) {
        const open = hoveredPhoto.current.userData.onOpen
        hoveredPhoto.current = null
        onHoverPhoto?.(null)
        open?.()
        return
      }
      if (hoveredLift.current) {
        const targetFloorId = hoveredLift.current.userData.floorId
        hoveredLift.current = null
        onHoverLift?.(null)
        startElevatorRide(targetFloorId)
        return
      }
      if (mode !== 'editor' && !coarsePointer && !(suppressPointerLock?.current && Date.now() - suppressPointerLock.current < 500) && !event.target.closest('button, input, aside, header')) {
        try {
          gl.domElement.requestPointerLock?.()?.catch(onPointerLockError)
        } catch (error) {
          onPointerLockError(error)
        }
      }
    }
    const lockChange = () => {
      const locked = document.pointerLockElement === gl.domElement
      onPointerLockChange(locked)
      if (locked && route.current.length) {
        route.current = []
        onNavigationComplete()
      }
      if (!locked && hoveredShelf.current) {
        hoveredShelf.current = null
        onHoverShelf(null)
      }
    }
    let touchId = null
    let touchX = 0
    let touchY = 0
    const touchStart = (event) => {
      if (!coarsePointer || mode === 'editor' || !event.touches.length) return
      if (route.current.length) {
        route.current = []
        onNavigationComplete()
      }
      touchId = event.touches[0].identifier
      touchX = event.touches[0].clientX
      touchY = event.touches[0].clientY
    }
    const touchMove = (event) => {
      if (touchId === null) return
      const touch = Array.from(event.touches).find((item) => item.identifier === touchId)
      if (!touch) return
      rotation.current.yaw -= (touch.clientX - touchX) * 0.005
      rotation.current.pitch = Math.max(-1.2, Math.min(1.2, rotation.current.pitch - (touch.clientY - touchY) * 0.005))
      touchX = touch.clientX
      touchY = touch.clientY
      if (event.cancelable) event.preventDefault()
    }
    const touchEnd = () => { touchId = null }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('mousemove', mouse)
    gl.domElement.addEventListener('touchstart', touchStart, { passive: true })
    gl.domElement.addEventListener('touchmove', touchMove, { passive: false })
    gl.domElement.addEventListener('touchend', touchEnd)
    gl.domElement.addEventListener('touchcancel', touchEnd)
    gl.domElement.addEventListener('click', requestLock)
    document.addEventListener('pointerlockchange', lockChange)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousemove', mouse)
      gl.domElement.removeEventListener('touchstart', touchStart)
      gl.domElement.removeEventListener('touchmove', touchMove)
      gl.domElement.removeEventListener('touchend', touchEnd)
      gl.domElement.removeEventListener('touchcancel', touchEnd)
      gl.domElement.removeEventListener('click', requestLock)
      document.removeEventListener('pointerlockchange', lockChange)
      if (document.pointerLockElement === gl.domElement) document.exitPointerLock?.()
    }
  }, [gl, mode, baseHeight, coarsePointer, onInteract, onHoverShelf, onHoverPhoto, onPointerLockChange, onPointerLockError, onNavigationComplete, suppressPointerLock, startElevatorRide])

  useFrame((_, delta) => {
    if (mode === 'editor') return
    const locked = document.pointerLockElement === gl.domElement
    const active = locked || coarsePointer
    camera.rotation.order = 'YXZ'
    camera.rotation.y = rotation.current.yaw
    camera.rotation.x = rotation.current.pitch
    const step = Math.min(delta, 0.04)
    /* A lift ride glides the camera into the cab and up to the next floor. */
    if (ride.current) {
      const journey = ride.current
      journey.t = Math.min(1, journey.t + step / journey.duration)
      const eased = journey.t * journey.t * (3 - 2 * journey.t)
      /* Slide into the cab, then let the rider walk around it while it
       * travels. The camera never leaves the car and never snaps to a fixed
       * pose, so you can look out of the glass on the way up. */
      if (journey.entry < 1) {
        journey.entry = Math.min(1, journey.entry + step / 0.55)
        const entry = journey.entry * journey.entry * (3 - 2 * journey.entry)
        movement.current[0] = journey.startX + (ELEVATOR.x - journey.startX) * entry
        movement.current[2] = journey.startZ + (ELEVATOR.z - journey.startZ) * entry
      } else {
        const rideForward = Number(Boolean(keys.current.KeyW)) + Number(Boolean(keys.current.ArrowUp)) - Number(Boolean(keys.current.KeyS)) - Number(Boolean(keys.current.ArrowDown)) + (walkInput?.current.forward || 0)
        const rideSide = Number(Boolean(keys.current.KeyD)) + Number(Boolean(keys.current.ArrowRight)) - Number(Boolean(keys.current.KeyA)) - Number(Boolean(keys.current.ArrowLeft)) + (walkInput?.current.side || 0)
        const rideLength = Math.hypot(rideForward, rideSide) || 1
        const rideYaw = rotation.current.yaw
        const rideSpeed = 1.75
        movement.current[0] += ((-Math.sin(rideYaw) * rideForward) + Math.cos(rideYaw) * rideSide) / rideLength * rideSpeed * step
        movement.current[2] += ((-Math.cos(rideYaw) * rideForward) - Math.sin(rideYaw) * rideSide) / rideLength * rideSpeed * step
        const inset = ELEVATOR.cabHalf - 0.2
        movement.current[0] = Math.max(ELEVATOR.x - inset, Math.min(ELEVATOR.x + inset, movement.current[0]))
        movement.current[2] = Math.max(ELEVATOR.z - inset, Math.min(ELEVATOR.z + inset, movement.current[2]))
      }
      movement.current[1] = journey.fromY + (journey.toY - journey.fromY) * eased
      velocity.current = [0, 0, 0]
      verticalSpeed.current = 0
      camera.rotation.order = 'YXZ'
      camera.position.set(...movement.current)
      camera.updateMatrixWorld()
      if (journey.t >= 1 && journey.entry >= 1) {
        movement.current[1] = journey.toY
        ride.current = null
      }
      return
    }
    if (!movement.current.every(Number.isFinite)) {
      movement.current = [0, baseHeight + 1.7, SPAWN_Z]
      velocity.current = [0, 0, 0]
      verticalSpeed.current = 0
    }
    if (!locked && route.current.length) {
      let nextWaypoint = route.current[0]
      let deltaX = nextWaypoint[0] - movement.current[0]
      let deltaZ = nextWaypoint[1] - movement.current[2]
      let distance = Math.hypot(deltaX, deltaZ)
      while (route.current.length && distance < 0.12) {
        route.current.shift()
        nextWaypoint = route.current[0]
        if (!nextWaypoint) break
        deltaX = nextWaypoint[0] - movement.current[0]
        deltaZ = nextWaypoint[1] - movement.current[2]
        distance = Math.hypot(deltaX, deltaZ)
      }
      if (!route.current.length) {
        rotation.current = { yaw: 0, pitch: 0 }
        camera.rotation.y = 0
        onNavigationComplete()
        return
      }
      const stepDistance = Math.min(distance, 7.4 * Math.min(delta, 0.25))
      movement.current[0] += deltaX / distance * stepDistance
      movement.current[2] += deltaZ / distance * stepDistance
      rotation.current.yaw = Math.atan2(-deltaX, -deltaZ)
      camera.rotation.y = rotation.current.yaw
      camera.position.set(...movement.current)
      camera.updateMatrixWorld()
      return
    }
    if (!active) {
      /* Gravity still applies when the mouse is released over the atrium, so a
       * rider who steps off the gallery never stays suspended in mid-air. */
      if (mode === 'walk' && baseHeight > 0 && Math.abs(movement.current[0]) < 3.4) {
        verticalSpeed.current -= 15 * step
        movement.current[1] = Math.max(1.7, movement.current[1] + verticalSpeed.current * step)
        if (movement.current[1] <= 1.701 && !fallReported.current) {
          fallReported.current = true
          skipReset.current = true
          onFloorLanded?.(floors[0]?.id || 'floor-1')
        }
        camera.position.set(...movement.current)
        camera.updateMatrixWorld()
      }
      return
    }
    const forward = Number(Boolean(keys.current.KeyW)) + Number(Boolean(keys.current.ArrowUp)) - Number(Boolean(keys.current.KeyS)) - Number(Boolean(keys.current.ArrowDown)) + (walkInput?.current.forward || 0)
    const side = Number(Boolean(keys.current.KeyD)) + Number(Boolean(keys.current.ArrowRight)) - Number(Boolean(keys.current.KeyA)) - Number(Boolean(keys.current.ArrowLeft)) + (walkInput?.current.side || 0)
    const length = Math.hypot(forward, side) || 1
    const speed = keys.current.ShiftLeft || keys.current.ShiftRight ? 7.4 : 4.4
    const yaw = rotation.current.yaw
    const desiredX = ((-Math.sin(yaw) * forward) + Math.cos(yaw) * side) / length * speed
    const desiredZ = ((-Math.cos(yaw) * forward) - Math.sin(yaw) * side) / length * speed
    const blend = Math.min(1, step * 9)
    velocity.current[0] += (desiredX - velocity.current[0]) * blend
    velocity.current[2] += (desiredZ - velocity.current[2]) * blend
    if (!forward && !side) {
      velocity.current[0] *= Math.max(0, 1 - step * 8)
      velocity.current[2] *= Math.max(0, 1 - step * 8)
    }
    const nextX = movement.current[0] + velocity.current[0] * step
    const nextZ = movement.current[2] + velocity.current[2] * step
    const limitZ = maxDepth + 5
    const blocked = (x, z) => {
      /* The glass balustrade is waist-high: walk into it and you stop, but a
       * jump carries you over the edge and into the atrium. */
      if (mode === 'walk' && baseHeight > 0 && movement.current[1] < baseHeight + 1.95
        && Math.abs(movement.current[0]) > 3.42 && Math.abs(x) <= 3.42) return true
      if (mode === 'outside') {
        if (Math.abs(x) > 168 || z < -190 || z > 46) return true
        /* The mall itself is solid right out to its outer walls, apart from the
         * doorway you just walked through. */
        const doorway = Math.abs(x) < 2.6
        return Math.abs(x) < 23 && z > -10.9 && z < mallLength - 9.6 && !doorway
      }
      /* Leave room for the entrance doors so the forecourt stays reachable. */
      const exiting = Math.abs(x) < 2.6 && z > -13.4
      if (Math.abs(x) > 13.6 || (z < -9.5 && !exiting) || z > limitZ) return true
      return floorShops.some((shop) => {
        const [shopX, , shopZ] = getShopWorldPosition(project, shop)
        const depth = shopDepth(shop)
        const halfDepth = depth / 2
        const localX = x - shopX
        const localZ = z - shopZ
        if (Math.abs(localX) > 4.5) return false
        const facingCorridor = shopX < 0 ? localX > 0 : localX < 0
        if (Math.abs(localX) > 3.44 && Math.abs(localX) < 3.94 && Math.abs(localZ) < halfDepth) {
          return !(facingCorridor && Math.abs(localZ) < SHOP_ENTRY_HALF_WIDTH)
        }
        if (Math.abs(Math.abs(localZ) - halfDepth) < 0.3 && Math.abs(localX) < 4.4) return true
        return shop.aisles.some((aisle, aisleIndex) => aisle.shelves.some((shelf, shelfIndex) => {
          const shelfX = shopX + getShelfLocalX(shelfIndex, aisle.shelves.length)
          const shelfZ = shopZ + getAisleLocalZ(aisleIndex, shop.aisles.length)
          return Math.abs(x - shelfX) < 0.8 && Math.abs(z - shelfZ) < 0.4
        }))
      })
    }
    if (!blocked(nextX, movement.current[2])) movement.current[0] = nextX
    else velocity.current[0] = 0
    if (!blocked(movement.current[0], nextZ)) movement.current[2] = nextZ
    else velocity.current[2] = 0
    /* Over the atrium on an upper floor there is no slab underfoot: gravity
     * takes over and the rider lands back on the ground-floor atrium. */
    const overAtrium = mode === 'walk' && baseHeight > 0 && Math.abs(movement.current[0]) < 3.4
    const floorY = overAtrium ? 1.7 : baseHeight + 1.7
    verticalSpeed.current -= 15 * step
    movement.current[1] = Math.max(floorY, movement.current[1] + verticalSpeed.current * step)
    if (movement.current[1] === floorY) verticalSpeed.current = 0
    if (overAtrium && movement.current[1] <= 1.701 && !fallReported.current) {
      fallReported.current = true
      skipReset.current = true
      onFloorLanded?.(floors[0]?.id || 'floor-1')
    }
    if (!overAtrium) fallReported.current = false
    /* The doorway is the only threshold: walk through it and you are on the
     * hillside, walk back and you are in the mall. No separate mode switch. */
    if (mode === 'walk' && baseHeight === 0 && Math.abs(movement.current[0]) < 3 && movement.current[2] < -11.8) {
      skipReset.current = true
      onStepOutside?.()
    } else if (mode === 'outside' && Math.abs(movement.current[0]) < 3 && movement.current[2] > -10.1) {
      skipReset.current = true
      onStepInside?.()
    }
    camera.position.set(...movement.current)
    camera.updateMatrixWorld()
    if (mode !== 'walk') return
    raycastElapsed.current += step
    if (raycastElapsed.current >= 0.08) {
      raycastElapsed.current = 0
      raycaster.setFromCamera(raycastCenter, camera)
      /* A poster within arm's reach is what the reticle is on. The mesh is the
       * stable key: its onOpen handler is rebuilt on every parent render. */
      const photoHit = raycaster.intersectObjects(photoTargets.current, false)[0]
      const photoMesh = photoHit && photoHit.distance < 4.6 && photoHit.object?.userData?.onOpen ? photoHit.object : null
      if (photoMesh !== hoveredPhoto.current) {
        hoveredPhoto.current = photoMesh
        onHoverPhoto?.(photoMesh ? photoMesh.userData.photoName || 'Scheduled photo' : null)
      }
      const liftHit = raycaster.intersectObjects(liftTargets.current, false)[0]
      const liftMesh = liftHit && liftHit.distance < 4.8 && liftHit.object?.userData?.floorId ? liftHit.object : null
      if (liftMesh !== hoveredLift.current) {
        hoveredLift.current = liftMesh
        onHoverLift?.(liftMesh ? liftMesh.userData.floorName || 'Lift' : null)
      }
      const hit = raycaster.intersectObjects(hitTargets.current, false)[0]
      const info = hit ? (hit.object.userData.shelfInfos ? hit.object.userData.shelfInfos[hit.instanceId] : null) : null
      if ((info?.id || null) !== (hoveredShelf.current?.id || null)) {
        hoveredShelf.current = info || null
        onHoverShelf(info || null)
      }
    }
  })

  /* Show the lift floor panel whenever the visitor is standing near the shaft,
   * even while they are not holding the mouse. */
  useFrame((_, delta) => {
    if (mode !== 'walk') return
    proximityElapsed.current += Math.min(delta, 0.05)
    if (proximityElapsed.current < 0.3) return
    proximityElapsed.current = 0
    const near = Math.hypot(movement.current[0] - ELEVATOR.x, movement.current[2] - ELEVATOR.z) < 4.6
    if (near !== nearLift.current) {
      nearLift.current = near
      onElevatorProximity?.(near)
    }
  })

  /* Persist the current spot a few times a minute so a refresh lands here. */
  const viewSaveElapsed = useRef(0)
  useFrame((_, delta) => {
    if (!onViewChange) return
    viewSaveElapsed.current += delta
    if (viewSaveElapsed.current < 1.2) return
    viewSaveElapsed.current = 0
    if (mode === 'editor') {
      if (savedEditView.current) onViewChange({ mode, floorId, orbit: savedEditView.current })
      return
    }
    onViewChange({
      mode,
      floorId,
      walk: { position: [...movement.current], yaw: rotation.current.yaw, pitch: rotation.current.pitch },
    })
  })

  const shops = project.shops || []
  const visibleShops = shops.filter((shop) => !hiddenShops.includes(shop.id)
    && (mode === 'editor' || getShopWorldPosition(project, shop)[1] === baseHeight))
  const rows = Math.max(1, ...shops.map((shop) => Math.floor((shops.filter((item) => getShopWorldPosition(project, item)[1] === getShopWorldPosition(project, shop)[1]).findIndex((item) => item.id === shop.id)) / 2) + 1))
  const mallLength = Math.max(34, rows * MALL_ROW_DEPTH + 13)
  const floors = project.floors?.length ? project.floors : [{ id: 'floor-1', name: 'Ground floor' }]
  const graphics = getGraphicsPreset(quality)
  const shadowsEnabled = graphics.shadows
  const pointerStart = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const down = (event) => { pointerStart.current = { x: event.clientX, y: event.clientY } }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
  /* Orbit drags end in a click, so only a near-stationary press picks a wall. */
  const pickWall = useCallback((surface, event) => {
    if (mode !== 'editor' || !onPickWall || !event) return
    if (Math.hypot(event.clientX - pointerStart.current.x, event.clientY - pointerStart.current.y) > 6) return
    onPickWall(surface)
  }, [mode, onPickWall])
  const wallPickHandler = mode === 'editor' ? pickWall : null

  return <>
    <ContextGuard onLost={onContextLost} />
    <color attach="background" args={[sky.background]} />
    <fog attach="fog" args={mode === 'outside' ? [sky.fogColor, 90, 1500] : [sky.fogColor, sky.fogNear, sky.fogFar]} />
    {graphics.softShadows && <SoftShadows size={26} samples={9} focus={0.7} />}
    <SceneEnvironmentIntensity value={graphics.environmentIntensity} />
    {graphics.environmentMap && sky.environment > 0 && <SceneErrorBoundary silent>
      <Suspense fallback={null}>
        <Environment
          files="/environments/leadenhall_market_1k.hdr"
          background={false}
          resolution={quality === 'high' ? 256 : 128}
        />
      </Suspense>
    </SceneErrorBoundary>}
    {!(graphics.environmentMap && sky.environment > 0) && <SceneErrorBoundary silent>
      <RoomFallbackEnvironment />
    </SceneErrorBoundary>}
    <ambientLight intensity={sky.ambient * (quality === 'low' ? 1.22 : 1)} color={sky.ambientColor} />
    <hemisphereLight args={[sky.hemiSky, sky.hemiGround, sky.hemiIntensity]} />
    <directionalLight
      position={sky.sunPosition}
      intensity={sky.sunIntensity * (quality === 'low' ? 1.12 : 1)}
      color={sky.sunColor}
      castShadow={shadowsEnabled}
      shadow-mapSize={[graphics.shadowMapSize, graphics.shadowMapSize]}
      shadow-camera-left={-55}
      shadow-camera-right={55}
      shadow-camera-top={55}
      shadow-camera-bottom={-55}
      shadow-camera-near={1}
      shadow-camera-far={110}
      shadow-bias={-0.0004}
      shadow-normalBias={0.028}
    />
    {/* daylight bounce from the skylight, strongest under the glazing */}
    {graphics.skylightLights > 0 && Array.from({ length: graphics.skylightLights }, (_, index) => {
      const span = Math.max(16, mallLength - 24)
      const z = -6 + (span / Math.max(1, graphics.skylightLights - 1)) * index
      return <pointLight
        key={`skylight-bounce-${index}`}
        position={[0, (floors.length - 1) * FLOOR_HEIGHT + 3.4, z]}
        intensity={quality === 'high' ? 24 : 16}
        distance={22}
        decay={2}
        color={sky.phase === 'night' ? '#9fb6d6' : '#e8f2ff'}
      />
    })}
    <MallExterior sky={sky} quality={quality} mallLength={mallLength} floors={floors} project={project} showEnvelope={mode === 'outside'} weather={weather} season={season} viewpoint={viewpoint} />
    <MallShell project={project} floors={floors} mallLength={mallLength} showRoof={mode !== 'editor'} night={sky.phase === 'night'} onPickWall={wallPickHandler} quality={quality} neon={neon} />
    <MallInterior
      project={project}
      floors={floors}
      mallLength={mallLength}
      quality={quality}
      showCeiling={mode !== 'editor'}
      night={sky.phase === 'night'}
    />
    <AtriumGarden mallLength={mallLength} />
    <DirectoryTotems mallLength={mallLength} floors={floors} />
    <GlassElevator floors={floors} floorId={floorId} quality={quality} night={sky.phase === 'night'} registerLiftTarget={registerLiftTarget} />
    {visibleShops.map((shop) => <Shop
      key={shop.id}
      project={project}
      shop={shop}
      position={getShopWorldPosition(project, shop)}
      selectedShelfId={selectedShelfId}
      onSelectShelf={onSelectShelf}
      onHoverShelf={(target) => { hoveredShelf.current = target; onHoverShelf(target) }}
      registerHitTarget={registerHitTarget}
      registerPhotoTarget={registerPhotoTarget}
      displaysByShelf={displaysByShelf}
      imagesById={imagesById}
      quality={quality}
      showCeiling={mode !== 'editor'}
      onOpenPhoto={onOpenPhoto}
      onPickWall={wallPickHandler}
      neon={neon}
    />)}
    {mode === 'editor'
      ? <ArchitecturalCamera baseHeight={baseHeight} mallLength={mallLength} viewRef={savedEditView} resetKey={cameraResetToken} topY={(floors.length - 1) * FLOOR_HEIGHT + 4.5} />
      : null}
    {graphics.postProcessing && <SceneErrorBoundary silent>
      <EffectComposer multisampling={0} enableNormalPass>
        <SSAO samples={8} radius={0.14} intensity={9} luminanceInfluence={0.55} color="black" />
        <Bloom intensity={0.22} luminanceThreshold={0.92} luminanceSmoothing={0.25} mipmapBlur />
        <Vignette eskil={false} offset={0.16} darkness={0.4} />
      </EffectComposer>
    </SceneErrorBoundary>}
  </>
}

function DisplayScheduleModal({ project, selected, schedule, image, draft, recommendation, onClose, onSave }) {
  const schedules = project.displaySchedules || []
  const [shopId, setShopId] = useState(draft?.shopId || schedule?.shopId || selected?.shopId || project.shops?.[0]?.id || '')
  const currentShop = project.shops.find((item) => item.id === shopId)
  const [aisleNumber, setAisleNumber] = useState(draft?.aisleNumber ?? schedule?.aisleNumber ?? selected?.aisleNumber ?? currentShop?.aisles[0]?.number ?? 1)
  const currentAisle = currentShop?.aisles.find((item) => item.number === Number(aisleNumber))
  const [targetShelfId, setTargetShelfId] = useState(draft?.shelfId || schedule?.shelfId || selected?.id || currentAisle?.shelves[0]?.id || '')
  const [startDate, setStartDate] = useState(draft?.startDate || schedule?.startDate || localDateInputValue())
  const [endDate, setEndDate] = useState(schedule?.endDate || '')
  const [slot, setSlot] = useState(() => {
    const preferred = draft?.slot ?? schedule?.slot
    return preferred === undefined ? firstFreeSlot(schedules, targetShelfId, startDate, schedule?.id) : normalizeSlot(preferred)
  })
  const takenSlots = getTakenSlots(schedules, targetShelfId, startDate, schedule?.id)
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const filePreview = useMemo(() => file ? URL.createObjectURL(file) : null, [file])
  useEffect(() => () => { if (filePreview) URL.revokeObjectURL(filePreview) }, [filePreview])
  const previewSrc = filePreview || image?.src
  const shelfLabel = (item) => `Shelf ${String(item.number).padStart(2, '0')}`

  const pickShelf = (nextShelfId, date = startDate) => {
    setTargetShelfId(nextShelfId)
    setSlot(firstFreeSlot(schedules, nextShelfId, date, schedule?.id))
  }
  const handleShopChange = (nextShopId) => {
    const nextShop = project.shops.find((item) => item.id === nextShopId)
    const nextAisle = nextShop?.aisles[0]
    setShopId(nextShopId)
    setAisleNumber(nextAisle?.number || 1)
    pickShelf(nextAisle?.shelves[0]?.id || '')
  }
  const handleAisleChange = (nextNumber) => {
    const nextAisle = currentShop?.aisles.find((item) => item.number === Number(nextNumber))
    setAisleNumber(Number(nextNumber))
    pickShelf(nextAisle?.shelves[0]?.id || '')
  }
  const handleDateChange = (nextDate) => {
    setStartDate(nextDate)
    setSlot(firstFreeSlot(schedules, targetShelfId, nextDate, schedule?.id))
  }
  const applyRecommendation = () => {
    if (!recommendation) return
    const nextShop = project.shops.find((item) => item.id === recommendation.shopId)
    const nextAisle = nextShop?.aisles.find((item) => item.number === recommendation.aisleNumber) || nextShop?.aisles[0]
    const nextShelf = nextAisle?.shelves[0]
    if (!nextShop || !nextAisle || !nextShelf) return
    setShopId(nextShop.id)
    setAisleNumber(nextAisle.number)
    setTargetShelfId(nextShelf.id)
    setStartDate(recommendation.startDate)
    setSlot(recommendation.slot === null || recommendation.slot === undefined
      ? firstFreeSlot(schedules, nextShelf.id, recommendation.startDate, schedule?.id)
      : recommendation.slot)
  }
  const handleFile = (event) => {
    const nextFile = event.target.files?.[0] || null
    event.target.value = ''
    setError('')
    if (!nextFile) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(nextFile.type)) {
      setFile(null)
      setError('Choose a JPG, PNG, or WEBP image.')
      return
    }
    if (!nextFile.size || nextFile.size > MAX_IMAGE_SIZE_BYTES) {
      setFile(null)
      setError('Images must be smaller than 10 MB.')
      return
    }
    setFile(nextFile)
  }
  const submit = async (event) => {
    event.preventDefault()
    if (!isValidScheduleRange(startDate, endDate)) {
      setError('End date must be the same as or later than the start date.')
      return
    }
    if (!schedule && !file) {
      setError('Choose an image to schedule.')
      return
    }
    if (schedule && !file && !image) {
      setError('The saved image is unavailable. Choose a replacement image.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave({ shopId, aisleNumber: Number(aisleNumber), shelfId: targetShelfId, slot, startDate, endDate }, file)
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this display.')
      setSaving(false)
    }
  }

  return <div className="modal-backdrop schedule-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}>
    <form className="schedule-modal" onSubmit={submit}>
      <button className="modal-close" type="button" onClick={onClose} disabled={saving}><X size={18} /></button>
      <span className="eyebrow"><ImagePlus size={14} /> DATE-BASED SHELF DISPLAY</span>
      <h2>{schedule ? 'Edit scheduled image.' : 'Schedule a display.'}</h2>
      <p>Choose an image and a shelf. It will appear in the mall automatically on its start date.</p>
      <div className="schedule-form-grid">
        <div className="schedule-image-field">
          <label className="property-label">PROMOTIONAL IMAGE</label>
          <label className="image-drop-zone">
            {previewSrc ? <img src={previewSrc} alt="Promotional display preview" /> : <span className="image-drop-icon"><Upload size={19} /></span>}
            <b>{file?.name || (image ? 'Replace image' : 'Choose an image')}</b>
            <small>JPG, PNG, or WEBP · up to 10 MB</small>
            <input aria-label="Promotional image" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={handleFile} />
          </label>
        </div>
        <div className="schedule-destination">
          <label className="property-label" htmlFor="display-shop">SHOP</label>
          <select id="display-shop" value={shopId} onChange={(event) => handleShopChange(event.target.value)}>{project.shops.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <label className="property-label" htmlFor="display-aisle">AISLE</label>
          <select id="display-aisle" value={aisleNumber} onChange={(event) => handleAisleChange(event.target.value)}>{currentShop?.aisles.map((item) => <option key={item.id} value={item.number}>Aisle {String(item.number).padStart(2, '0')}</option>)}</select>
          <label className="property-label" htmlFor="display-shelf">SHELF</label>
          <select id="display-shelf" value={targetShelfId} onChange={(event) => pickShelf(event.target.value)}>{currentAisle?.shelves.map((item) => <option key={item.id} value={item.id}>{shelfLabel(item)}</option>)}</select>
        </div>
      </div>
      <div className="slot-field">
        <span className="property-label">SHELF PANEL <small>{SHELF_SLOT_COUNT} PANELS PER SHELF</small></span>
        <div className="slot-grid" role="group" aria-label="Panel position on this shelf">
          {Array.from({ length: SHELF_SLOT_COUNT }, (_, index) => {
            const taken = takenSlots.has(index)
            return <button
              key={index}
              type="button"
              className={`slot-cell${slot === index ? ' slot-cell-active' : ''}${taken ? ' slot-cell-taken' : ''}`}
              aria-pressed={slot === index}
              aria-label={`Panel ${index + 1}${taken ? ', already used on this date' : ''}`}
              title={taken ? `Panel ${index + 1} is already used on this date` : `Panel ${index + 1}`}
              onClick={() => setSlot(index)}
            >{index + 1}</button>
          })}
        </div>
        <small className="slot-hint">{takenSlots.size} of {SHELF_SLOT_COUNT} panels on this shelf already hold an image on this date, so several images can share one shelf.</small>
      </div>
      {recommendation && <div className="schedule-recommendation">
        <span className="eyebrow"><Sparkles size={12} /> RECOMMENDED FOR YOU</span>
        <p>{recommendation.reason}</p>
        <button type="button" className="schedule-suggestion" onClick={applyRecommendation}>
          <span>
            <b>{recommendation.shopName} · Aisle {String(recommendation.aisleNumber).padStart(2, '0')}</b>
            <small>{recommendation.slot === null ? 'Next free panel' : `Panel ${recommendation.slot + 1}`} · starts {formatScheduleDate(recommendation.startDate)}</small>
          </span>
          <Check size={14} />
        </button>
      </div>}
      <div className="schedule-date-grid">
        <label><span>VISIBLE FROM</span><input aria-label="Visible from" type="date" required value={startDate} onChange={(event) => handleDateChange(event.target.value)} /></label>
        <label><span>VISIBLE UNTIL <small>OPTIONAL</small></span><input aria-label="Visible until" type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
      </div>
      {error && <div className="schedule-error" role="alert">{error}</div>}
      <div className="schedule-modal-footer"><span><span className="status-dot" />Stored on this device</span><div><button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : schedule ? 'Save changes' : 'Schedule image'} <Check size={15} /></button></div></div>
    </form>
  </div>
}

function formatScheduleDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

const wallpaperName = (id) => WALLPAPERS.find((preset) => preset.id === id)?.name || id

function ScheduledDisplayList({ schedules, imagesById, project, selectedDate, activeSlots, onEdit, onDelete, onGo, onPreview }) {
  if (!schedules.length) return <div className="display-empty"><ImagePlus size={21} /><b>No scheduled displays yet.</b><span>Upload a promotional image and choose the shelf, panel and dates for it to appear.</span></div>
  return <div className="display-schedule-list">{schedules.map((schedule) => {
    const image = imagesById.get(schedule.imageId)
    const location = getScheduleLocation(project, schedule.shelfId)
    const panel = normalizeSlot(schedule.slot)
    const inDateRange = schedule.startDate <= selectedDate && (!schedule.endDate || schedule.endDate >= selectedDate)
    const livePanels = activeSlots.get(schedule.shelfId) || []
    const active = livePanels.some((item) => item.id === schedule.id)
    const state = active
      ? 'VISIBLE ON SELECTED DATE'
      : inDateRange
        ? `PANEL ${panel + 1} USED BY NEWER IMAGE`
        : schedule.startDate > selectedDate ? 'SCHEDULED' : 'ENDED'
    const stateClass = active ? 'display-state display-state-live' : inDateRange ? 'display-state display-state-overridden' : schedule.startDate > selectedDate ? 'display-state' : 'display-state display-state-ended'
    return <article className="scheduled-display-card" key={schedule.id}>
      <button type="button" className="scheduled-display-preview" title={image ? 'Open this photo in 3D' : undefined} aria-label={image ? `Open ${image.name} in the 3D photo viewer` : 'No image available'} onClick={() => image && onPreview?.({
        src: image.src,
        name: image.name,
        shopName: location?.shop.name,
        aisleNumber: location?.aisle.number,
        shelfNumber: location?.shelf.number,
        startDate: schedule.startDate,
        endDate: schedule.endDate,
      })}>{image ? <img src={image.src} alt={image.name} /> : <ImagePlus size={18} />}</button>
      <div className="scheduled-display-info">
        <b title={image?.name || 'Saved display'}>{image?.name || schedule.imageName || 'Saved display'}</b>
        <span>{location ? `${location.shop.name} · Aisle ${String(location.aisle.number).padStart(2, '0')} · Shelf ${String(location.shelf.number).padStart(2, '0')} · Panel ${panel + 1}` : 'Shelf no longer exists'}</span>
        <span>{formatScheduleDate(schedule.startDate)}{schedule.endDate ? ` — ${formatScheduleDate(schedule.endDate)}` : ' — No end date'}</span>
        <em className={stateClass}>{state}</em>
        {schedule.shared && <em className="display-state display-state-shared">SHARED · {String(schedule.author || 'A visitor').toUpperCase()}</em>}
      </div>
      <div className="scheduled-display-actions"><button title="Walk to this shelf" aria-label={`Walk to the shelf showing ${image?.name || 'this image'}`} onClick={() => onGo(schedule)}><MapPin size={14} /></button>{!schedule.shared && <button title="Edit or reschedule" aria-label={`Edit ${image?.name || 'scheduled image'}`} onClick={() => onEdit(schedule)}><Pencil size={14} /></button>}<button title={schedule.shared && !schedule.canDelete ? 'Only the person who uploaded this photo can delete it' : schedule.shared ? 'Delete this shared photo for every device' : 'Delete image and scheduled display'} aria-label={`Delete ${image?.name || 'scheduled image'}`} disabled={Boolean(schedule.shared) && !schedule.canDelete} onClick={() => onDelete(schedule)}><Trash2 size={14} /></button></div>
    </article>
  })}</div>
}

function TouchWalkPad({ input }) {
  const bind = (key, value) => ({
    onPointerDown: (event) => { event.preventDefault(); input.current[key] = value },
    onPointerUp: () => { input.current[key] = 0 },
    onPointerCancel: () => { input.current[key] = 0 },
    onPointerLeave: () => { input.current[key] = 0 },
  })
  return <div className="touch-walk" aria-label="Touch walk controls">
    <button className="touch-walk-up" {...bind('forward', 1)} aria-label="Walk forward">▲</button>
    <button className="touch-walk-left" {...bind('side', -1)} aria-label="Step left">◀</button>
    <button className="touch-walk-back" {...bind('forward', -1)} aria-label="Walk back">▼</button>
    <button className="touch-walk-right" {...bind('side', 1)} aria-label="Step right">▶</button>
  </div>
}

function ShelfWelcomeModal({ project, target, onPlace, onEdit, onClose }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const choose = (event) => {
    const nextFile = event.target.files?.[0] || null
    event.target.value = ''
    setError('')
    if (!nextFile) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(nextFile.type)) {
      setError('Choose a JPG, PNG, or WEBP image.')
      return
    }
    if (!nextFile.size || nextFile.size > MAX_IMAGE_SIZE_BYTES) {
      setError('Images must be smaller than 10 MB.')
      return
    }
    setFile(nextFile)
    setPreview(URL.createObjectURL(nextFile))
  }
  const place = async () => {
    if (!file || saving) return
    setSaving(true)
    setError('')
    try {
      await onPlace(file)
    } catch (placeError) {
      setError(placeError.message || 'Your photo could not be saved. Try another image.')
      setSaving(false)
    }
  }
  const targetLabel = target
    ? `${target.shop.name} · Aisle ${String(target.aisle.number).padStart(2, '0')} · Shelf ${String(target.shelf.number).padStart(2, '0')}`
    : 'First available shelf'
  return <div className="welcome-backdrop">
    <div className="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <button className="welcome-close" onClick={onClose} disabled={saving} aria-label="Close"><X size={18} /></button>
      <span className="eyebrow"><ImagePlus size={13} /> YOUR FIRST DISPLAY</span>
      <h2 id="welcome-title">Give a shelf a face.</h2>
      <p>Add one photo and it appears on a shelf in {target?.shop.name || project.name}, ready to find when you walk in.</p>
      <div className="welcome-body">
        <label className={`welcome-portrait${preview ? ' welcome-portrait-filled' : ''}`}>
          {preview
            ? <img src={preview} alt="Your shelf photo preview" />
            : <span className="welcome-portrait-empty"><Upload size={22} /><b>Choose a portrait</b><small>JPG, PNG or WEBP · up to 10 MB</small></span>}
          {preview && <span className="welcome-portrait-change"><Upload size={13} /> Change photo</span>}
          <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={choose} aria-label="Choose a photo for the shelf" disabled={saving} />
        </label>
        <div className="welcome-side">
          <div className="welcome-target"><span>GOES TO</span><b>{targetLabel}</b></div>
          {error && <p className="schedule-error" role="alert">{error}</p>}
          <button className="button button-primary welcome-place" onClick={place} disabled={!file || saving}>{saving ? 'Placing your photo…' : 'Place it on the shelf'} <ArrowRight size={15} /></button>
          <button className="welcome-edit" onClick={onEdit} disabled={saving}><Pencil size={13} /> Edit my mall instead</button>
          <button className="welcome-skip" onClick={onClose} disabled={saving}>Just look around first</button>
        </div>
      </div>
    </div>
  </div>
}

function WeatherGlyph({ kind }) {
  if (kind === 'rain') return <CloudRain size={15} />
  if (kind === 'snow') return <CloudSnow size={15} />
  if (kind === 'fog') return <CloudFog size={15} />
  if (kind === 'storm') return <CloudLightning size={15} />
  if (kind === 'clear') return <Sun size={15} />
  return <CloudSun size={15} />
}

export default function MallEditor({ project, onBack, onUpdate }) {
  const restoredView = useMemo(() => loadView(project.id), [project.id])
  const restoredSelection = useMemo(() => {
    if (!restoredView?.selectedShelfId) return null
    const location = getScheduleLocation(project, restoredView.selectedShelfId)
    return location ? {
      id: location.shelf.id,
      shopId: location.shop.id,
      shopName: location.shop.name,
      aisleNumber: location.aisle.number,
      shelfNumber: location.shelf.number,
    } : null
  }, [project, restoredView])
  const [selected, setSelected] = useState(restoredSelection)
  const [mode, setMode] = useState(() => restoredView?.mode || 'walk')
  const [managerView, setManagerView] = useState(false)
  const [leftOpen, setLeftOpen] = useState(false)
  /* The mall opens as a game: no topbar, no timeline, no inspector. The studio
     tools are one tap away behind Build. */
  const [studioOpen, setStudioOpen] = useState(false)
  /* Phones start with every panel closed so the mall itself is the whole screen. */
  const [rightOpen, setRightOpen] = useState(() => Boolean(restoredSelection) && !(window.matchMedia?.('(max-width: 900px)')?.matches ?? false))
  const [hiddenShops, setHiddenShops] = useState([])
  const [activeDate, setActiveDate] = useState(localDateInputValue)
  const [comparisonDate, setComparisonDate] = useState(localDateInputValue)
  const [followingToday, setFollowingToday] = useState(true)
  const [cameraResetToken, setCameraResetToken] = useState(0)
  const [directoryQuery, setDirectoryQuery] = useState('')
  const [activeFloorId, setActiveFloorId] = useState(() => {
    const savedFloorId = restoredView?.floorId
    return project.floors?.some((floor) => floor.id === savedFloorId) ? savedFloorId : project.floors?.[0]?.id || 'floor-1'
  })
  const [directoryShelfId, setDirectoryShelfId] = useState(project.shops?.[0]?.aisles?.[0]?.shelves?.[0]?.id || '')
  const [destinationToken, setDestinationToken] = useState(0)
  const [destination, setDestination] = useState(null)
  const [hoveredShelf, setHoveredShelf] = useState(null)
  const [hoveredPhotoName, setHoveredPhotoName] = useState(null)
  const [hoveredLiftName, setHoveredLiftName] = useState(null)
  const [nearLift, setNearLift] = useState(false)
  const [liftPanelOpen, setLiftPanelOpen] = useState(false)
  const elevatorRideRef = useRef(null)
  const [pointerLocked, setPointerLocked] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [pointerLockError, setPointerLockError] = useState('')
  const [navigatingTo, setNavigatingTo] = useState('')
  const [scheduleModal, setScheduleModal] = useState(null)
  const [operationError, setOperationError] = useState('')
  const [sceneIssue, setSceneIssue] = useState(null)
  const [sceneKey, setSceneKey] = useState(0)
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    try {
      return localStorage.getItem(`vms.welcome.${project.id}`) !== 'done'
        && !(project.displaySchedules?.length)
    } catch {
      return false
    }
  })
  const [toast, setToast] = useState('')
  const [now, setNow] = useState(() => new Date())
  const [location, setLocation] = useState(loadSkyLocation)
  const [photoViewer, setPhotoViewer] = useState(null)
  const [wallTarget, setWallTarget] = useState('all')
  const shellRef = useRef(null)
  const photoClickRef = useRef(0)
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const handleViewChange = useCallback((view) => {
    saveView(project.id, { ...view, selectedShelfId: selectedRef.current?.id || null })
  }, [project.id])
  const walkInput = useRef({ forward: 0, side: 0 })
  const [quality, setQuality] = useState(() => loadGraphicsPreset() || detectGraphicsPreset())
  const graphics = getGraphicsPreset(quality)
  const recommendedQuality = useMemo(detectGraphicsPreset, [])
  const [graphicsOpen, setGraphicsOpen] = useState(false)
  const coarsePointer = useMemo(() => window.matchMedia?.('(pointer: coarse)')?.matches ?? false, [])
  useEffect(() => {
    try {
      preloadMallAssets()
    } catch {
      // Preloading is optional; every asset has a fallback.
    }
  }, [])
  /* The upload page runs on other devices, so it reads the shelf list from the
     sharing server rather than from this browser's saved project. */
  const shareLayoutKey = useMemo(() => (project.shops || []).map((item) => `${item.id}:${item.floorId}`).join('|'), [project.shops])
  const sharedDisplays = useSharedDisplays(project)
  useEffect(() => {
    if (!sharedDisplays.available) return
    publishSharedLayout(project)
  }, [sharedDisplays.available, shareLayoutKey])
  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(''), 7000)
    return () => window.clearTimeout(timer)
  }, [toast])
  const restoreScene = useCallback(() => {
    setSceneIssue(null)
    setSceneKey((value) => value + 1)
  }, [])
  const [, setHistoryVersion] = useState(0)
  const undoStack = useRef([])
  const redoStack = useRef([])
  const { images, error: imageStorageError, loading: imagesLoading, refresh: refreshImages } = useProjectDisplayImages(project.id)
  const localSchedules = project.displaySchedules || []
  const imageMap = useMemo(() => new Map([...images, ...sharedDisplays.images].map((image) => [image.id, image])), [images, sharedDisplays.images])
  /* Photos uploaded from other devices are read-only here: their record lives
     on the local sharing server, not in this project's saved schedules. */
  const schedules = useMemo(() => [...localSchedules, ...sharedDisplays.schedules], [localSchedules, sharedDisplays.schedules])
  const [profile, setProfile] = useState(loadProfile)
  const updateProfile = useCallback((next) => {
    setProfile(next)
    saveProfile(next)
  }, [])
  const recommendation = useMemo(() => recommend(profile, { project, today: localDateInputValue() }), [profile, project])
  const activeSlots = useMemo(() => getActiveDisplaySlots(schedules, activeDate), [schedules, activeDate])
  const activeDisplayTotal = useMemo(() => countActiveDisplays(schedules, activeDate), [schedules, activeDate])
  const activeDateDisplays = useMemo(() => {
    const entries = []
    activeSlots.forEach((displays) => {
      displays.forEach((schedule) => {
        const location = getScheduleLocation(project, schedule.shelfId)
        if (location) entries.push({ schedule, ...location })
      })
    })
    return entries.sort((a, b) => a.shop.name.localeCompare(b.shop.name) || a.aisle.number - b.aisle.number || a.shelf.number - b.shelf.number || normalizeSlot(a.schedule.slot) - normalizeSlot(b.schedule.slot))
  }, [activeSlots, project])
  const comparisonDisplays = useMemo(() => countActiveDisplays(schedules, comparisonDate), [schedules, comparisonDate])
  const sortedSchedules = useMemo(() => [...schedules].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.shelfId.localeCompare(b.shelfId)), [schedules])
  const shop = project.shops?.find((item) => item.id === selected?.shopId)
  const aisle = shop?.aisles.find((item) => item.number === selected?.aisleNumber)
  const shelf = aisle?.shelves.find((item) => item.id === selected?.id)
  const shelfSchedules = selected ? sortedSchedules.filter((schedule) => schedule.shelfId === selected.id) : []
  const totalShelves = useMemo(() => project.shops?.reduce((count, item) => count + item.aisles.reduce((n, row) => n + row.shelves.length, 0), 0) || 0, [project])
  const floors = project.floors?.length ? project.floors : [{ id: 'floor-1', name: 'Ground floor' }]
  const activeFloor = floors.find((floor) => floor.id === activeFloorId) || floors[0]
  const handleElevatorArrive = useCallback((nextFloorId) => {
    const next = floors.find((floor) => floor.id === nextFloorId)
    setActiveFloorId(nextFloorId)
    setToast(next ? `Lift · ${next.name}` : 'Lift')
  }, [floors])
  const handleElevatorRideReady = useCallback((ride) => {
    elevatorRideRef.current = ride
  }, [])
  const handleFloorLanded = useCallback((nextFloorId) => {
    const next = floors.find((floor) => floor.id === nextFloorId)
    setActiveFloorId(nextFloorId)
    setToast(next ? `Landed on ${next.name}` : 'Landed')
  }, [floors])
  const callElevator = useCallback((nextFloorId) => {
    if (!nextFloorId) return
    const floor = floors.find((item) => item.id === nextFloorId)
    elevatorRideRef.current?.(nextFloorId)
    if (floor) setToast(`Lift · heading to ${floor.name}`)
  }, [floors])
  const viewpoint = useMemo(() => getViewpoint(project.design?.viewpointId), [project.design?.viewpointId])
  const skyMode = project.design?.skyMode || 'auto'
  const live = useLiveEnvironment(location, viewpoint)
  /* Even before a visitor shares a location, the sun rises and sets over the
   * hill the mall is actually looking at. */
  const skyLocation = useMemo(() => location || { latitude: viewpoint.latitude, longitude: viewpoint.longitude }, [location, viewpoint])
  const sky = useMemo(() => applyWeatherToSky(getSkyState(skyMode, now, skyLocation), live.weather), [skyMode, now, skyLocation, live.weather])
  /* Neon ramps in at dusk and is fully on at night. */
  const neonLevel = sky.phase === 'night' ? 1 : sky.phase === 'dusk' ? 0.5 : 0
  const seasonLabel = SEASON_LABELS[live.season] || live.season
  const clockLabel = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const welcomeTarget = useMemo(() => {
    const shopList = project.shops || []
    const targetShop = shopList.find((item) => item.floorId === floors[0]?.id) || shopList[0]
    const targetAisle = targetShop?.aisles?.[0]
    const targetShelf = targetAisle?.shelves?.[0]
    return targetShop && targetAisle && targetShelf ? { shop: targetShop, aisle: targetAisle, shelf: targetShelf } : null
  }, [project.shops, floors])
  const quickUploadTarget = selected || (welcomeTarget ? {
    id: welcomeTarget.shelf.id,
    shopId: welcomeTarget.shop.id,
    shopName: welcomeTarget.shop.name,
    aisleNumber: welcomeTarget.aisle.number,
    shelfNumber: welcomeTarget.shelf.number,
  } : null)
  const allDestinations = (project.shops || []).flatMap((destinationShop) => destinationShop.aisles.flatMap((destinationAisle) => destinationAisle.shelves.map((destinationShelf) => ({
    shop: destinationShop,
    aisle: destinationAisle,
    shelf: destinationShelf,
    floor: floors.find((floor) => floor.id === destinationShop.floorId) || floors[0],
  }))))
  const matchingDestinations = allDestinations.filter(({ shop: destinationShop, aisle: destinationAisle, shelf: destinationShelf, floor }) =>
    `${floor?.name || ''} ${destinationShop.name} aisle ${destinationAisle.number} shelf ${destinationShelf.number} ${destinationShelf.id}`.toLowerCase().includes(directoryQuery.toLowerCase()))
  const directoryDestination = matchingDestinations.find(({ shelf: destinationShelf }) => destinationShelf.id === directoryShelfId) || matchingDestinations[0]
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  useEffect(() => {
    if (!followingToday) return undefined
    const updateDate = () => setActiveDate(localDateInputValue())
    const timer = window.setInterval(updateDate, 60_000)
    document.addEventListener('visibilitychange', updateDate)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateDate)
    }
  }, [followingToday])
  const commitShops = (shops, selection = selected, recordHistory = true) => {
    if (recordHistory) {
      undoStack.current.push(project.shops)
      redoStack.current = []
    }
    onUpdate({ ...project, updatedAt: new Date().toISOString(), shops })
    if (selection) {
      const currentShop = shops.find((item) => item.id === selection.shopId)
      const currentAisle = currentShop?.aisles.find((row) => row.number === selection.aisleNumber)
      const currentShelf = currentAisle?.shelves.find((unit) => unit.id === selection.id)
      if (currentShelf) setSelected({ ...selection, ...currentShelf, products: currentShelf.products || [] })
      else setSelected(null)
    }
    setHistoryVersion((value) => value + 1)
  }
  const restoreHistory = (source, destination) => {
    const previous = source.current.pop()
    if (!previous) return
    destination.current.push(project.shops)
    commitShops(previous, selected, false)
  }
  const duplicateShelf = () => {
    if (!selected) return
    const targetShop = project.shops.find((item) => item.id === selected.shopId)
    const targetAisle = targetShop?.aisles.find((row) => row.number === selected.aisleNumber)
    if (!targetAisle || targetAisle.shelves.length >= 4) return addAisle(targetShop)
    const nextNumber = Math.max(...targetAisle.shelves.map((unit) => unit.number)) + 1
    const newShelf = {
      ...shelf,
      id: `${selected.shopId}-aisle-${selected.aisleNumber}-shelf-${nextNumber}`,
      number: nextNumber,
      products: (shelf?.products || []).map((product) => ({ ...product, id: crypto.randomUUID(), name: `${product.name || 'Product'} copy` })),
    }
    const shops = project.shops.map((item) => item.id !== selected.shopId ? item : {
      ...item,
      aisles: item.aisles.map((row) => row.number !== selected.aisleNumber ? row : { ...row, shelves: [...row.shelves, newShelf] }),
    })
    commitShops(shops, { ...selected, ...newShelf, shelfNumber: nextNumber })
  }
  const createAisle = (shop, aisleNumber) => ({
    id: `${shop.id}-aisle-${aisleNumber}`,
    number: aisleNumber,
    shelves: [1, 2, 3].map((number) => ({
      id: `${shop.id}-aisle-${aisleNumber}-shelf-${number}`,
      number,
      width: 1.8,
      height: 1.65,
      depth: 0.48,
      products: [],
    })),
  })
  const addAisle = (targetShop = shop) => {
    if (!targetShop) return
    const aisleNumber = Math.max(0, ...targetShop.aisles.map((item) => item.number)) + 1
    const nextAisle = createAisle(targetShop, aisleNumber)
    const shops = project.shops.map((item) => item.id === targetShop.id ? { ...item, aisles: [...item.aisles, nextAisle] } : item)
    commitShops(shops, { ...nextAisle.shelves[0], id: nextAisle.shelves[0].id, shopId: targetShop.id, shopName: targetShop.name, aisleNumber, shelfNumber: 1 })
  }
  const addShelfSection = () => {
    const selectedShop = project.shops.find((item) => item.id === selected?.shopId)
    const selectedAisle = selectedShop?.aisles.find((row) => row.number === selected?.aisleNumber)
    if (!selectedShop || !selectedAisle) return
    if (selectedAisle.shelves.length >= 4) return addAisle(selectedShop)
    const number = Math.max(0, ...selectedAisle.shelves.map((item) => item.number)) + 1
    const newShelf = { id: `${selectedShop.id}-aisle-${selectedAisle.number}-shelf-${number}`, number, width: 1.8, height: 1.65, depth: 0.48, products: [] }
    const shops = project.shops.map((item) => item.id !== selectedShop.id ? item : {
      ...item,
      aisles: item.aisles.map((row) => row.number !== selectedAisle.number ? row : { ...row, shelves: [...row.shelves, newShelf] }),
    })
    commitShops(shops, { ...newShelf, shopId: selectedShop.id, shopName: selectedShop.name, aisleNumber: selectedAisle.number, shelfNumber: number })
  }
  const addShop = () => {
    const floorId = activeFloor?.id || 'floor-1'
    const shopNumber = (project.shops || []).length + 1
    const newShopId = `shop-${crypto.randomUUID()}`
    const newShop = {
      id: newShopId,
      name: `New Retailer ${shopNumber}`,
      floorId,
      aisles: [1, 2, 3].map((number) => createAisle({ id: newShopId }, number)),
    }
    const shops = [...(project.shops || []), newShop]
    onUpdate({ ...project, updatedAt: new Date().toISOString(), shops })
    setActiveFloorId(floorId)
    const first = newShop.aisles[0].shelves[0]
    setSelected({ ...first, shopId: newShop.id, shopName: newShop.name, aisleNumber: 1, shelfNumber: first.number })
    setHistoryVersion((value) => value + 1)
  }
  const addFloor = () => {
    const number = floors.length + 1
    const floor = { id: `floor-${crypto.randomUUID()}`, name: number === 2 ? 'Upper floor' : `Floor ${number}` }
    const nextProject = { ...project, updatedAt: new Date().toISOString(), floors: [...floors, floor] }
    setActiveFloorId(floor.id)
    const shopNumber = (project.shops || []).length + 1
    const newShopId = `shop-${crypto.randomUUID()}`
    const newShop = {
      id: newShopId,
      name: `New Retailer ${shopNumber}`,
      floorId: floor.id,
      aisles: [1, 2, 3].map((aisleNumber) => createAisle({ id: newShopId }, aisleNumber)),
    }
    onUpdate({ ...nextProject, shops: [...project.shops, newShop] })
    setSelected(null)
    setDestination(null)
  }
  const navigateToShelf = (targetShop, targetAisle, targetShelf) => {
    if (!targetShop || !targetAisle || !targetShelf) return
    const position = getShelfWorldPosition(project, targetShop, targetAisle, targetShelf)
    setActiveFloorId(targetShop.floorId || floors[0]?.id || 'floor-1')
    setDestination([position[0], position[1], position[2] + 2.4])
    setDestinationToken((value) => value + 1)
    setNavigatingTo(`${targetShop.name} · Aisle ${String(targetAisle.number).padStart(2, '0')} · Shelf ${String(targetShelf.number).padStart(2, '0')}`)
    setSelected({ ...targetShelf, id: targetShelf.id, shopId: targetShop.id, shopName: targetShop.name, aisleNumber: targetAisle.number, shelfNumber: targetShelf.number })
    setMode('walk')
    setManagerView(false)
  }
  const jumpToDate = (date) => {
    if (!date) return
    setActiveDate(date)
    setFollowingToday(date === localDateInputValue())
    const matches = []
    getActiveDisplaySlots(schedules, date).forEach((displays) => {
      displays.forEach((schedule) => {
        const location = getScheduleLocation(project, schedule.shelfId)
        if (location) matches.push(location)
      })
    })
    if (!matches.length) {
      setToast(`No shelf images are showing on ${formatScheduleDate(date)}.`)
      return
    }
    matches.sort((a, b) => a.shop.name.localeCompare(b.shop.name) || a.aisle.number - b.aisle.number || a.shelf.number - b.shelf.number)
    const first = matches[0]
    setToast(`${matches.length} image${matches.length === 1 ? '' : 's'} on ${formatScheduleDate(date)} — walking to ${first.shop.name}, aisle ${first.aisle.number}.`)
    navigateToShelf(first.shop, first.aisle, first.shelf)
  }
  const goToSchedule = (schedule) => {
    const location = getScheduleLocation(project, schedule.shelfId)
    if (!location) {
      setToast('That shelf no longer exists in this mall.')
      return
    }
    navigateToShelf(location.shop, location.aisle, location.shelf)
  }
  const chooseWallpaper = (wallpaperId, surfaceId = wallTarget) => {
    const design = applyWallFinish(project.design, surfaceId, wallpaperId)
    onUpdate({ ...project, updatedAt: new Date().toISOString(), design })
    updateProfile(learnFromWallpaper(profile, wallpaperId))
    const surface = WALL_SURFACES.find((item) => item.id === surfaceId) || WALL_SURFACES[0]
    setToast(surfaceId === 'all'
      ? `${wallpaperName(wallpaperId)} now finishes every wall.`
      : `${wallpaperName(wallpaperId)} is now on the ${surface.name.toLowerCase()}.`)
  }
  const chooseFloorFinish = (floorFinishId) => {
    onUpdate({ ...project, updatedAt: new Date().toISOString(), design: { ...(project.design || {}), floorFinishId } })
    setToast(`${getFloorFinish(floorFinishId).name} now runs under the whole mall and every shop.`)
  }
  const pickWall = useCallback((surfaceId) => {
    setWallTarget(surfaceId)
    setSelected(null)
    setManagerView(false)
    setRightOpen(true)
    setLeftOpen(false)
    const surface = WALL_SURFACES.find((item) => item.id === surfaceId)
    setToast(`${surface?.name || 'Wall'} picked — choose a finish for it on the right.`)
  }, [])
  /* Stepping through the doors switches the outdoor lighting and skyline on;
   * stepping back in returns to the mall. Triggered by walking, not a button. */
  const stepOutside = useCallback(() => {
    setDestination(null)
    setSelected(null)
    setMode('outside')
    setToast(`You stepped out at ${viewpoint.name} in the ${viewpoint.area}. Walk back through the doors to return.`)
  }, [viewpoint])
  const stepInside = useCallback(() => {
    setDestination(null)
    setMode('walk')
    setToast('Back inside the mall.')
  }, [])
  const chooseSky = (mode) => {
    onUpdate({ ...project, updatedAt: new Date().toISOString(), design: { ...(project.design || {}), skyMode: mode } })
  }
  const chooseViewpoint = (viewpointId) => {
    const next = getViewpoint(viewpointId)
    onUpdate({ ...project, updatedAt: new Date().toISOString(), design: { ...(project.design || {}), viewpointId } })
    setToast(`The mall now looks out on ${next.name} in the ${next.area}.`)
  }
  const requestLocation = () => {
    if (!navigator.geolocation) {
      setToast('This browser cannot share a location — the sky keeps following your clock.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude }
        setLocation(next)
        saveSkyLocation(next)
        setToast('The sky, sunrise, season and live weather now follow your location.')
      },
      () => setToast('Location was not shared — the sky keeps following your device clock.'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
    )
  }
  const clearAllDisplays = async () => {
    if (!localSchedules.length || !window.confirm('Remove every shelf image and its saved image file from this mall?')) return
    onUpdate({ ...project, updatedAt: new Date().toISOString(), displaySchedules: [] })
    setOperationError('')
    try {
      await clearProjectDisplayImages(project.id)
    } catch (error) {
      setOperationError(`The schedules were cleared, but some image files could not be deleted: ${error.message}`)
    }
    refreshImages()
    setManagerView(true)
    setRightOpen(true)
    setToast(sharedDisplays.schedules.length
      ? 'Your shelf images were removed. Photos shared from other devices stay until their uploader deletes them.'
      : 'All shelf images were removed.')
  }
  const saveSchedule = async (draft, file) => {
    const existing = scheduleModal?.schedule
    const previousImageId = existing?.imageId
    const uploaded = file ? await saveDisplayImage(file, project.id) : null
    const destination = getScheduleLocation(project, draft.shelfId)
    if (!destination) {
      if (uploaded) await deleteDisplayImage(uploaded.id)
      throw new Error('The selected shelf no longer exists.')
    }
    const nextSchedule = {
      ...(existing || {}),
      id: existing?.id || crypto.randomUUID(),
      ...draft,
      shopName: destination.shop.name,
      shelfNumber: destination.shelf.number,
      imageId: uploaded?.id || existing.imageId,
      imageName: uploaded?.name || imageMap.get(existing.imageId)?.name || existing.imageName,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const nextSchedules = existing
      ? localSchedules.map((item) => item.id === existing.id ? nextSchedule : item)
      : [...localSchedules, nextSchedule]
    onUpdate({ ...project, updatedAt: new Date().toISOString(), displaySchedules: nextSchedules })
    if (!existing) updateProfile(learnFromSchedule(profile, draft))
    setOperationError('')
    setScheduleModal(null)
    setSelected({ ...destination.shelf, id: destination.shelf.id, shopId: destination.shop.id, shopName: destination.shop.name, aisleNumber: destination.aisle.number, shelfNumber: destination.shelf.number })
    setManagerView(true)
    refreshImages()
    setLeftOpen(false)
    setRightOpen(true)
    if (uploaded && previousImageId && previousImageId !== uploaded.id && !nextSchedules.some((item) => item.id !== nextSchedule.id && item.imageId === previousImageId)) {
      try {
        await deleteDisplayImage(previousImageId)
        refreshImages()
      } catch (error) {
        setOperationError(`The display was updated, but its replaced image could not be removed: ${error.message}`)
      }
    }
  }
  const removeSchedule = async (schedule) => {
    if (schedule.shared) {
      /* A shared photo belongs to the device that uploaded it. */
      if (!schedule.canDelete) {
        setToast('Only the person who uploaded this photo — or the mall owner — can delete it.')
        return
      }
      if (!window.confirm(`Delete “${schedule.imageName}”, uploaded by ${schedule.author || 'a visitor'}? It disappears from every device.`)) return
      try {
        await sharedDisplays.remove(schedule.uploadId)
        setToast('Shared photo deleted.')
      } catch (error) {
        setToast(error.message || 'That shared photo could not be deleted.')
      }
      return
    }
    const imageName = imageMap.get(schedule.imageId)?.name || schedule.imageName || 'this image'
    const otherUses = localSchedules.filter((item) => item.id !== schedule.id && item.imageId === schedule.imageId)
    const prompt = otherUses.length
      ? `Remove the scheduled display for “${imageName}”?`
      : `Delete “${imageName}” and its scheduled display?`
    if (!window.confirm(prompt)) return
    const removeEverywhere = otherUses.length > 0 && window.confirm(
      `This image is used by ${otherUses.length} other scheduled display${otherUses.length === 1 ? '' : 's'}. Delete the saved image and remove all of its other displays too? Choose Cancel to keep those displays and remove only this one.`,
    )
    const nextSchedules = removeDisplaySchedule(localSchedules, schedule.id, removeEverywhere)
    onUpdate({ ...project, updatedAt: new Date().toISOString(), displaySchedules: nextSchedules })
    setOperationError('')
    if (!nextSchedules.some((item) => item.imageId === schedule.imageId)) {
      try {
        await deleteDisplayImage(schedule.imageId)
        refreshImages()
      } catch (error) {
        setOperationError(`The schedule was deleted, but its saved image could not be removed: ${error.message}`)
      }
    }
  }
  const openNewSchedule = (target = selected) => {
    setOperationError('')
    setScheduleModal({ selected: target })
  }
  const openEditSchedule = (schedule) => {
    if (schedule.shared) {
      setToast(schedule.canDelete
        ? 'Shared photos are changed by uploading a new one on the upload page.'
        : 'Only the person who uploaded this photo can change it.')
      return
    }
    setOperationError('')
    setScheduleModal({ schedule, selected: getScheduleLocation(project, schedule.shelfId) && {
      id: schedule.shelfId,
      shopId: schedule.shopId,
      aisleNumber: schedule.aisleNumber,
    } })
  }
  const dismissWelcome = () => {
    try {
      localStorage.setItem(`vms.welcome.${project.id}`, 'done')
    } catch {
      // Private browsing can block storage; the prompt simply reappears next time.
    }
    setWelcomeOpen(false)
  }
  const editFromWelcome = () => {
    dismissWelcome()
    setDestination(null)
    setSelected(null)
    setRightOpen(false)
    setLeftOpen(false)
    setMode('editor')
    setCameraResetToken((value) => value + 1)
  }
  const placeWelcomePhoto = async (file) => {
    const target = welcomeTarget
    if (!target) throw new Error('This mall has no shelf to place your photo on yet.')
    const uploaded = await saveDisplayImage(file, project.id)
    const now = new Date().toISOString()
    const nextSchedule = {
      id: crypto.randomUUID(),
      shopId: target.shop.id,
      shopName: target.shop.name,
      aisleNumber: target.aisle.number,
      shelfId: target.shelf.id,
      shelfNumber: target.shelf.number,
      slot: firstFreeSlot(schedules, target.shelf.id, localDateInputValue()),
      imageId: uploaded.id,
      imageName: uploaded.name,
      startDate: localDateInputValue(),
      endDate: '',
      createdAt: now,
      updatedAt: now,
    }
    onUpdate({ ...project, updatedAt: now, displaySchedules: [...localSchedules, nextSchedule] })
    updateProfile(learnFromSchedule(profile, { shopId: target.shop.id, aisleNumber: target.aisle.number, slot: nextSchedule.slot, startDate: nextSchedule.startDate }))
    refreshImages()
    dismissWelcome()
    setToast(`Your photo is on ${target.shop.name} · Aisle ${String(target.aisle.number).padStart(2, '0')} · Shelf ${String(target.shelf.number).padStart(2, '0')}`)
    setManagerView(false)
    setRightOpen(false)
    setLeftOpen(false)
    navigateToShelf(target.shop, target.aisle, target.shelf)
  }
  const applyGraphicsPreset = (presetId) => {
    const next = saveGraphicsPreset(presetId) || presetId
    setQuality(next)
    setGraphicsOpen(false)
    setToast(`Graphics set to ${GRAPHICS_PRESETS[next].label}. ${GRAPHICS_PRESETS[next].description}`)
  }
  const enterFirstPerson = () => {
    if (document.pointerLockElement) document.exitPointerLock?.()
    setDestination(null)
    setSelected(null)
    setNavigatingTo('')
    setMode('walk')
  }
  const enterArchitectural = () => {
    if (document.pointerLockElement) document.exitPointerLock?.()
    setDestination(null)
    setSelected(null)
    setMode('editor')
  }
  const openStudio = () => setStudioOpen(true)
  const closeStudio = () => {
    setStudioOpen(false)
    setLeftOpen(false)
    setRightOpen(false)
    setGraphicsOpen(false)
  }
  const persistNow = () => onUpdate({ ...project, updatedAt: new Date().toISOString() })
  const resetCamera = () => {
    if (document.pointerLockElement) document.exitPointerLock?.()
    setPointerLocked(false)
    setMode('editor')
    setCameraResetToken((value) => value + 1)
  }
  const handlePointerLockChange = useCallback((locked) => {
    setPointerLocked(locked)
    if (locked) setPointerLockError('')
  }, [])
  const handlePointerLockError = useCallback((error) => setPointerLockError(error.message || 'Mouse lock was denied by the browser.'), [])
  const handleNavigationComplete = useCallback(() => setNavigatingTo(''), [])
  const interactWithShelf = useCallback((item) => {
    setSelected(item)
    setManagerView(false)
    setRightOpen(true)
    setLeftOpen(false)
    document.exitPointerLock?.()
  }, [])
  useEffect(() => {
    const update = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    update()
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return
      }
      /* Full screen the mall itself, not the page around it. The shell holds
         the canvas, the inspector and the upload modals, so a shelf can still
         be opened while nothing else is on screen. */
      const target = shellRef.current || document.documentElement
      if (!target.requestFullscreen) {
        setToast('Full screen is not available in this browser.')
        return
      }
      setLeftOpen(false)
      setRightOpen(false)
      setGraphicsOpen(false)
      setLiftPanelOpen(false)
      await target.requestFullscreen({ navigationUI: 'hide' })
    } catch (error) {
      setToast(error.message || 'Full screen is not available in this browser.')
    }
  }
  const startWalking = () => {
    try {
      document.querySelector('.canvas-container canvas')?.requestPointerLock?.()?.catch((error) => setPointerLockError(error.message || 'Mouse lock was denied by the browser.'))
    } catch (error) {
      setPointerLockError(error.message || 'Mouse lock was denied by the browser.')
    }
  }
  const toggleShop = (id) => setHiddenShops((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
  const openPhoto = useCallback((photo) => {
    photoClickRef.current = Date.now()
    if (document.pointerLockElement) document.exitPointerLock?.()
    setPhotoViewer(photo)
  }, [])
  const executeAssistantAction = (action) => {
    if (!action) return
    if (action.type === 'wallpaper') {
      const wallpaper = WALLPAPERS.find((item) => item.id === action.wallpaperId)
      if (!wallpaper) {
        setToast(`I could not find a wallpaper called “${action.wallpaperId}”.`)
        return
      }
      const surface = WALL_SURFACES.find((item) => item.id === action.surface) || WALL_SURFACES[0]
      chooseWallpaper(wallpaper.id, surface.id)
      return
    }
    if (action.type === 'floor') {
      const finish = FLOOR_FINISHES.find((item) => item.id === action.floorFinishId)
      if (!finish) {
        setToast(`I could not find a floor finish called “${action.floorFinishId}”.`)
        return
      }
      chooseFloorFinish(finish.id)
      return
    }
    if (action.type === 'openSchedule') {
      const location = getScheduleLocation(project, action.draft.shelfId)
      if (!location) {
        setToast('That shelf is not in this mall. Ask me for a shelf that exists.')
        return
      }
      setOperationError('')
      setManagerView(false)
      setScheduleModal({
        draft: action.draft,
        selected: { id: location.shelf.id, shopId: location.shop.id, aisleNumber: location.aisle.number },
      })
      return
    }
    if (action.type === 'navigate') {
      const location = getScheduleLocation(project, action.shelfId)
      if (location) navigateToShelf(location.shop, location.aisle, location.shelf)
      else setToast('That shelf is not in this mall.')
      return
    }
    if (action.type === 'jumpDate') { jumpToDate(action.date); return }
    if (action.type === 'addShop') { addShop(); return }
    if (action.type === 'addFloor') { addFloor(); return }
    if (action.type === 'clearDisplays') { clearAllDisplays(); return }
    if (action.type === 'openManager') { setManagerView(true); setRightOpen(true); setLeftOpen(false); return }
    if (action.type === 'openDesign') {
      if (document.pointerLockElement) document.exitPointerLock?.()
      setSelected(null)
      setManagerView(false)
      setRightOpen(true)
      setLeftOpen(false)
      setMode('editor')
      setCameraResetToken((value) => value + 1)
    }
  }
  return <div ref={shellRef} className={`editor-shell${studioOpen ? '' : ' editor-play'}${!studioOpen && isFullscreen ? ' editor-pure' : ''}`}>
    <header className="editor-topbar">
      <div className="editor-brand"><button className="back-button" onClick={onBack}><ArrowLeft size={17} /></button><span className="editor-divider" /><span className="editor-mark"><span /></span><span className="editor-project-name">{project.name}</span><span className="local-badge"><span /> LOCAL</span></div>
      <div className="editor-center-tools"><button className="toolbar-icon" title="Undo" aria-label="Undo" disabled={!undoStack.current.length} onClick={() => restoreHistory(undoStack, redoStack)}><Undo2 size={17} /></button><button className="toolbar-icon" title="Redo" aria-label="Redo" disabled={!redoStack.current.length} onClick={() => restoreHistory(redoStack, undoStack)}><Redo2 size={17} /></button><span className="editor-divider" /><div className="camera-switch" role="group" aria-label="Camera mode"><button className={`camera-switch-button${mode === 'editor' ? ' camera-switch-active' : ''}`} aria-pressed={mode === 'editor'} title="Architectural camera — orbit, pan and zoom" onClick={enterArchitectural}><Box size={14} /> <span>Architectural</span></button><button className={`camera-switch-button${mode !== 'editor' ? ' camera-switch-active' : ''}`} aria-pressed={mode !== 'editor'} title="First-person camera — eye height, mouse look, WASD, collision" onClick={enterFirstPerson}><Eye size={14} /> <span>First-person</span></button></div></div>
      <div className="editor-top-actions"><button className="editor-play-button" onClick={closeStudio} title="Back to the mall" aria-label="Back to the mall"><Play size={14} /> <span>Play</span></button><span className="save-status"><span />Saved locally</span><button className="editor-save-button" onClick={persistNow}><Save size={15} /> Save</button></div>
    </header>
    {!studioOpen && <div className="play-hud">
      <div className="play-hud-left">
        <button className="play-back" onClick={onBack} aria-label="Leave the mall" title="Leave the mall"><ArrowLeft size={17} /></button>
        <span className="play-title"><b>{project.name}</b><small><span className="live-dot" /> {activeFloor.name} · {mode === 'walk' ? 'Walking' : mode === 'outside' ? 'Outside' : 'Overview'}</small></span>
      </div>
      <div className="play-hud-actions">
        <button className="play-icon" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'} title={isFullscreen ? 'Exit full screen' : 'Full screen'}>{isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
        <button className="play-build" onClick={openStudio}><Wrench size={15} /> <span>Build</span></button>
      </div>
    </div>}
    <div className="editor-workspace">
      {(leftOpen || rightOpen) && <button type="button" className="panel-scrim" aria-label="Close panels" onClick={() => { setLeftOpen(false); setRightOpen(false) }} />}
      {leftOpen && <aside className="editor-sidebar">
        <div className="sidebar-heading"><div><span className="eyebrow">MALL GUIDE</span><h2>Find a place</h2></div><button className="toolbar-icon" onClick={() => setLeftOpen(false)} title="Close guide"><X size={15} /></button></div>
        <div className="destination-panel">
          <label className="destination-search"><Search size={14} /><input value={directoryQuery} onChange={(event) => setDirectoryQuery(event.target.value)} placeholder="Search floors, shops, shelves" aria-label="Search mall destinations" /></label>
          <label className="property-label" htmlFor="destination-shelf">DESTINATION</label>
          <select id="destination-shelf" value={directoryDestination?.shelf.id || ''} onChange={(event) => setDirectoryShelfId(event.target.value)}>
            {matchingDestinations.map(({ floor, shop: destinationShop, aisle: destinationAisle, shelf: destinationShelf }) => <option key={destinationShelf.id} value={destinationShelf.id}>{floor?.name || 'Floor'} · {destinationShop.name} · Aisle {String(destinationAisle.number).padStart(2, '0')} · Shelf {String(destinationShelf.number).padStart(2, '0')}</option>)}
            {!matchingDestinations.length && <option value="">No matching shelves</option>}
          </select>
          <button className="destination-go" disabled={!directoryDestination} onClick={() => navigateToShelf(directoryDestination.shop, directoryDestination.aisle, directoryDestination.shelf)}><ArrowRight size={13} /> Go to shelf</button>
        </div>
        <details className="expansion-menu">
          <summary><Plus size={14} /> Add mall space</summary>
          <div><button onClick={addShop}>Add shop</button><button onClick={addFloor}>Add floor</button></div>
        </details>
      </aside>}
      <main className="viewport-column">
        <div className="viewport-toolbar"><div className="viewport-breadcrumb"><span>{activeFloor.name}</span><ChevronRight size={13} /><b>{selected ? selected.shopName : 'Mall'}</b>{selected && <><ChevronRight size={13} /><b>Aisle {selected.aisleNumber}</b></>}</div><div className="viewport-tools">{!leftOpen && <button className="toolbar-icon viewport-action" aria-label="Open the mall guide" onClick={() => { setLeftOpen(true); setRightOpen(false) }} title="Find a destination"><Layers3 size={16} /><span className="toolbar-label">Guide</span></button>}{!rightOpen && <button className="toolbar-icon viewport-action" aria-label={selected ? 'Open shelf details' : 'Open the mall overview'} onClick={() => { setRightOpen(true); setLeftOpen(false) }} title={selected ? 'Shelf details' : 'Mall overview'}><Settings2 size={16} /><span className="toolbar-label">Details</span></button>}<span className="viewport-divider" /><button className="viewport-icon" title="Customise the mall — wallpapers, shops, shelving" aria-label="Customise the mall" onClick={() => { setSelected(null); setManagerView(false); setRightOpen(true); setLeftOpen(false) }}><Palette size={16} /></button><button className="viewport-icon" title="Reset view" onClick={() => { setDestination(null); setCameraResetToken((value) => value + 1); setMode('walk') }}><RotateCcw size={15} /></button><button className="viewport-icon" title={isFullscreen ? 'Exit full screen' : 'Full screen'} aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'} aria-pressed={isFullscreen} onClick={toggleFullscreen}>{isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button><MusicControl /><span className="viewport-divider" /><div className="graphics-menu-wrap"><button className={`viewport-icon${graphicsOpen ? ' viewport-icon-active' : ''}`} title={`Graphics: ${graphics.label}`} aria-label="Graphics settings" aria-expanded={graphicsOpen} onClick={() => setGraphicsOpen((open) => !open)}><Gauge size={16} /></button>{graphicsOpen && <div className="graphics-menu" role="dialog" aria-label="Graphics settings"><div className="graphics-menu-head"><span className="eyebrow">GRAPHICS</span><b>{graphics.label} quality</b></div><div className="graphics-options">{GRAPHICS_PRESET_ORDER.map((presetId) => {
            const preset = GRAPHICS_PRESETS[presetId]
            return <button key={presetId} className={`graphics-option${quality === presetId ? ' graphics-option-active' : ''}`} aria-pressed={quality === presetId} onClick={() => applyGraphicsPreset(presetId)}><span>{preset.label}{recommendedQuality === presetId && <em>Recommended</em>}</span><small>{preset.description}</small></button>
          })}</div><p className="graphics-note"><Gauge size={12} /> <span>This device is best suited to <b>{GRAPHICS_PRESETS[recommendedQuality].label}</b>. Your choice is remembered on this device.</span></p></div>}</div></div></div>
        <div className="canvas-container">
          {sceneIssue ? <div className="scene-recovery" role="alert">
            <b>{sceneIssue === 'context' ? 'The graphics context was lost' : 'The 3D view stopped rendering'}</b>
            <span>{sceneIssue === 'context' ? 'Browsers drop the WebGL context when GPU memory runs low. Your project, shelves and schedules are safe.' : 'Something interrupted the 3D scene. Your project is safe — restore the view to keep editing.'}</span>
            <button className="button button-primary" onClick={restoreScene}>Restore 3D view</button>
          </div> : <SceneErrorBoundary key={`scene-boundary-${sceneKey}`} onError={() => setSceneIssue('error')}>
            <Canvas
              key={`${sceneKey}-${quality}`}
              shadows={graphics.shadows}
              camera={{ position: [0, 1.7, SPAWN_Z], fov: 74, near: 0.1, far: 2500 }}
              dpr={graphics.dpr}
              gl={{ antialias: graphics.antialias, powerPreference: 'high-performance', stencil: false, toneMapping: ACESFilmicToneMapping, toneMappingExposure: graphics.exposure }}
              performance={{ min: 0.5 }}
            ><Suspense fallback={null}><MallScene project={project} selectedShelfId={selected?.id} onSelectShelf={(item) => {
          if (item.shopEntrance) {
            const targetShop = project.shops.find((unit) => unit.id === item.shopId)
            const targetAisle = targetShop?.aisles.find((unit) => unit.number === item.aisleNumber)
            const targetShelf = targetAisle?.shelves.find((unit) => unit.id === item.id)
            navigateToShelf(targetShop, targetAisle, targetShelf)
          } else {
            setSelected(item)
            setManagerView(false)
            setRightOpen(true)
            setLeftOpen(false)
          }
        }} onHoverShelf={setHoveredShelf} onHoverPhoto={setHoveredPhotoName} onInteract={interactWithShelf} onPointerLockError={handlePointerLockError} onNavigationComplete={handleNavigationComplete} hiddenShops={hiddenShops} mode={mode} floorId={activeFloor.id} cameraResetToken={cameraResetToken} destination={destination} destinationToken={destinationToken} displaysByShelf={activeSlots} imagesById={imageMap} onPointerLockChange={handlePointerLockChange} onContextLost={() => setSceneIssue('context')} quality={quality} walkInput={walkInput} sky={sky} onOpenPhoto={openPhoto} initialView={restoredView} onViewChange={handleViewChange} suppressPointerLock={photoClickRef} onPickWall={pickWall} onElevatorArrive={handleElevatorArrive} neon={neonLevel} season={live.season} weather={live.weather} onElevatorRideReady={handleElevatorRideReady} onElevatorProximity={setNearLift} onHoverLift={setHoveredLiftName} onFloorLanded={handleFloorLanded} onStepOutside={stepOutside} onStepInside={stepInside} viewpoint={viewpoint} /></Suspense></Canvas>
          </SceneErrorBoundary>}
          <div className="viewport-label"><span className={`live-dot${mode === 'outside' ? ' live-dot-outside' : ''}`} /> {mode === 'walk' ? 'FIRST-PERSON WALK' : mode === 'outside' ? viewpointLabel(viewpoint).toUpperCase() : 'ARCHITECTURAL VIEW'} <span className="viewport-label-dot">·</span> {mode === 'outside' ? 'OUTSIDE' : activeFloor.name.toUpperCase()}</div>
          {(mode === 'walk' || mode === 'outside') && (
            <>
              {mode === 'walk' && <>
                <div className={`walk-reticle ${hoveredShelf || hoveredPhotoName ? 'walk-reticle-active' : ''}`} aria-hidden="true"><i /><i /></div>
                <div className="walk-interaction" aria-live="polite">
                  {hoveredPhotoName
                    ? <><b>{hoveredPhotoName}</b><span>Click or press E to open the framed photo</span></>
                    : hoveredLiftName
                    ? <><b>Glass lift · {hoveredLiftName}</b><span>Click or press E to ride to this floor</span></>
                    : hoveredShelf
                    ? <><b>{hoveredShelf.shopName} · Aisle {String(hoveredShelf.aisleNumber).padStart(2, '0')} · Shelf {String(hoveredShelf.shelfNumber).padStart(2, '0')}</b><span>Press E or click to inspect</span></>
                    : navigatingTo
                      ? <><b>ROUTE IN PROGRESS</b><span>{navigatingTo}</span></>
                      : <span>{coarsePointer ? 'Drag to look · tap a shelf' : pointerLocked ? 'Look at a shelf to interact' : 'Click to start walking'}</span>}
                </div>
              </>}
              <div className="walk-hint">
                {mode === 'outside'
                  ? <><b>WASD</b> walk <span /><b>SHIFT</b> run <span /><b>SPACE</b> jump <span /><b>ESC</b> release mouse</>
                  : <><b>WASD</b> move <span /><b>SHIFT</b> sprint <span /><b>SPACE</b> jump <span /><b>E</b> interact <span /><b>LIFT</b> floors {!pointerLocked && <button onClick={() => setLiftPanelOpen(true)}>Choose a floor</button>}{!pointerLocked && <button onClick={startWalking}>Start walking</button>}</>}
              </div>
              {mode === 'walk' && !pointerLocked && (nearLift || liftPanelOpen) && <ElevatorPanel floors={floors} currentFloorId={activeFloor.id} onSelect={callElevator} onClose={() => { setLiftPanelOpen(false); setNearLift(false) }} />}
              {mode === 'outside' && <div className="outside-credit">{viewpoint.credit}</div>}
              <TouchWalkPad input={walkInput} />
              <button type="button" className="mobile-photo-fab" onClick={() => openNewSchedule(quickUploadTarget || undefined)} aria-label="Upload a photo to a shelf">
                <Upload size={15} /><span>Add photo</span>
              </button>
              {pointerLockError && <div className="walk-error" role="alert">{pointerLockError}</div>}
            </>
          )}
          {mode === 'editor' && <div className="editor-wall-hint"><Palette size={13} /> Click a wall to finish that surface</div>}
          {toast && <button className="walk-toast" onClick={() => setToast('')} role="status">{toast}</button>}
        </div>
        <div className="timeline-bar">
          <div className="timeline-title"><CalendarDays size={15} /><span>{followingToday ? 'TODAY' : 'PREVIEW'}</span></div>
          <div className="timeline-track">
            <span className={`timeline-today ${followingToday ? 'timeline-is-live' : ''}`}><i />{activeDisplayTotal} displays</span>
            <div className="timeline-rule" />
          </div>
          <input className="date-picker" type="date" value={activeDate} onChange={(event) => jumpToDate(event.target.value)} title="Filter by date and walk to the matching aisle" aria-label="Filter displays by date" />
          <button className="timeline-add" aria-label="Schedule an image" title="Schedule an image" onClick={() => openNewSchedule()}><Plus size={14} /></button>
          <button className="timeline-manage" aria-label="Manage scheduled images" title="Manage scheduled images" onClick={() => { setManagerView(true); setRightOpen(true); setLeftOpen(false) }}><ImagePlus size={14} /><b>{schedules.length}</b></button>
        </div>
        <div className="viewport-status"><span>{totalShelves} shelves · {project.shops?.length || 0} shops</span><span>{mode === 'walk' ? 'Click to walk · Esc releases mouse' : mode === 'outside' ? `Walk the ${viewpoint.name} viewpoint · Esc releases mouse` : 'Drag to orbit · right-drag to pan · scroll to zoom'}</span><span>{graphics.label} graphics</span></div>
      </main>
      {rightOpen && <aside className="properties-panel">
        <div className="properties-top"><div><span className="eyebrow">INSPECTOR</span><h2>{managerView ? 'Scheduled images' : selected ? 'Shelf details' : 'Mall overview'}</h2></div><div className="sidebar-heading-actions"><button className="mobile-panel-switch" aria-label="Show navigation" onClick={() => { setRightOpen(false); setLeftOpen(true) }}><Layers3 size={15} /></button><button className="toolbar-icon" onClick={() => setRightOpen(false)} title="Hide properties"><X size={15} /></button></div></div>
        {managerView ? <div className="display-manager-content">
          <div className="display-manager-intro"><span className="eyebrow">PROJECT CALENDAR</span><p>Promotional images are shown on their assigned shelf during the selected dates.</p><button className="button button-primary" onClick={() => openNewSchedule()}><Plus size={15} /> Schedule an image</button></div>
          <div className="date-filter">
            <div className="date-filter-heading"><span className="property-label">FILTER BY DATE</span><b>{activeDateDisplays.length} showing</b></div>
            <input type="date" value={activeDate} onChange={(event) => jumpToDate(event.target.value)} aria-label="Filter displays by date" />
            <button className="date-filter-go" onClick={() => jumpToDate(activeDate)} disabled={!activeDateDisplays.length}><MapPin size={12} /> Walk to the aisle <ArrowRight size={12} /></button>
            <div className="date-filter-list">
              {activeDateDisplays.slice(0, 4).map(({ schedule, shop: filterShop, aisle: filterAisle, shelf: filterShelf }) => <button key={schedule.id} onClick={() => navigateToShelf(filterShop, filterAisle, filterShelf)}>
                <span>{filterShop.name}</span>
                <b>Aisle {String(filterAisle.number).padStart(2, '0')} · Shelf {String(filterShelf.number).padStart(2, '0')}</b>
              </button>)}
              {!activeDateDisplays.length && <span className="date-filter-empty">Nothing scheduled for {formatScheduleDate(activeDate)}.</span>}
            </div>
          </div>
          <div className="display-date-compare"><div><span className="property-label">COMPARE MALL DATES</span><p>{activeDisplayTotal} displays on {formatScheduleDate(activeDate)} <span>vs.</span> {comparisonDisplays} on {formatScheduleDate(comparisonDate)}</p></div><input aria-label="Comparison date" type="date" value={comparisonDate} onChange={(event) => setComparisonDate(event.target.value)} /><button onClick={() => {
            setActiveDate(comparisonDate)
            setFollowingToday(comparisonDate === localDateInputValue())
          }}>Preview comparison</button></div>
          {imageStorageError && <p className="schedule-error" role="alert">{imageStorageError}</p>}
          {operationError && <p className="schedule-error" role="alert">{operationError}</p>}
          {imagesLoading ? <div className="display-loading">Loading saved image previews…</div> : <ScheduledDisplayList schedules={sortedSchedules} imagesById={imageMap} project={project} selectedDate={activeDate} activeSlots={activeSlots} onEdit={openEditSchedule} onDelete={removeSchedule} onGo={goToSchedule} onPreview={openPhoto} />}
          <div className="display-manager-footer">
            <button className="clear-displays" onClick={clearAllDisplays} disabled={!localSchedules.length}><Trash2 size={13} /> Remove all shelf images</button>
            <a className="shared-upload-link" href="/upload" target="_blank" rel="noreferrer"><Share2 size={13} /> Upload from another device</a>
            <span className="shared-upload-status">{sharedDisplays.available ? 'Photos uploaded from other devices on this network appear here automatically.' : 'Start the local sharing server to let other devices upload photos to these shelves.'}</span>
          </div>
        </div> : selected ? <div className="inspector-content">
          <div className="selection-card"><div className="selection-symbol"><Box size={19} /></div><div><span>SHELF {String(selected.shelfNumber).padStart(2, '0')}</span><b>{selected.shopName} · Aisle {String(selected.aisleNumber).padStart(2, '0')}</b></div></div>
          <details className="shelf-details"><summary>Technical details</summary><div className="property-value mono-value">{selected.id}</div><div className="dimension-grid"><label><span>WIDTH</span><b>{selected.width || 1.8} <small>m</small></b></label><label><span>HEIGHT</span><b>{selected.height || 1.65} <small>m</small></b></label><label><span>DEPTH</span><b>{selected.depth || 0.48} <small>m</small></b></label></div></details>
          <div className="inspector-section display-shelf-section">
            <div className="inspector-section-heading">SCHEDULED IMAGES <span className="product-counter">{shelfSchedules.length}</span></div>
            <button className="add-display-button" onClick={() => openNewSchedule(selected)}><ImagePlus size={15} /> Schedule an image on this shelf</button>
            {imageStorageError && <p className="schedule-error" role="alert">{imageStorageError}</p>}
            {operationError && <p className="schedule-error" role="alert">{operationError}</p>}
            {imagesLoading ? <div className="display-loading">Loading saved image previews…</div> : <ScheduledDisplayList schedules={shelfSchedules} imagesById={imageMap} project={project} selectedDate={activeDate} activeSlots={activeSlots} onEdit={openEditSchedule} onDelete={removeSchedule} onGo={goToSchedule} onPreview={openPhoto} />}
          </div>
          <details className="inspector-actions-menu"><summary>More shelf actions</summary><div className="inspector-actions"><button onClick={duplicateShelf}><Layers3 size={15} /> Duplicate shelf</button><button onClick={addShelfSection}><Plus size={15} /> Add shelving section</button><button onClick={() => addAisle(shop)}><Plus size={15} /> Add aisle</button></div></details>
        </div> : <div className="overview-content"><div className="overview-card"><span className="overview-icon"><Grid2X2 size={18} /></span><span><b>{project.name}</b><small>{activeFloor.name} · Local mall</small></span></div><div className="overview-stats"><div><b>{project.shops?.length || 0}</b><span>Shops</span></div><div><b>{totalShelves}</b><span>Shelves</span></div></div><details className="overview-shops"><summary>Shops</summary>{project.shops?.map((item) => <div className="overview-shop" key={item.id}><Store size={15} /><span><b>{item.name}</b><small>{item.aisles.length} aisles</small></span><button aria-label={`${hiddenShops.includes(item.id) ? 'Show' : 'Hide'} ${item.name}`} onClick={() => toggleShop(item.id)}>{hiddenShops.includes(item.id) ? <EyeOff size={15} /> : <Eye size={15} />}</button></div>)}</details>
          <div className="inspector-section design-section">
            <div className="inspector-section-heading"><Palette size={12} /> WALLS &amp; FLOOR <span className="product-counter">{countWallOverrides(project.design) ? `${countWallOverrides(project.design)} picked` : 'Whole mall'}</span></div>
            <p className="design-hint">Click a wall in the 3D editor to finish just that surface, or pick one here. “Every wall” repaints the whole mall.</p>
            <div className="finish-surface-list" role="group" aria-label="Pick a wall surface">
              {WALL_SURFACES.map((surface) => <button
                key={surface.id}
                type="button"
                className={`finish-surface${wallTarget === surface.id ? ' finish-surface-active' : ''}`}
                aria-pressed={wallTarget === surface.id}
                title={surface.hint}
                onClick={() => setWallTarget(surface.id)}
              >{surface.name}</button>)}
            </div>
            <div className="wallpaper-grid">
              {WALLPAPERS.map((preset) => {
                const active = getWallFinishId(project.design, wallTarget) === preset.id
                return <button
                  key={preset.id}
                  className={`wallpaper-swatch${active ? ' wallpaper-swatch-active' : ''}`}
                  onClick={() => chooseWallpaper(preset.id, wallTarget)}
                  title={preset.name}
                  aria-pressed={active}
                  aria-label={`Use ${preset.name} on ${WALL_SURFACES.find((surface) => surface.id === wallTarget)?.name || 'this wall'}`}
                >
                  <img src={getWallpaperPreview(preset.id)} alt="" />
                  <b>{preset.name}</b>
                </button>
              })}
            </div>
            <div className="inspector-section-heading floor-heading"><Grid2X2 size={12} /> FLOOR <span className="product-counter">{getFloorFinish(project.design?.floorFinishId).name}</span></div>
            <div className="floor-grid">
              {FLOOR_FINISHES.map((finish) => {
                const active = (project.design?.floorFinishId || 'marble') === finish.id
                return <button
                  key={finish.id}
                  type="button"
                  className={`floor-swatch${active ? ' floor-swatch-active' : ''}`}
                  onClick={() => chooseFloorFinish(finish.id)}
                  aria-pressed={active}
                  title={finish.name}
                >
                  <span style={{ background: finish.swatch }} />
                  <b>{finish.name}</b>
                </button>
              })}
            </div>
          </div>
          <div className="inspector-section sky-section">
            <div className="inspector-section-heading"><Sun size={12} /> OUTSIDE <span className="product-counter">{sky.automatic ? `${sky.name} · ${clockLabel}` : sky.name}</span></div>
            <p className="design-hint">{sky.automatic ? `Following the real sky${location ? ' at your location' : ` over ${viewpoint.name}`}. The entrance, plaza and skyline change with it.` : 'Fixed for this project. Choose Live to follow the real sky again.'}</p>
            {sky.sunTimes && Number.isFinite(sky.sunTimes.sunrise) && <p className="sky-times">Sunrise {formatSunTime(sky.sunTimes.sunrise)} · sunset {formatSunTime(sky.sunTimes.sunset)}</p>}
            <div className="live-weather">
              <div className="live-weather-head">
                <span className="live-weather-icon"><WeatherGlyph kind={live.weather?.kind} /></span>
                <span className="live-weather-copy">
                  <b>{live.weather ? live.weather.label : live.status === 'loading' ? 'Reading the live sky…' : 'Weather unavailable'}</b>
                  <small>{seasonLabel} · {live.usingFallback ? `Live at ${viewpoint.name}` : 'Live at your location'} · {clockLabel}</small>
                </span>
                {live.weather?.temperature != null && <em>{Math.round(live.weather.temperature)}°C</em>}
              </div>
              <div className="live-weather-meta">
                {live.weather && <span>{Math.round(live.weather.windSpeed)} km/h wind</span>}
                {live.weather && <span>{Math.round((live.weather.cloudCover || 0) * 100)}% cloud</span>}
                {live.weather?.precipitation > 0 && <span>{live.weather.precipitation.toFixed(1)} mm</span>}
                <span>{live.weather?.isDay ? 'Daylight' : 'Night'}</span>
              </div>
              <button className="sky-location" onClick={() => live.refresh(true)} disabled={live.status === 'loading'}>
                <RefreshCw size={12} /> {live.status === 'loading' ? 'Updating live conditions…' : 'Refresh live weather'}
              </button>
            </div>
            <div className="sky-grid">
              {SKY_MODES.map((mode) => <button
                key={mode.id}
                className={`sky-mode${skyMode === mode.id ? ' sky-mode-active' : ''}`}
                onClick={() => chooseSky(mode.id)}
                aria-pressed={skyMode === mode.id}
              >{mode.name}</button>)}
            </div>
            <div className="viewpoint-section">
              <div className="viewpoint-heading"><span>VIEW BEYOND THE GLASS</span></div>
              <p className="design-hint">The skyline and the weather belong to a real hill. Walk out through the entrance to stand on it.</p>
              <div className="viewpoint-grid">
                {VIEWPOINTS.map((option) => <button
                  key={option.id}
                  type="button"
                  className={`viewpoint-option${viewpoint.id === option.id ? ' viewpoint-option-active' : ''}`}
                  onClick={() => chooseViewpoint(option.id)}
                  aria-pressed={viewpoint.id === option.id}
                  title={option.summary}
                >
                  <b>{option.name}</b>
                  <small>{option.county}</small>
                </button>)}
              </div>
            </div>
            {sky.automatic && !location && <button className="sky-location" onClick={requestLocation}><MapPin size={12} /> Use my location for sunrise &amp; local weather</button>}
          </div>
        </div>}
      </aside>}
    </div>
    {scheduleModal && <DisplayScheduleModal
      project={project}
      selected={scheduleModal.selected}
      schedule={scheduleModal.schedule}
      image={scheduleModal.schedule ? imageMap.get(scheduleModal.schedule.imageId) : null}
      draft={scheduleModal.draft}
      recommendation={recommendation}
      onClose={() => setScheduleModal(null)}
      onSave={saveSchedule}
    />}
    {welcomeOpen && <ShelfWelcomeModal project={project} target={welcomeTarget} onPlace={placeWelcomePhoto} onEdit={editFromWelcome} onClose={dismissWelcome} />}
    <MallAssistant project={project} selectedShelfId={selected?.id} today={localDateInputValue()} onAction={executeAssistantAction} />
    <PhotoViewer photo={photoViewer} onClose={() => setPhotoViewer(null)} />
  </div>
}
