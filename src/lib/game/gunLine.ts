// THE COMPUTER'S GUN SHOT: aimed straight, and taken only on a clear line.
//
// `[exe]` `ai/aim-solver.md` § The straight branch, § The flight 0x415E30,
// § For an unaimed weapon. The computer does not search a gun's aim. Its aim
// solver 0x4156D0 points a gun (skills 6..18, 45, 46) straight at the
// target's body at a full charge, and then flies that aim twice in the
// physics world without drawing it (0x415E30). The shot is taken only when
// both flights pass; otherwise the deed gives it up (0x445C93..0x445C9A).
//
// None of it is seen: no tracer, no sound, no mark. What the player sees is
// the decision — the shot taken, or given up for something else.
//
// The flight is worked in the exe's own whole units, heights up-positive and
// in its doubled space (lib/game/terrain.ts, `toExeY`), because every test it
// makes is the exe's: the ground is `Map::SampleHeight`, the margin, the
// bounds and the target's height are words compared in those units.
//
// Pure: the brain's world in, an answer out.

import type { AiWorld, FieldPig } from './ai'
import { BODY_OVER_FEET, exeBodyY } from './aiGround'
import { sampleHeight } from './mapCells'
import { holds } from './obstacles'
import type { Obstacle } from './obstacles'
import { projectileOf } from './projectile'
import type { Projectile } from './projectile'
import { QUARTER, TO_UNITS, solverBearing } from './shotLine'
import { fromExeY } from './terrain'

/** A point in the exe's whole units: x and z the world's, y its height,
 * up-positive and doubled. */
export interface ExePoint {
  x: number
  y: number
  z: number
}

/** The full charge, 0xFFF, that the straight branch aims every gun at
 * (0x4157F7). */
export const FULL_CHARGE = 0xfff

/** The solved aim: the bearing and the pitch in 4096ths of a turn, the
 * charge out of 0xFFF — the words the solver writes (0x41583C..0x415877). */
export interface GunAim {
  bearing: number
  pitch: number
  charge: number
}

/**
 * **The straight branch's aim** (0x4157BA..0x4157F7): the solver's bearing
 * from the shooter's point to the target's (0x41571D..0x415767), the pitch of
 * the straight line between them, `atan2(Δy, √(dx² + dz²))` in 4096ths, and a
 * full charge. The points are words, so whole units.
 */
export function gunAim(from: ExePoint, to: ExePoint): GunAim {
  const dx = Math.trunc(to.x) - Math.trunc(from.x)
  const dz = Math.trunc(to.z) - Math.trunc(from.z)
  const rise = Math.trunc(to.y) - Math.trunc(from.y)
  return {
    bearing: solverBearing(from, to),
    pitch: Math.trunc(Math.atan2(rise, Math.sqrt(dx * dx + dz * dz)) * TO_UNITS),
    charge: FULL_CHARGE
  }
}

/** The radius of the null collider every gun but four flies with (MakeCollider
 * kind 3 by the byte map 0x432690, 0x432243; radius 5.0, 0x4A902E) and the 32
 * the flight adds over the ground to it (0x4161B5..0x4161C5). */
const NULL_RADIUS = 5
const GROUND_CLEARANCE = 32

/** The guns whose collider is a sphere or a box (0x4322AE, 0x43225C): its
 * radius is not worked into a number yet, so their margin is not given
 * (senyaak/pigs-disasm#278). */
const UNREAD_COLLIDERS = new Set([14, 15, 16, 46])

/**
 * How far over the ground a gun's test flight must stay at every frame end:
 * its collider's radius plus 32 — 37 for every gun with the null collider —
 * or null for the four whose collider radius is not read.
 */
export const groundMargin = (skill: number): number | null =>
  UNREAD_COLLIDERS.has(skill) ? null : NULL_RADIUS + GROUND_CLEARANCE

/** The flight's gravity, plain gravity, 10 a frame squared
 * (`movement/physics.md` § The forces; added by 0x4AA0D0 at 0x415FFE). */
const GRAVITY = 10

/** The object test starts on the sixth frame end: the first five are
 * counted down without it (0x415F85..0x415F8E). */
export const FIRST_TESTED_FRAME = 6

/** The cube the flight is stopped outside of: −16384..16383 on each axis,
 * compared as words (0x41606C..0x416149). */
const LOW = -0x4000
const HIGH = 0x3fff

