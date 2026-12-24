// Snow and rain: the exe's own field of 128 flakes, drawn in the battle's own
// pixels (three/weatherField.ts moves it).
//
// A 2D effect end to end — 0x44FE00 for snow and 0x44FA50 for rain, dispatched
// by mood at 0x44F9B0 (mood 0 snows, mood 5 rains, nothing else does anything).
// Every number is read: `[exe]` `sky/snow-rain.md`.
//
// The field lives on the battle's display mode, 640×480 or the larger size the
// launcher picked (`library/display-mode.md`): a flake is 32 of THOSE pixels,
// so at 1024×768 it is a smaller part of the picture than at 640×480.

import * as THREE from 'three'
import type { Texture } from '../api'
import { flakeOrder } from './addedOrder'
import { ALPHA_CUT } from './modelMesh'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import { SHIPPED_PATCHES } from '../../../lib/game/patches'
import type { Patches } from '../../../lib/game/patches'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import {
  FLAKES,
  LAYERS,
  QUAD_WIDTH,
  cameraAngles,
  fieldSteps,
  imageOf,
  layField,
  layerDepth,
  layerGrey,
  ownStep,
  phaseOf,
  stepField,
  turnDeltas
} from './weatherField'
import type { CameraAngles, Falling, Flake } from './weatherField'

export interface Weather {
  /** Once a frame, after the camera has been moved. */
  draw(delta: number): void
  /** Take the field off the picture, or put it back: a paint check's with and
   * without (three/debug.ts). */
  paint(live: boolean): void
  /** Whether a flake hides what is drawn after it and stands behind it. */
  cut(hides: boolean): void
  /** What a spec can hold it to (three/debug.ts). */
  state(): { kind: Falling; flakes: number; layers: number; onScreen: number; fallen: number }
  /** Where each flake was last drawn, in the field's order, world space: layer `i & 7`. */
  drawn(): { x: number; y: number; z: number }[]
  dispose(): void
}

export interface WeatherParts {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  kind: Falling
  /** `Snow0..3` or `Rain0..3` out of `Language/Tims/<kind>.mtd`. */
  images: Texture[]
  /** The battle's picture, in pixels: what the field is laid over and wrapped
   * by (`[0x520668+0x44C]` × `[+0x450]`). Read once, as the exe lays it once. */
  screen: DisplayMode
  /** Seeds the scatter. The battle's own stream is the ENGINE's and the
   * weather is not on it (lib/game/random.ts), so this is its own. */
  seed: number
  /** Which fixes of the exe's defects run (lib/game/patches.ts). */
  patches: Pick<Patches, 'weatherSeam'>
}

/** What a battle builds its weather with when it says nothing else. */
export const WEATHER_DEFAULTS = { seed: 0x5eed, patches: SHIPPED_PATCHES } as const

