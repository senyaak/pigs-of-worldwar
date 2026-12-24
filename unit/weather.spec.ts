// The snow and rain: 128 flakes in the battle's own pixels, moved and drawn as
// the exe moves and draws them (three/weatherField.ts, three/weather.ts;
// issue #724). Pure, no Electron: the field is stepped directly, and the
// sprites are read back through the same camera they are laid out for.
//
// Every number is `[exe]` `sky/snow-rain.md` (senyaak/pigs-disasm#465).

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { TO_UNITS } from '../src/lib/game/targetView'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { buildWeather } from '../src/renderer/src/three/weather'
import type { Weather } from '../src/renderer/src/three/weather'
import {
  FLAKES,
  LAYERS,
  cameraAngles,
  classOf,
  fieldSteps,
  layField,
  layerDepth,
  layerGrey,
  ownStep,
  phaseOf,
  stepField,
  turnDeltas
} from '../src/renderer/src/three/weatherField'
import type { Falling, FieldSteps, Flake } from '../src/renderer/src/three/weatherField'

const VGA = { width: 640, height: 480 }
const XGA = { width: 1024, height: 768 }
const SEAM_ON = { ...SHIPPED_PATCHES, weatherSeam: true }

/** Four 32×32 images, one per pair of layers, like `Snow0..3`. */
const images = Array.from({ length: 4 }, (_, n) => ({
  name: `Snow${n}`,
  width: 32,
  height: 32,
  rgba: new Uint8Array(32 * 32 * 4).fill(200)
}))

/** Radians of a camera angle in the exe's 4096ths. */
const radians = (units: number): number => units / TO_UNITS

interface Rig {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  weather: Weather
  sprites: THREE.Sprite[]
}

/** A battle's camera at the origin, looking along the exe's yaw and pitch, the
 * way three/chase.ts aims it (three's z is the world's negated). */
const aim = (camera: THREE.PerspectiveCamera, yaw: number, pitch: number): void => {
  const a = radians(yaw)
  const p = radians(pitch)
  camera.lookAt(Math.cos(a) * Math.cos(p) * 1000, Math.sin(p) * 1000, -Math.sin(a) * Math.cos(p) * 1000)
  camera.updateMatrixWorld()
}

const rig = (kind: Falling, screen = VGA, patches = SHIPPED_PATCHES): Rig => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, screen.width / screen.height, 10, 100_000)
  aim(camera, 0x400, 0)
  const weather = buildWeather({ scene, camera, kind, images, screen, seed: 0x5eed, patches })
  const group = scene.children[scene.children.length - 1]
  return { scene, camera, weather, sprites: group.children as THREE.Sprite[] }
}

/** Where a sprite's centre lands on the picture, in its pixels. */
const pixelOf = (sprite: THREE.Sprite, camera: THREE.Camera, screen = VGA): { x: number; y: number } => {
  const ndc = sprite.position.clone().project(camera)
  return { x: ((ndc.x + 1) / 2) * screen.width, y: ((1 - ndc.y) / 2) * screen.height }
}

/** A sprite's size in the picture's pixels: with `sizeAttenuation` off its
 * scale is the size at distance 1, and that distance spans 2·tan(fov/2). */
const sizeOf = (sprite: THREE.Sprite, camera: THREE.PerspectiveCamera, screen = VGA): { w: number; h: number } => {
  const span = 2 * Math.tan((camera.fov * Math.PI) / 360)
  return {
    w: (sprite.scale.x / (span * camera.aspect)) * screen.width,
    h: (sprite.scale.y / span) * screen.height
  }
}

/** The four classes' own step, fastest first: flakes 0..3 are `m = reach..reach−3`. */
const speeds = (kind: Falling, steps: FieldSteps, axis: 'dx' | 'dy'): number[] =>
  [0, 1, 2, 3].map((i) => ownStep(kind, i, steps)[axis])

const still = { dYaw: 0, dPitch: 0 }