/** A value as the word the flight compares: `ftol`, then 16 bits signed. */
const word = (value: number): number => ((Math.trunc(value) & 0xffff) ^ 0x8000) - 0x8000

/** What a test flight is flown through. */
export interface LineWorld {
  /** `Map::SampleHeight` (0x4A5140) at a whole x, z: the collision ground,
   * up-positive, in the exe's units. */
  ground(x: number, z: number): number
  /** Whether something the flight's sweep finds holds this point — only
   * asked of the flight that tests objects. */
  struck(x: number, y: number, z: number): boolean
}

/**
 * **One test flight, 0x415E30**, as a gun is flown: built at the shooter's
 * point with the solved aim at its real speed, `row speed · charge >> 12`
 * (0x432159..0x432173: 299 a frame for a speed-300 gun), and stepped a frame
 * at a time — the position on the old velocity, then the velocity
 * (`movement/physics.md` § The integrator). It goes straight for its life and
 * then falls: the row's +0x14 is zero on every gun, so gravity is added once
 * the frame count passes the life (0x415FE1..0x415FFE). It stops at the
 * first frame end that is
 *
 * - inside something the sweep finds, from the sixth on, when `objects` is
 *   set (mode 2, 0x415F90..0x415FDB);
 * - under the target's height after having been at or above it (0x416034);
 * - outside the ±16384 cube (0x41606C..0x416149);
 * - under the ground plus `margin` (0x4161B5..0x4161D3).
 *
 * Its answer is where it stopped, each axis a word (0x4161F0..0x416263).
 */
export function gunFlight(
  row: Pick<Projectile, 'speed' | 'life'>,
  margin: number,
  from: ExePoint,
  aim: GunAim,
  targetY: number,
  world: LineWorld,
  objects: boolean
): ExePoint {
  const speed = (row.speed * aim.charge) >> 12
  const pitch = aim.pitch / TO_UNITS
  const yaw = (QUARTER - aim.bearing) / TO_UNITS
  const flat = speed * Math.cos(pitch)
  const vx = flat * Math.sin(yaw)
  const vz = flat * Math.cos(yaw)
  let vy = speed * Math.sin(pitch)
  let x = Math.trunc(from.x)
  let y = Math.trunc(from.y)
  let z = Math.trunc(from.z)
  let falling = false
  let above = false
  const outside = (value: number): boolean => word(value) < LOW || word(value) > HIGH
  for (let frame = 1; ; frame++) {
    x += vx
    y += vy
    z += vz
    if (falling) vy -= GRAVITY
    if (objects && frame >= FIRST_TESTED_FRAME && world.struck(x, y, z)) break
    if (frame > row.life) falling = true
    const high = word(y)
    if (high >= targetY) above = true
    else if (above) break
    if (outside(x) || outside(y) || outside(z)) break
    if (high < word(world.ground(word(x), word(z))) + margin) break
  }
  return { x: word(x), y: word(y), z: word(z) }
}

/**
 * **Whether the computer takes this gun shot** (0x41587D..0x4158C6): both
 * flights fly the aim `gunAim` gives. The first, testing no object, must not
 * stop nearer the shooter, horizontally, than the target is; the second,
 * testing objects, must not stop nearer than √(d² − 256²), d the target's
 * horizontal distance. Null for a skill this cannot fly: not a gun, or one of
 * the four whose ground margin is not read (`groundMargin`).
 */
export function takesGunShot(skill: number, from: ExePoint, to: ExePoint, world: LineWorld): boolean | null {
  const row = projectileOf(skill)
  const margin = groundMargin(skill)
  if (row === null || margin === null) return null
  const aim = gunAim(from, to)
  const sx = Math.trunc(from.x)
  const sz = Math.trunc(from.z)
  const dx = Math.trunc(to.x) - sx
  const dz = Math.trunc(to.z) - sz
  const reach2 = dx * dx + dz * dz
  const ty = word(to.y)
  const out = (end: ExePoint): number => (end.x - sx) * (end.x - sx) + (end.z - sz) * (end.z - sz)
  if (out(gunFlight(row, margin, from, aim, ty, world, false)) < reach2) return false
  return out(gunFlight(row, margin, from, aim, ty, world, true)) + 0x10000 >= reach2
}

/** The map's object grid: 16 by 16 cells of 2048 over −0x4000..0x3FFF; off it
 * an object is filed nowhere (0x4A75B0, `movement/sweep.md` § The
 * candidates). */
const GRID_CELL = 2048
const GRID_SIDE = 16

interface GridCell {
  col: number
  row: number
}