function skin(texture: Texture): THREE.DataTexture {
  const map = new THREE.DataTexture(texture.rgba, texture.width, texture.height, THREE.RGBAFormat)
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

/**
 * One material per layer. The dll draws a record of flags 0x20 and 0x40 with
 * SRCBLEND and DESTBLEND both ONE (0x1000EB32..0x1000EB4F) and the texture
 * MODULATEd by the vertex's diffuse grey, so a flake ADDS `texel × g / 255`
 * and never darkens anything (`sky/snow-rain.md` § The colour and the blend).
 * The grey is a byte of the picture, so it is set as an sRGB colour.
 *
 * Each layer is depth-tested at its own distance (§ The depth): the flake is
 * hidden wherever something nearer than that was drawn. It writes that depth
 * where the alpha test passes it, as everything does (0x1000638C; the draw arm
 * 0x1000EB16..0x1000EBF2 sets no depth state), and so hides a mark behind it.
 * Fog never reaches it.
 */
function layerMaterial(kind: Falling, phase: number, maps: THREE.DataTexture[]): THREE.SpriteMaterial {
  const material = new THREE.SpriteMaterial({
    map: maps[imageOf(phase)] ?? null,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: true,
    depthWrite: true,
    alphaTest: ALPHA_CUT,
    sizeAttenuation: false,
    fog: false
  })
  const grey = layerGrey(kind, phase) / 255
  material.color.setRGB(grey, grey, grey, THREE.SRGBColorSpace)
  return material
}

export function buildWeather({ scene, camera, kind, images, screen, seed, patches }: WeatherParts): Weather {
  const maps = images.map(skin)
  const materials = Array.from({ length: LAYERS }, (_, phase) => layerMaterial(kind, phase, maps))

  // `rand()` three times a flake. The exe's own stream at start-up is not
  // reproducible here; what is the exe's is the moduli.
  let roll = seed >>> 0
  const rand = (): number => {
    roll = (roll * 1103515245 + 12345) >>> 0
    return (roll >>> 16) & 0x7fff
  }
  const field: Flake[] = layField(screen, rand)

  const group = new THREE.Group()
  const sprites = field.map((_, i) => {
    const sprite = new THREE.Sprite(materials[phaseOf(i)])
    // Its own and not the group's: a group's comes before every sprite's in three's sort.
    sprite.renderOrder = flakeOrder(i)
    sprite.frustumCulled = false
    group.add(sprite)
    return sprite
  })
  scene.add(group)

  const eye = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const right = new THREE.Vector3()
  const up = new THREE.Vector3()
  /** Last picture's angles, `[view+0x11768]`/`[+0x1176C]` (0x44FA3B, 0x44FA41). */
  let last: CameraAngles | null = null
  /** Real time owed to the exe's picture, which all of this is timed in. */
  let owed = 0
  /** Pixels the fastest flake has fallen with the camera still: measured, not drawn. */
  let fallen = 0

  return {
    draw(delta) {
      camera.updateMatrixWorld()
      camera.getWorldPosition(eye)
      camera.getWorldDirection(forward)
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize()
      up.setFromMatrixColumn(camera.matrixWorld, 1).normalize()

      const now = cameraAngles(forward)
      const steps = fieldSteps(now)

      // Whole pictures; the turn is spent on the first of them, the camera
      // having turned once. The first picture of this battle has no last one
      // to turn from here.
      owed += delta
      let pictures = 0
      while (owed >= FRAME_SECONDS && pictures < 8) {
        owed -= FRAME_SECONDS
        const turned =
          pictures === 0 && last !== null ? turnDeltas(last, now, patches) : { dYaw: 0, dPitch: 0 }
        stepField(field, kind, steps, turned, screen)
        pictures++
      }
      if (pictures > 0) last = now
      fallen += pictures * ownStep(kind, 0, steps).dy

      // A pixel of the picture, at a layer's depth straight ahead.
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360)
      const spriteWidth = (QUAD_WIDTH / screen.width) * 2 * tanHalf * camera.aspect
      const spriteHeight = ((2 * steps.half) / screen.height) * 2 * tanHalf

      // Drawn BETWEEN the exe's pictures: the state stays the exe's integers,
      // and the drawing carries the part of the next step still owed, so the
      // field glides at the window's own rate instead of jumping 25 times a
      // second.
      const into = owed / FRAME_SECONDS
      for (let i = 0; i < FLAKES; i++) {
        const flake = field[i]
        const sprite = sprites[i]
        const depth = layerDepth(phaseOf(i))
        const { dx, dy } = ownStep(kind, i, steps)
        const across = (((flake.x + dx * into) / screen.width) * 2 - 1) * depth * tanHalf * camera.aspect
        const down = (1 - ((flake.y + dy * into) / screen.height) * 2) * depth * tanHalf
        sprite.position.copy(eye).addScaledVector(forward, depth).addScaledVector(right, across).addScaledVector(up, down)
        // `2 × half` tall: square for a level camera, flattened as it tips
        // down, gone under a fall step of 2.
        sprite.visible = steps.half > 0
        sprite.scale.set(spriteWidth, spriteHeight, 1)
      }
    },
    paint(live) {
      group.visible = live
    },
    cut(hides) {
      for (const material of materials) material.depthWrite = hides
    },
    state: () => ({
      kind,
      flakes: field.length,
      layers: LAYERS,
      onScreen: field.filter(
        (one) => one.x >= 0 && one.x <= screen.width && one.y >= 0 && one.y <= screen.height
      ).length,
      fallen
    }),
    drawn: () => sprites.map(({ position: { x, y, z } }) => ({ x, y, z })),
    dispose() {
      scene.remove(group)
      for (const material of materials) material.dispose()
      for (const map of maps) map.dispose()
    }
  }
}