test('R1: 128 flakes at random in eight layers, drawn as a glow that only lightens', { tag: '@nodata' }, () => {
  // exe: 0x44E1B9..0x44E229 — 128 times `rand() % W`, `rand() % H`, `rand() % 3000`.
  const { weather, sprites } = rig('snow')
  expect(sprites).toHaveLength(FLAKES)
  expect(FLAKES).toBe(128)
  expect(weather.state()).toMatchObject({ kind: 'snow', flakes: 128, layers: 8, onScreen: 128 })
  let roll = 1
  const field = layField(XGA, () => (roll = (roll * 75 + 74) % 65537) & 0x7fff)
  expect(field.every((one) => one.x >= 0 && one.x < XGA.width && one.y >= 0 && one.y < XGA.height)).toBe(true)
  // exe: 0x44FE6F, 0x44FE76..0x44FE83 — layer `i & 7`, image `layer / 2`.
  expect(LAYERS).toBe(8)
  sprites.forEach((sprite, i) => {
    const material = sprite.material
    expect(material.map).toBe((sprites[(i & 7) & ~1].material as THREE.SpriteMaterial).map)
    // exe: 0x1000EB32..0x1000EB4F — SRCBLEND and DESTBLEND ONE: added, never darker.
    expect(material.blending).toBe(THREE.CustomBlending)
    expect(material.blendEquation).toBe(THREE.AddEquation)
    expect(material.blendSrc).toBe(THREE.OneFactor)
    expect(material.blendDst).toBe(THREE.OneFactor)
    expect(material.fog).toBe(false)
  })
  const distinctImages = new Set(sprites.map((one) => one.material.map))
  expect(distinctImages.size).toBe(4)
})

test('R2: the fall follows the pitch, and only the snow creeps', { tag: '@nodata' }, () => {
  // exe: sky/snow-rain.md § The step, the table of speeds — `ftol(cos(pitch) × 32)`
  // (0x44FE2F..0x44FE38) times `m`, `sar 4` for snow and `sar 2` for rain, and
  // the snow's `inc ebx` (0x44FF3B).
  const level = fieldSteps({ yaw: 0, pitch: 0 })
  expect(level.fall).toBe(32)
  expect(speeds('snow', level, 'dy')).toEqual([9, 7, 5, 3])
  expect(speeds('rain', level, 'dy')).toEqual([40, 32, 24, 16])
  // 45° down, about a third slower.
  const down45 = fieldSteps({ yaw: 0, pitch: 0xe00 })
  expect(speeds('snow', down45, 'dy')).toEqual([6, 5, 3, 2])
  expect(speeds('rain', down45, 'dy')).toEqual([27, 22, 16, 11])
  // 67.5° down, the hand tilt's limit.
  const down67 = fieldSteps({ yaw: 0, pitch: 0xd00 })
  expect(speeds('snow', down67, 'dy')).toEqual([4, 3, 2, 1])
  expect(speeds('rain', down67, 'dy')).toEqual([15, 12, 9, 6])
  // Straight down it stops: the snow still creeps a pixel, the rain does not.
  const down = fieldSteps(cameraAngles({ x: 0, y: -1, z: 0 }))
  expect(down.fall).toBe(0)
  expect(speeds('snow', down, 'dy')).toEqual([1, 1, 1, 1])
  expect(speeds('rain', down, 'dy')).toEqual([0, 0, 0, 0])

  // …and the drawn flakes move by exactly that, a picture at a time, in the
  // picture's own pixels, with a level camera.
  for (const kind of ['snow', 'rain'] as const) {
    const { camera, weather, sprites } = rig(kind)
    weather.draw(0)
    const before = sprites.map((one) => pixelOf(one, camera))
    weather.draw(FRAME_SECONDS)
    const after = sprites.map((one) => pixelOf(one, camera))
    sprites.forEach((_, i) => {
      const fell = after[i].y - before[i].y
      const want = ownStep(kind, i, level).dy
      // One screen either way when it wraps (0x44FF4A..0x44FF60).
      expect(Math.abs(fell - want) < 1e-6 || Math.abs(fell - want + VGA.height) < 1e-6, `flake ${i}`).toBe(true)
    })
  }
})

