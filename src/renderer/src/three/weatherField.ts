// The snow and rain's FIELD: where the 128 flakes are and how far each moves in
// a picture, in the battle's own pixels. Pure: numbers in, numbers out, no
// three. `three/weather.ts` draws it.
//
// `[exe]` `sky/snow-rain.md`: the dispatcher 0x44F9B0, the snow 0x44FE00 and
// the rain 0x44FA50 (the same routine with three constants changed), the
// view's constructor 0x44E080.

import type { DisplayMode } from '../../../lib/game/launchSettings'
import type { Patches } from '../../../lib/game/patches'
import type { weatherFor } from '../../../lib/game/sky'
import { COS, SIN, TO_UNITS, ftol, turn, word } from '../../../lib/game/targetView'

/** Snow or rain: what the mood draws (lib/game/sky.ts). */
export type Falling = NonNullable<ReturnType<typeof weatherFor>>

/** The constructor's loop bound, and the drawers': `cmp ebp,80h` (0x44E229). */
export const FLAKES = 128
/** `phase = i & 7`: eight layers (0x44FE6F). */
export const LAYERS = 8
/** `x − 16` to `x + 16` (0x44FF62): a flake is 32 pixels wide. */
export const QUAD_WIDTH = 32
/** `[0x4BC760]` = 16.0, what the yaw's sine is scaled by (0x44FE1A). */
const DRIFT_AMPLITUDE = 16
/** `[0x4BC768]` = 32.0, what the pitch's cosine is scaled by (0x44FE32). */
const FALL_AMPLITUDE = 32
/** `[0x4BC778]` = 1/36000, the flake's depth per hundred (0x450129). */
const FLAKE_Z = 1 / 36000
/** What the library puts a world depth D at: `z = D × 2·10⁻⁶`
 * (`weapons/fire/mark-over-projectile.md` § The order, `[0x100200F0]`). */
const LIBRARY_Z = 2e-6

/**
 * What the two drawers differ in (`sky/snow-rain.md` § The step):
 * - `reach`, the `4` or `5` in `m = reach − (i & 3)` (0x44FE92, 0x44FAE2);
 * - `shift`, the `sar 4` or `sar 2` the step is divided by (0x44FEB2, 0x44FB02);
 * - `creep`, the snow's unconditional `inc ebx` (0x44FF3B), which the rain
 *   does not have.
 */
interface KindRule {
  readonly reach: number
  readonly shift: number
  readonly creep: number
}
const KIND: Readonly<Record<Falling, KindRule>> = {
  snow: { reach: 4, shift: 4, creep: 1 },
  rain: { reach: 5, shift: 2, creep: 0 }
}

/** One flake, three signed words at `[view+0x11406] + i·6`. */
export interface Flake {
  x: number
  y: number
  /** `rand() % 3000`, stored by the constructor and read by neither drawer. */
  z: number
}

/** The layer of flake `i`, which sets its turn drag, grey and depth. */
export const phaseOf = (i: number): number => i & (LAYERS - 1)
/** Which of the four images a layer wears: `phase / 2` (0x44FE76..0x44FE83). */
export const imageOf = (phase: number): number => phase >> 1
/** The flake's speed class, `m = reach − (i & 3)`: four speeds, whatever the layer. */
export const classOf = (kind: Falling, i: number): number => KIND[kind].reach - (i & 3)

/** The grey a layer's quad is modulated by and ADDED with: snow
 * `(8 − phase) × 8` (0x45010A..0x450115), rain `128 − 10 × phase` (0x44FD30,
 * 0x44FD5E..0x44FD67). */
export const layerGrey = (kind: Falling, phase: number): number =>
  kind === 'snow' ? (LAYERS - phase) * 8 : 0x80 - 10 * phase

/** The world depth a layer is depth-tested at: its `z` of `(phase + 1) × 100 /
 * 36000` (0x4500FA..0x45013E) read the way the library writes every other
 * vertex's — about 1389 for the nearest layer and 11111 for the farthest. */
export const layerDepth = (phase: number): number => ((phase + 1) * 100 * FLAKE_Z) / LIBRARY_Z

/** The camera's two angles in 4096ths, 0..0xFFF, as `[cam+0x8C]` and `[cam+0x88]`
 * hold them: the yaw 0x400 looking along the world's +z, the pitch 0 level and
 * 0xC00 straight down (`sky/snow-rain.md` § The two angles). */
export interface CameraAngles {
  yaw: number
  pitch: number
}

/** 0x44E8A0: `atan2` in 4096ths, truncated, kept to a turn; 0 when both are. */
const angleOf = (b: number, a: number): number => (a === 0 && b === 0 ? 0 : turn(ftol(Math.atan2(b, a) * TO_UNITS)))

