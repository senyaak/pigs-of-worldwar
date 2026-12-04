// A DART's flight: 17 MEDIC DART and 18 TRANQUILLISER DART, the two guns
// whose rounds water lets skim, flown frame by frame as the exe flies them
// (`weapons/fire/water-skip.md` § After the kick: where a dart goes).
//
// - Weightless and undragged at its launch speed until its age passes its
//   life, then plain gravity for good; the life never ends it.
// - At each frame's end the ground test walks the frame's segment: a
//   crossing from above, or one up through the surface inside one tile from
//   under it. The physics' response runs on that contact first
//   (lib/game/contactResponse.ts), then the landscape handler: dry ground ends
//   the dart, water douses or skims it.
// - The update's height clamp and the map's edge after that.
//
// What a dart meets in the air — a pig, a box, a dummy — is the bullets'
// business (lib/game/bullets.ts), which hands it in as `meets`.
//
// Pure, game space (Y-down), units a second like every speed in lib/game.

import { FIXED, FRAME_SECONDS, PLAIN_GRAVITY, fromExeSpeed, groundMaterial } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { respondToSurface } from './contactResponse'
import { WATER_SKIP_KICK } from './grenade'
import { advanceShot } from './projectile'
import type { Projectile, Shot } from './projectile'
import { fromExeY, toExeY } from './terrain'
import type { TerrainQuery } from './terrain'
import { WATER_DOUSE_SPEED } from './waterContact'
import { TILE_STEP } from '../formats/pmg'
import type { Mines } from './mines'
import type { Point } from './pose'
import type { Emit, ShotEnd } from './events'

/**
 * The two darts' kinds, 0x24 (17 MEDIC DART) and 0x36 (18 TRANQUILLISER
 * DART): rows 0x4C25D0 and 0x4C28A0, both born in state 2 with no gravity
 * (row +0x24 = 0, 0x4C25F4 / 0x4C28C4, read by the body maker at
 * 0x4A8E4B..0x4A8E55) and both with the null point for a collider (the arm
 * 0x432243 of the switch at 0x432211). They are the only guns whose kind the
 * water arm lets skim (`dousedWhateverTheSpeed`, lib/game/waterContact.ts).
 */
const DART_KINDS: readonly Projectile['kind'][] = [0x24, 0x36]

/** Whether this gun's round is a dart, flown here. */
export const isDart = (row: Projectile): boolean => DART_KINDS.includes(row.kind)

/**
 * A dart's own material: rows +0x20 and +0x22 are 409 of 4096 on both, set on
 * the body through 0x416560 at 0x4323E2 (`weapons/medic-rows.py`). The
 * contact multiplies it with the surface's (0x414209..0x41422C).
 */
const DART_MATERIAL: Bounciness = { friction: 409 / FIXED, restitution: 409 / FIXED }

/** The spin drag, 5% of the spin every frame (slot 1 0x4147D0: the 0.05 at
 * 0x4147E7, the subtraction 0x41483C..0x414883). */
const SPIN_DRAG = 0.05

/** The update's height clamp: a dart is put back at 31766 (0x435F65..0x435F7C),
 * compared as a 16-bit word (`cmp ax, 7C16h`, 0x435F6A). */
const HEIGHT_CLAMP = 31766
/** The map's edge on x and z, ±15871 (0x436044..0x436076, 0x4360C6..0x43610E). */
const EDGE = 15871
/** …and the same test's bound on the height, ±32766 (0x43607C..0x4360C4). */
const EDGE_HEIGHT = 32766

/** How finely a frame's segment is searched for the surface, in world units:
 * the exe walks every cell's two triangles; this samples the segment and
 * then closes on the crossing. */
const PROBE = 64
/** How many halvings close on the crossing: far under a unit for any frame. */
const NARROWING = 30

/** A dart's flight, beside its `Shot`: what the frame step keeps. */
export interface DartFlight {
  /** Where this frame's travel began — the old position the step copies
   * aside and the ground test walks from (0x4167A0..0x4167D7, 0x40C03E). */
  from: Point
  /** The frames it has flown, `[proj+0xA4]`: zeroed by the constructor
   * (0x431FAE), counted once a frame (0x436727..0x436747). */
  frames: number
  /** The body's spin, `[body+0x94]`: zero at birth (0x412430..0x412448),
   * written only by a contact. */
  spin: Velocity
}

/** A dart as it leaves the muzzle. */
export const launchDart = (shot: Shot): DartFlight => ({
  from: { x: shot.x, y: shot.y, z: shot.z },
  frames: 0,
  spin: { x: 0, y: 0, z: 0 }
})