test('R3: a flake is 32 pixels wide and as tall as its fall step, in the picture’s pixels', { tag: '@nodata' }, () => {
  // exe: 0x44FF62..0x44FFF1 — `x ± 16`, `y ± half`, `half = fall / 2` (0x44FE47).
  for (const screen of [VGA, XGA]) {
    const { camera, weather, sprites } = rig('snow', screen)
    weather.draw(0)
    const level = sizeOf(sprites[0], camera, screen)
    expect(level.w).toBeCloseTo(32, 6)
    expect(level.h).toBeCloseTo(32, 6)
    // 45° down: `2 × trunc(22 / 2)`.
    aim(camera, 0x400, 0xe00)
    weather.draw(0)
    expect(sizeOf(sprites[0], camera, screen).h).toBeCloseTo(22, 6)
    expect(sprites[0].visible).toBe(true)
    // Straight down the step is 0, and so is the flake.
    camera.lookAt(0, -1000, 0.001)
    camera.updateMatrixWorld()
    weather.draw(0)
    expect(sprites.every((one) => !one.visible)).toBe(true)
  }
  // Never taller than 32: the cosine is at most 1.
  for (let pitch = 0; pitch < 4096; pitch += 7) expect(fieldSteps({ yaw: 0, pitch }).half * 2).toBeLessThanOrEqual(32)
})

test('R4: the snow drifts by the camera’s heading, toward the world’s +x', { tag: '@nodata' }, () => {
  // exe: `ftol(sin(yaw) × 16)` (0x44FE13..0x44FE20); the float 2π a hair over
  // the true one makes a quarter turn 15 (sky/snow-rain.md § The trig tables).
  expect(fieldSteps({ yaw: 0, pitch: 0 }).drift).toBe(0)
  expect(fieldSteps({ yaw: 0x400, pitch: 0 }).drift).toBe(15)
  expect(fieldSteps({ yaw: 0x800, pitch: 0 }).drift).toBe(0)
  expect(fieldSteps({ yaw: 0xc00, pitch: 0 }).drift).toBe(-15)
  const across = fieldSteps({ yaw: 0x400, pitch: 0 })
  expect(speeds('snow', across, 'dx')).toEqual([3, 2, 1, 0])
  expect(speeds('rain', across, 'dx')).toEqual([18, 15, 11, 7])
  // exe: 0x44E8E0 — the yaw `atan2(Δz, Δx)`, the pitch `atan2(Δy, flat)`, in
  // 4096ths over the same float 2π, so a quarter turn truncates to 0x3FF.
  expect(cameraAngles({ x: 1, y: 0, z: 0 })).toEqual({ yaw: 0, pitch: 0 })
  expect(cameraAngles({ x: 0, y: 0, z: -1 })).toEqual({ yaw: 0x3ff, pitch: 0 })
  expect(cameraAngles({ x: 0, y: 0, z: 1 }).yaw).toBe(0xc01)

  // Looking along the world's +z the screen's right is +x, and the drawn flakes
  // move that way; looking along +x they do not drift at all.
  const { weather, sprites } = rig('snow')
  weather.draw(0)
  const before = sprites.map((one) => one.position.x)
  weather.draw(FRAME_SECONDS)
  const moved = sprites.map((one, i) => one.position.x - before[i])
  expect(moved.filter((dx) => dx > 0).length).toBeGreaterThan(FLAKES / 2)
  expect(moved.filter((dx) => dx < -1).length).toBeLessThan(10)
  // A fresh field for that, so no turn (R5) is still being wrapped back.
  const along = rig('snow')
  aim(along.camera, 0, 0)
  along.weather.draw(0)
  const side = along.sprites.map((one) => pixelOf(one, along.camera).x)
  along.weather.draw(FRAME_SECONDS)
  expect(along.sprites.every((one, i) => Math.abs(pixelOf(one, along.camera).x - side[i]) < 1e-3)).toBe(true)
})