/** The grid cell a place is filed in, or null off the grid. */
export function gridCell(x: number, z: number): GridCell | null {
  const col = Math.floor((Math.trunc(x) - LOW) / GRID_CELL)
  const row = Math.floor((Math.trunc(z) - LOW) / GRID_CELL)
  if (col < 0 || col >= GRID_SIDE || row < 0 || row >= GRID_SIDE) return null
  return { col, row }
}

/** Whether a place is filed in the 3 × 3 cells round `home`
 * (0x40686D..0x4068C2). */
const filedRound = (home: GridCell, x: number, z: number): boolean => {
  const cell = gridCell(x, z)
  return cell !== null && Math.abs(cell.col - home.col) <= 1 && Math.abs(cell.row - home.row) <= 1
}

/** What of the brain's world the test reads: the map's cells, the boxes and
 * the pigs. */
export type LineAsk = Pick<AiWorld, 'cells' | 'solids' | 'field'>

/** A pig's box round its body: 80 either side along x and along z, never
 * turned, and 160 above and below (`Pig::Pig` resizes it at 0x466F19; 0x405650
 * writes the half-extents; `movement/collision-box.md` § A pig's box, § A
 * pig's box is not turned). The half-height is the 160 its body stands over
 * its feet. */
const PIG_HALF_ACROSS = 80
const PIG_HALF_UP = BODY_OVER_FEET

/**
 * **What the second flight's sweep can find** (0x415FC4 → 0x406AD0): the
 * objects filed in the 3 × 3 cells round the cell the SHOT is filed in. The
 * constructor files it once, at the shooter's place (0x4323EE), and nothing
 * re-files it during the flight, so those are the cells round the shooter
 * for the whole of it; a shooter off the grid finds nothing (0x406B01).
 *
 * - The collision world's boxes and the crates (`AiWorld.solids`), each filed
 *   where its centre stands.
 * - The pigs, each as its 160 × 320 × 160 box round its body, a square
 *   across — except the ones out of the physics, which no sweep finds: in a
 *   building or a vehicle, or hidden (0x406A3F; lib/game/gunSweep.ts names
 *   them). The shooter is left out: its own box is behind the shot long
 *   before the sixth frame end.
 *
 * `[gap]` A point is found inside a shape when it is inside the box: the
 * point against a box, 0x403ED0, is not read (senyaak/pigs-disasm#278).
 */
export function lineWorldFor(world: LineAsk, shooter: { id: FieldPig['id']; x: number; z: number }): LineWorld {
  const cells = world.cells()
  const home = gridCell(shooter.x, shooter.z)
  const boxes: readonly Obstacle[] =
    home === null ? [] : world.solids().filter((box) => filedRound(home, box.x, box.z))
  const pigs: readonly FieldPig[] =
    home === null
      ? []
      : world.field.filter(
          (pig) => pig.id !== shooter.id && pig.inside === null && !pig.hidden && filedRound(home, pig.x, pig.z)
        )
  return {
    ground: (x, z) => sampleHeight(cells, x, z),
    struck(x, y, z) {
      // Our boxes are in our own space: Y-down, heights halved.
      const down = -fromExeY(y)
      if (boxes.some((box) => holds(box, x, down, z))) return true
      return pigs.some(
        (pig) =>
          Math.abs(y - exeBodyY(pig.y)) <= PIG_HALF_UP &&
          Math.abs(x - pig.x) <= PIG_HALF_ACROSS &&
          Math.abs(z - pig.z) <= PIG_HALF_ACROSS
      )
    }
  }
}

/**
 * **The computer's gun test from a place**: the acting pig with its soles at
 * `from` (our space, Y-down) firing `skill` at `target`, each at its body's
 * point, 160 over its feet in the exe's units (lib/game/aiGround.ts,
 * `exeBodyY`; the kind-1 arm hands the solver the pigs' body positions,
 * 0x4458B9..0x44592F, 0x445A61..0x445ADF). Null as `takesGunShot` is.
 */
export function gunLineClear(
  world: LineAsk & { acting: Pick<AiWorld['acting'], 'id'> },
  skill: number,
  from: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number }
): boolean | null {
  const body = (at: { x: number; y: number; z: number }): ExePoint => ({ x: at.x, y: exeBodyY(at.y), z: at.z })
  return takesGunShot(
    skill,
    body(from),
    body(target),
    lineWorldFor(world, { id: world.acting.id, x: from.x, z: from.z })
  )
}