/**
 * The angles of a camera looking along `forward`, a unit vector in three's
 * space, where the world's z is negated (three/chase.ts, `aimAlong`). The look
 * is the camera's own: 0x44E8E0 answers the yaw as `atan2(Δz, Δx)` and the
 * pitch as `atan2(Δy, flat)` (`library/handedness.md` § What the library is
 * handed).
 */
export const cameraAngles = (forward: { x: number; y: number; z: number }): CameraAngles => ({
  yaw: angleOf(-forward.z, forward.x),
  pitch: angleOf(forward.y, Math.hypot(forward.x, forward.z))
})

/** What the angles give the whole field this picture. */
export interface FieldSteps {
  /** `ftol(sin(yaw) × 16)`, the sideways step before the class (0x44FE13..0x44FE20). */
  drift: number
  /** `ftol(cos(pitch) × 32)`, the downward step before the class (0x44FE2F..0x44FE38). */
  fall: number
  /** `fall / 2` toward zero (0x44FE47..0x44FE4A): the quad reaches this far
   * above and below the flake. */
  half: number
}

/** The view's own tables are the exe's cos and sin, built the same way
 * (0x44E131..0x44E16A): cos at `[view + 8i]`, sin at `+0x8000`. */
export const fieldSteps = ({ yaw, pitch }: CameraAngles): FieldSteps => {
  const fall = whole(COS[pitch] * FALL_AMPLITUDE)
  return { drift: whole(SIN[yaw] * DRIFT_AMPLITUDE), fall, half: whole(fall / 2) }
}

/** `ftol` into an integer register: a sine a hair under 0 is 0, not −0. */
const whole = (value: number): number => ftol(value) + 0

/** The camera's turn since the last picture, last less now. */
export interface TurnDeltas {
  dYaw: number
  dPitch: number
}

/**
 * The turn, as 0x44F9B0 takes it: two 16-bit subtractions of angles in
 * 0..0xFFF (0x44F9C3 the pitch, 0x44F9CA the yaw), never wrapped. A heading
 * from 0x002 to 0xFFE is −4092, not 4 — the exe's defect
 * (docs/facts/exe-fixes.md). `[exe-fix]` The `weatherSeam` patch takes it the
 * short way round.
 */
export const turnDeltas = (
  before: CameraAngles,
  now: CameraAngles,
  patches: Pick<Patches, 'weatherSeam'>
): TurnDeltas => {
  const take = (was: number, is: number): number => {
    const raw = word(was - is)
    if (!patches.weatherSeam) return raw
    return raw > 0x800 ? raw - 0x1000 : raw < -0x800 ? raw + 0x1000 : raw
  }
  return { dYaw: take(before.yaw, now.yaw), dPitch: take(before.pitch, now.pitch) }
}

/** The compiler's signed divides (`cdq; and; add; sar`, `idiv`): toward zero. */
const idiv = (value: number, by: number): number => Math.trunc(value / by)

/** How far flake `i` moves this picture with the camera still: its class's
 * share of the two steps, and the snow's creep. */
export const ownStep = (kind: Falling, i: number, steps: FieldSteps): { dx: number; dy: number } => {
  const { shift, creep } = KIND[kind]
  const m = classOf(kind, i)
  return { dx: idiv(steps.drift * m, 1 << shift), dy: idiv(steps.fall * m, 1 << shift) + creep }
}

/** 128 flakes at random over the screen, as the constructor lays them
 * (0x44E1B9..0x44E1F6). `rand` is a 15-bit `rand()`. */
export const layField = (screen: DisplayMode, rand: () => number): Flake[] =>
  Array.from({ length: FLAKES }, () => ({
    x: rand() % screen.width,
    y: rand() % screen.height,
    z: rand() % 3000
  }))

/**
 * One picture of the drawer's loop over every flake: its own step, less the
 * turn divided by `8 − phase` (0x44FED1..0x44FF27, so the far layer takes the
 * whole turn and the near an eighth), and then one screen either way, once,
 * not a modulo (0x44FF3C..0x44FF60).
 */
export const stepField = (
  field: Flake[],
  kind: Falling,
  steps: FieldSteps,
  turned: TurnDeltas,
  screen: DisplayMode
): void => {
  for (let i = 0; i < field.length; i++) {
    const flake = field[i]
    const share = LAYERS - phaseOf(i)
    const { dx, dy } = ownStep(kind, i, steps)
    let x = flake.x + dx - idiv(turned.dYaw, share)
    let y = flake.y + dy - idiv(turned.dPitch, share)
    if (x < 0) x += screen.width
    else if (x > screen.width) x -= screen.width
    if (y < 0) y += screen.height
    else if (y > screen.height) y -= screen.height
    flake.x = word(x)
    flake.y = word(y)
  }
}