test('R5: a turn drags the far layers whole and the near an eighth, and jumps at the seam', { tag: '@nodata' }, () => {
  // exe: 0x44F9C3, 0x44F9CA — last picture's angle less this one's, in a word;
  // 0x44FEDD..0x44FEF4 — divided by `8 − phase`.
  const turned = turnDeltas({ yaw: 0x100, pitch: 0 }, { yaw: 0x140, pitch: 0 }, SHIPPED_PATCHES)
  expect(turned).toEqual({ dYaw: -0x40, dPitch: 0 })
  const field: Flake[] = Array.from({ length: FLAKES }, () => ({ x: 100, y: 100, z: 0 }))
  const calm: FieldSteps = { drift: 0, fall: 0, half: 0 }
  stepField(field, 'rain', calm, turned, VGA)
  expect(field[7].x).toBe(100 + 64) // phase 7: the whole turn
  expect(field[0].x).toBe(100 + 8) // phase 0: an eighth
  expect(field[3].x).toBe(100 + 12) // phase 3: a fifth, toward zero

  // The defect: a heading from 0x002 to 0xFFE is −4092, never wrapped; the
  // pitch passing level does the same. `[exe-fix]` the patch takes 4 and 2.
  expect(turnDeltas({ yaw: 2, pitch: 1 }, { yaw: 0xffe, pitch: 0xfff }, SHIPPED_PATCHES)).toEqual({
    dYaw: -4092,
    dPitch: -4094
  })
  expect(turnDeltas({ yaw: 2, pitch: 1 }, { yaw: 0xffe, pitch: 0xfff }, SEAM_ON)).toEqual({ dYaw: 4, dPitch: 2 })
  expect(SHIPPED_PATCHES.weatherSeam).toBe(false)

  // The far layer then leaves a 640-wide screen for six or seven pictures,
  // about a quarter of a second at 25 a second (0x44FF3C..0x44FF60 wrap it back
  // one screen a picture); the near layer only shifts.
  let roll = 9
  const laid = layField(VGA, () => (roll = (roll * 1103515245 + 12345) >>> 0) >>> 17)
  const seam = turnDeltas({ yaw: 2, pitch: 0 }, { yaw: 0xffe, pitch: 0 }, SHIPPED_PATCHES)
  const far = (): Flake[] => laid.filter((_, i) => phaseOf(i) === 7)
  const near = (): Flake[] => laid.filter((_, i) => phaseOf(i) === 0)
  const onScreen = (some: Flake[]): number => some.filter((one) => one.x >= 0 && one.x <= VGA.width).length
  stepField(laid, 'snow', calm, seam, VGA)
  expect(onScreen(near())).toBe(16)
  let pictures = 1
  while (onScreen(far()) < 16) {
    if (pictures <= 5) expect(onScreen(far()), `picture ${pictures}`).toBe(0)
    stepField(laid, 'snow', calm, still, VGA)
    pictures++
  }
  expect(pictures).toBeGreaterThanOrEqual(6)
  expect(pictures).toBeLessThanOrEqual(7)

  // …and so does the drawn field, when its camera turns through that bearing.
  for (const [patches, gone] of [
    [SHIPPED_PATCHES, true],
    [SEAM_ON, false]
  ] as const) {
    const { camera, weather } = rig('snow', VGA, patches)
    aim(camera, 2.5, 0)
    weather.draw(FRAME_SECONDS)
    aim(camera, -2.5, 0)
    weather.draw(FRAME_SECONDS)
    const shown = weather.state().onScreen
    if (gone) expect(shown).toBeLessThanOrEqual(FLAKES - 16)
    else expect(shown).toBe(FLAKES)
  }
})