/** What a dart's flight needs of the world. */
export interface DartWorld {
  query: TerrainQuery
  mines: Pick<Mines, 'tread'>
  /** What it meets in the air where it now is — a pig, a box, a dummy — or
   * null. The bullets' own test (lib/game/bullets.ts). */
  meets: (shot: Shot) => ShotEnd | null
  /** The longest step the air test may be asked across, in world units. */
  reach: number
}

/** How the contact came in, `[contact+0x15]` built at 0x407772: rising,
 * grazing, or falling at least as fast as it travels. */
enum Approach {
  Plunging = 0,
  Grazing = 1,
  Rising = 2
}

/** The class 0x407772 gives a velocity — Y-down, so rising is a negative y. */
const approachOf = (v: Velocity): Approach => {
  if (v.y < 0) return Approach.Rising
  return v.y * v.y < v.x * v.x + v.z * v.z ? Approach.Grazing : Approach.Plunging
}

/** The tile a point is over: the cells the exe's walk steps through are the
 * map's 512 tiles, edged on multiples of 512 (`movement/heightfield-segment.md`). */
const tileOf = (p: Point): string => `${Math.floor(p.x / TILE_STEP)},${Math.floor(p.z / TILE_STEP)}`

/** Whether a point is at or under the ground (Y-down). */
const under = (query: TerrainQuery, p: Point): boolean => p.y >= query.height(p.x, p.z)

const along = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t
})

/** The crossing between `t = clear` (one side) and `t = beyond` (the other). */
const narrow = (query: TerrainQuery, a: Point, b: Point, clear: number, beyond: number): Point => {
  const side = under(query, along(a, b, clear))
  for (let i = 0; i < NARROWING; i++) {
    const mid = (clear + beyond) / 2
    if (under(query, along(a, b, mid)) === side) clear = mid
    else beyond = mid
  }
  return along(a, b, beyond)
}

/**
 * The ground test on one frame's segment, the null point's 0x40B980: where it
 * crosses the surface, or null for nothing reported.
 *
 * From above, the first crossing (0x40AEF0, the earlier of the two kept,
 * 0x40B88D..0x40B91B). From at or under the surface the walk reports nothing
 * unless the segment comes up through it inside one tile: under water there is
 * no floor (`movement/heightfield-segment.md`, `weapons/fire/water-skip.md`
 * § Under the surface; `dart-after-skim.py` part 2).
 */
export function surfaceCrossing(query: TerrainQuery, a: Point, b: Point): Point | null {
  if (under(query, a)) {
    if (under(query, b) || tileOf(a) !== tileOf(b)) return null
    return narrow(query, a, b, 0, 1)
  }
  const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / PROBE))
  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    if (under(query, along(a, b, t))) return narrow(query, a, b, (i - 1) / samples, t)
  }
  return null
}

/** A truncated coordinate read as a signed 16-bit word, as the update's
 * clamp and edge test read it (`ftol` 0x4AE390, then `cmp ax`). */
const word = (value: number): number => ((Math.trunc(value) & 0xffff) ^ 0x8000) - 0x8000

/**
 * The update's tail on the dart's place (0x435F65..0x435F7C, 0x436044..0x43614C):
 * a height whose word reads over 31766 is put at 31766 — so one sunk 32769 to
 * 33769 under the map is put at the top of the world over the same spot, still
 * falling, a defect of the exe built as it has it (docs/facts/exe-fixes.md) —
 * then x or z past ±15871, or a height past ±32766, finishes it. The height is
 * the exe's, through `toExeY`, like every vertical constant of it.
 */
function clampAndEdge(shot: Shot): boolean {
  if (word(toExeY(-shot.y)) > HEIGHT_CLAMP) shot.y = -fromExeY(HEIGHT_CLAMP)
  const x = word(shot.x)
  const z = word(shot.z)
  const height = word(toExeY(-shot.y))
  return x < -EDGE || x > EDGE || z < -EDGE || z > EDGE || height < -EDGE_HEIGHT || height > EDGE_HEIGHT
}

/**
 * The end of one of the dart's frames: its step has carried it from
 * `flight.from` to where the shot is now. What ended it, or null when it flies
 * on.
 */
