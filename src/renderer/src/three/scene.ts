// The one Three.js scene the viewer owns: renderer, camera, lights, loop.
// Content modules (pig.ts) add and remove objects; this file never knows
// what they are.

import * as THREE from 'three'

import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import { opaqueOrder } from './drawOrder'
import { readyShaders } from './shaders'

export interface SceneHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /**
   * Called every frame BEFORE `onFrame`, and this is where INPUT is read.
   *
   * One loop and one order: the controls are polled, then the game steps on
   * what they said, in the same frame. There used to be two `requestAnimationFrame`
   * loops that could each have done the reading — this one and the dashboard's —
   * and which of them did it decided what frame a press reached the scene on.
   * The dashboard's only draws (`input/battleInput.ts`).
   */
  onInput: Set<() => void>
  /**
   * Asked FIRST every frame: any answering true holds the frame whole — no
   * input, no step, no picture — and the screen stands as it was. A network
   * battle waiting on another machine (ui/network/battleLink.ts). Its own
   * bookkeeping, the waits' clocks, runs inside the asking.
   */
  holds: Set<() => boolean>
  /** Called every frame with the elapsed seconds since the previous one. */
  onFrame: Set<(delta: number) => void>
  /**
   * Every shader the scene needs as it stands, compiled without holding the
   * thread (three/shaders.ts); rejects when one will not compile. Every frame
   * is held meanwhile, or the next one would draw the scene and wait for them.
   */
  ready(): Promise<void>
  /** Frame `object` (already added to the scene) and start orbiting it. */
  frameObject(object: THREE.Object3D): void
  /** What everything is drawn on. */
  canvas: HTMLCanvasElement
  /** Draw the scene once through another lens. */
  drawThrough(lens: THREE.Camera): void
}

const hosts = new WeakMap<HTMLElement, SceneHost>()

/**
 * The scene `container` is drawn in. `mode` is the size of its picture: the
 * battle's, which the launcher chose and the page scales to the window
 * (index.html, `#battle-canvas`). Left out, the picture is as big as the
 * container, which is what the viewers want.
 */
export function ensureScene(container: HTMLElement, mode: DisplayMode | null = null): SceneHost {
  const existing = hosts.get(container)
  if (existing) return existing

  // preserveDrawingBuffer lets tests read pixels back (docs/testing.md).
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true })
  const size = (): DisplayMode => mode ?? { width: container.clientWidth, height: container.clientHeight }
  // The page's own styles say how big the canvas of a fixed picture is shown.
  const fit = ({ width, height }: DisplayMode): void => renderer.setSize(width, height, mode === null)
  fit(size())
  // A model's see-through faces after its opaque ones, in the opaque pass
  // (three/drawOrder.ts).
  renderer.setOpaqueSort(opaqueOrder)
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x23271d)
  const camera = new THREE.PerspectiveCamera(45, size().width / size().height, 1, 10_000) // near/far refit per object in frameObject
  scene.add(new THREE.AmbientLight(0xffffff, 0.5))
  const sun = new THREE.DirectionalLight(0xffffff, 2)
  sun.position.set(1, 2, 3)
  scene.add(sun)

  const onInput = new Set<() => void>()
  const holds = new Set<() => boolean>()
  const onFrame = new Set<(delta: number) => void>()
  let framed: THREE.Object3D | null = null

  const clock = new THREE.Clock()
  /**
   * The longest step the world is ever advanced by, in seconds.
   *
   * `getDelta` is wall-clock, and a frame that comes late — a stall, or a
   * window the browser stopped drawing — hands the next one however long it
   * waited. (The app's window is never throttled, src/main/index.ts: the
   * battle runs on behind an alt-tab as the exe's does.) A ten-second step
   * runs the whole of a shot inside one pass: play saw it as "я как-то смог 2 раза вызвать выстрел,
   * а цель стояла и не было прожектайла", which is a fuse, a flight and a landing
   * all resolved before anything was drawn.
   *
   * Clamping is not a PAUSE and does not pretend to be one — the world simply
   * misses the time nobody was watching. A real pause is its own job (the thread
   * list in docs/history/status.md), and it has to be a pause in singleplayer
   * and nothing at all in multiplayer, which is play's rule.
   */
  const LONGEST_FRAME = 0.1
  /** When the last frame ran, by either of the two callers below. */
  let ran = performance.now()
  const frame = (): void => {
    ran = performance.now()
    const delta = Math.min(LONGEST_FRAME, clock.getDelta())
    for (const held of holds) if (held()) return
    if (framed) framed.rotation.y += delta * 0.6
    for (const read of onInput) read()
    for (const callback of onFrame) callback(delta)
    renderer.render(scene, camera)
  }
  const animate = (): void => {
    requestAnimationFrame(animate)
    frame()
  }
  animate()
  /**
   * …and a TIMER for when the browser stops giving frames: a MINIMISED window.
   *
   * The original's battle runs on behind the desktop at its usual 25 steps a
   * second (`library/window-focus.md`, 0x47F9F1; docs/facts/pause.md). Even
   * unthrottled (src/main/index.ts), Chromium calls `requestAnimationFrame`
   * about three times a second for a minimised window — MEASURED for #121,
   * the window minimised from the main process: 145 a second shown, 3
   * minimised; e2e/002/alt-tab.spec.ts pins the pace — and with the clamp above the battle would crawl at a third of a second a
   * second. So whenever no frame has run for longer than the exe's own frame
   * (FRAME_SECONDS, 0x48F02B), the timer runs one; while frames come, it does
   * nothing.
   */
  const FRAME_MS = FRAME_SECONDS * 1000
  setInterval(() => {
    if (performance.now() - ran > FRAME_MS) frame()
  }, FRAME_MS)

  if (mode === null) {
    new ResizeObserver(() => {
      const now = size()
      fit(now)
      camera.aspect = now.width / now.height
      camera.updateProjectionMatrix()
    }).observe(container)
  }

  const host: SceneHost = {
    scene,
    camera,
    onInput,
    holds,
    onFrame,
    canvas: renderer.domElement,
    async ready() {
      const compiling = (): boolean => true
      holds.add(compiling)
      try {
        await readyShaders(renderer, scene, camera)
      } finally {
        holds.delete(compiling)
      }
    },
    drawThrough: (lens) => renderer.render(scene, lens),
    frameObject(object) {
      framed = object
      object.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(object)
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3()).length()
      object.position.sub(center)
      // Fit the clip planes to the object — a map is a thousand times the
      // size of a pig, and a fixed far plane clips it into an empty screen.
      camera.near = Math.max(size / 1000, 0.1)
      camera.far = size * 4
      camera.updateProjectionMatrix()
      camera.position.set(0, size * 0.25, size * 0.9)
      camera.lookAt(0, 0, 0)
    }
  }
  hosts.set(container, host)
  return host
}