test('R6: each layer is depth-tested at its own fixed distance', { tag: '@nodata' }, () => {
  // exe: 0x4500FA..0x45013E — `z = (phase + 1) × 100 / 36000`, read as a world
  // depth by the library's `z = D × 2·10⁻⁶` (sky/snow-rain.md § The depth).
  expect(layerDepth(0)).toBeCloseTo(1388.9, 1)
  expect(layerDepth(7)).toBeCloseTo(11111.1, 1)
  const { camera, weather, sprites } = rig('snow')
  weather.draw(0)
  const eye = camera.getWorldPosition(new THREE.Vector3())
  const forward = camera.getWorldDirection(new THREE.Vector3())
  sprites.forEach((sprite, i) => {
    const depth = sprite.position.clone().sub(eye).dot(forward)
    expect(depth, `flake ${i}`).toBeCloseTo(((i & 7) + 1) * 1388.889, 2)
    expect(sprite.material.depthTest).toBe(true)
    // exe: _d3d.dll 0x1000638C, 0x10006540..0x10006565 — depth is written by all that the
    // alpha test at 8 passes, and the flake's draw arm sets neither (0x1000EB16..0x1000EBF2).
    expect(sprite.material.depthWrite).toBe(true)
    expect(sprite.material.alphaTest).toBe(8 / 255)
  })
  // exe: 0x100090DE, 0x100090FD — each is put at the head of bucket 8, so the last filed is
  // drawn first.
  sprites.slice(1).forEach((sprite, i) => expect(sprite.renderOrder).toBeLessThan(sprites[i].renderOrder))
  // The remake's own: under a faded prop none hides anything (three/battle.ts).
  weather.cut(false)
  for (const { material } of sprites) expect(material.depthWrite).toBe(false)
  weather.cut(true)
  for (const { material } of sprites) expect(material.depthWrite).toBe(true)
})

test('R7: the layers’ brightness, and only four speeds', { tag: '@nodata' }, () => {
  // exe: the grey the quad is modulated by — snow `(8 − phase) × 8`
  // (0x45010A..0x450115), rain `128 − 10 × phase` (0x44FD30, 0x44FD5E..0x44FD67).
  expect(Array.from({ length: 8 }, (_, phase) => layerGrey('snow', phase))).toEqual([64, 56, 48, 40, 32, 24, 16, 8])
  expect(Array.from({ length: 8 }, (_, phase) => layerGrey('rain', phase))).toEqual([128, 118, 108, 98, 88, 78, 68, 58])
  // Over each art's brightest texel — snow 206, rain 132 (sky/weather-art.py):
  // snow's near layer adds about a fifth of white and its far almost nothing;
  // rain's near about a quarter and its far an eighth.
  expect(Math.round((206 * layerGrey('snow', 0)) / 255)).toBe(52)
  expect(Math.round((206 * layerGrey('snow', 7)) / 255)).toBe(6)
  expect(Math.round((132 * layerGrey('rain', 0)) / 255)).toBe(66)
  expect(Math.round((132 * layerGrey('rain', 7)) / 255)).toBe(30)
  for (const kind of ['snow', 'rain'] as const) {
    const { sprites } = rig(kind)
    sprites.forEach((sprite, i) => {
      const colour = sprite.material.color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
      expect(colour.r * 255, `${kind} flake ${i}`).toBeCloseTo(layerGrey(kind, i & 7), 2)
      expect(colour.g).toBeCloseTo(colour.r, 6)
      expect(colour.b).toBeCloseTo(colour.r, 6)
    })
  }
  // exe: `m = reach − (i & 3)` (0x44FE90..0x44FEA0): the layer does not enter
  // the step while the camera is still, so a quarter of the flakes move as one.
  const level = fieldSteps({ yaw: 0x400, pitch: 0 })
  for (const kind of ['snow', 'rain'] as const) {
    const moves = new Set(Array.from({ length: FLAKES }, (_, i) => JSON.stringify(ownStep(kind, i, level))))
    expect(moves.size).toBe(4)
    expect(classOf(kind, 4)).toBe(classOf(kind, 0))
  }
})