export function endDartFrame(shot: Shot, flight: DartFlight, world: DartWorld, emit: Emit): ShotEnd | 'air' | null {
  const { query } = world
  // Gravity from the frame after its age passed its life: the tail calls
  // 0x4AA0D0 once `[proj+0xA4]` is over the life (0x4368F5..0x436917), which
  // hands it plain gravity (0x4AA0EC) once and for good (0x4164FD..0x4164FF);
  // the step integrates the move with the old velocity and the force after it
  // (0x410EAD). The drag stays off (0x410DEA..0x410DF1).
  if (flight.frames > shot.life) shot.vy += PLAIN_GRAVITY * FRAME_SECONDS
  flight.spin = {
    x: flight.spin.x * (1 - SPIN_DRAG),
    y: flight.spin.y * (1 - SPIN_DRAG),
    z: flight.spin.z * (1 - SPIN_DRAG)
  }
  const at = surfaceCrossing(query, flight.from, shot)
  if (at) {
    const velocity = { x: shot.vx, y: shot.vy, z: shot.vz }
    // The contact's speed and class, built from the velocity before the
    // response (0x418310 at 0x407808, 0x407772).
    // `ftol` truncates it (0x437C84); the nudge keeps the trip from units a
    // second back to units a frame from losing a whole unit to rounding.
    const speed = Math.trunc(Math.hypot(velocity.x, velocity.y, velocity.z) * FRAME_SECONDS + 1e-9)
    const approach = approachOf(velocity)
    // The physics' response runs first (0x4A8945 before 0x4A8955): the crossing
    // lies `(1 − f)` of the frame's travel behind the dart, whose step has
    // already moved it (`weapons/fire/static-contact-response.md`).
    const ground = groundMaterial(query.tileType(at.x, at.z), false)
    const after = respondToSurface(
      { velocity, spin: flight.spin },
      { normal: query.normal(at.x, at.z), lever: { x: at.x - shot.x, y: at.y - shot.y, z: at.z - shot.z } },
      {
        friction: DART_MATERIAL.friction * ground.friction,
        restitution: DART_MATERIAL.restitution * ground.restitution
      }
    )
    shot.vx = after.velocity.x
    shot.vy = after.velocity.y
    shot.vz = after.velocity.z
    flight.spin = after.spin
    // Then the landscape handler: the mine arm first, for any projectile
    // (0x437A50, lib/game/mines.ts)…
    if (world.mines.tread(shot.x, shot.z)) {
      emit({ kind: 'mineTripped', at: { x: shot.x, y: query.height(shot.x, shot.z), z: shot.z } })
    }
    // …dry ground ends it, a rising contact out of it included: state 6
    // (0x437BED..0x437BF5, 0x437C7B, 0x437F31)…
    if (!query.isWater(shot.x, shot.z)) return 'hard'
    const level = { x: shot.x, y: query.surface(shot.x, shot.z), z: shot.z }
    // …water douses a slow or plunging contact (0x437C8C, 0x437C92), as it
    // douses any round (lib/game/bullets.ts)…
    if (speed < Math.round(WATER_DOUSE_SPEED * FRAME_SECONDS) || approach === Approach.Plunging) {
      emit({ kind: 'doused', at: level })
      return 'water'
    }
    // …passes a rising one straight on, no sound, no spray, no kick
    // (0x437E70 → 0x437F10 → 0x438168)…
    if (approach === Approach.Grazing) {
      // …and SKIMS the rest: the spray and the mud sound (0x437E5D), and a
      // fifth of the contact's speed ADDED straight up by 0x4A9260
      // (0x437ED6..0x437F0B). The dart is not ended: state 2 returns at
      // 0x437F10.
      shot.vy -= fromExeSpeed(Math.trunc(speed / WATER_SKIP_KICK))
      emit({ kind: 'skimmed', at: level })
    }
  }
  flight.frames++
  const gone = clampAndEdge(shot)
  flight.from = { x: shot.x, y: shot.y, z: shot.z }
  return gone ? 'air' : null
}

/**
 * Fly a dart for `delta` seconds: along its frame's straight line, asking the
 * air test at steps no longer than `world.reach`, and ending each of the
 * exe's frames where the battle's clock passes it.
 */
export function flyDart(shot: Shot, flight: DartFlight, delta: number, world: DartWorld, emit: Emit): ShotEnd | 'air' | null {
  let left = delta
  while (left > 0) {
    const toFrame = (flight.frames + 1 - shot.age) * FRAME_SECONDS
    const ends = toFrame <= left
    const piece = ends ? toFrame : left
    const speed = Math.hypot(shot.vx, shot.vy, shot.vz)
    const steps = Math.max(1, Math.ceil((speed * piece) / world.reach))
    for (let step = 0; step < steps; step++) {
      advanceShot(shot, piece / steps)
      const met = world.meets(shot)
      if (met) return met
    }
    left -= piece
    if (!ends) break
    shot.age = flight.frames + 1
    const ended = endDartFrame(shot, flight, world, emit)
    if (ended) return ended
  }
  return null
}
