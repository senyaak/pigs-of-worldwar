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
import { turnedBox } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import { projectileOf } from './projectile'
import type { Projectile } from './projectile'
import { UNTURNED, birthAxes, bodyOf, meetsBox } from './projectileBody'
import type { Axes, ProjectileBody } from './projectileBody'
import { colliderRadius } from './projectileCollider'
import { QUARTER, TO_UNITS, solverBearing } from './shotLine'
import { fromExeY, toExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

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

/** What the flight adds over the ground to its collider's radius
 * (0x4161B5..0x4161C5). */
const GROUND_CLEARANCE = 32

/**
 * **How far over the ground a gun's test flight must stay** at every frame
 * end: its collider's `[collider+0xC]` made whole by truncation
 * (0x415F59..0x415F64) plus 32 (`ai/aim-solver.md` § For an unaimed weapon,
 * the table of margins): 48 for the null point of the bullets (16, the last
 * write 0x4AAFAF), 96 for the sphere of 64 of 14 FLAME THROWER and 46
 * (0x4AAA95), 87 for the box of 64 of 15 ROCKET, its corner radius 55.4
 * (0x405650, 0x4056E2).
 */
export const groundMargin = (kind: ProjectileKind): number => Math.trunc(colliderRadius(kind)) + GROUND_CLEARANCE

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

/** The shot as the second flight's sweep holds it at a frame end: its body
 * where it stands (lib/game/projectileBody.ts, in the exe's space, Y-down),
 * and its collider's `[+0xC]`, which the sweep's reach adds to a
 * candidate's. */
export interface FlyingShot {
  body: ProjectileBody
  radius: number
}

/** What a test flight is flown through. */
export interface LineWorld {
  /** `Map::SampleHeight` (0x4A5140) at a whole x, z: the collision ground,
   * up-positive, in the exe's units. */
  ground(x: number, z: number): number
  /** Whether something the flight's sweep finds meets the shot — only asked
   * of the flight that tests objects. */
  struck(shot: FlyingShot): boolean
}

/**
 * The 3×3 the dry run's shot flies with: the pose its constructor gives it,
 * `Rx(pitch) · Ry(bearing)` of the solved aim, each `& 0xFFF` (0x432371;
 * `weapons/fire/projectile-pose.md` § At birth). The update that turns a row
 * to its flight never runs on the dry run (`ai/aim-solver.md` § When flight 2
 * stops in a box), so it keeps it.
 */
const flightAxes = (aim: GunAim): Axes => birthAxes({ pitch: aim.pitch & 0xfff, yaw: aim.bearing & 0xfff })

/** The shot's body at a point of the flight (up-positive, doubled): its
 * kind's collider there, turned by `axes`. `bodyOf` takes our space. */
const shotAt = (kind: ProjectileKind, axes: Axes, x: number, y: number, z: number): FlyingShot => ({
  body: bodyOf(kind, { x, y: -fromExeY(y), z }, axes),
  radius: colliderRadius(kind)
})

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
 * - meeting something the sweep finds, from the sixth on, when `objects` is
 *   set (mode 2, 0x415F90..0x415FDB);
 * - under the target's height after having been at or above it (0x416034);
 * - outside the ±16384 cube (0x41606C..0x416149);
 * - under the ground plus the kind's `groundMargin` (0x4161B5..0x4161D3).
 *
 * Its answer is where it stopped, each axis a word (0x4161F0..0x416263).
 */
export function gunFlight(
  row: Pick<Projectile, 'speed' | 'life' | 'kind'>,
  from: ExePoint,
  aim: GunAim,
  targetY: number,
  world: LineWorld,
  objects: boolean
): ExePoint {
  const margin = groundMargin(row.kind)
  const axes = flightAxes(aim)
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
    if (objects && frame >= FIRST_TESTED_FRAME && world.struck(shotAt(row.kind, axes, x, y, z))) break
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
 * horizontal distance. Null for a skill that is not a gun.
 */
export function takesGunShot(skill: number, from: ExePoint, to: ExePoint, world: LineWorld): boolean | null {
  const row = projectileOf(skill)
  if (row === null) return null
  const aim = gunAim(from, to)
  const sx = Math.trunc(from.x)
  const sz = Math.trunc(from.z)
  const dx = Math.trunc(to.x) - sx
  const dz = Math.trunc(to.z) - sz
  const reach2 = dx * dx + dz * dz
  const ty = word(to.y)
  const out = (end: ExePoint): number => (end.x - sx) * (end.x - sx) + (end.z - sz) * (end.z - sz)
  if (out(gunFlight(row, from, aim, ty, world, false)) < reach2) return false
  return out(gunFlight(row, from, aim, ty, world, true)) + 0x10000 >= reach2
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

/** No lean: a box of the collision world that is not a vehicle's body stands
 * upright, turned only about the vertical. */
const UPRIGHT = { pitch: 0, roll: 0 }

/** Something the second flight's sweep can find: its box in the exe's space
 * (Y-down, heights doubled, as lib/game/projectileBody.ts measures), and its
 * `[+0xC]`, a box's corner radius (0x405650, 0x4056E2). */
interface Candidate {
  box: Oriented
  radius: number
}

const candidate = (centre: Vec, axes: Oriented['axes'], half: Oriented['half']): Candidate => ({
  box: { centre, axes, half },
  radius: Math.hypot(...half)
})

/** A pig's box round its body point (`exeBodyY`), in the exe's space. */
const pigCandidate = (pig: FieldPig): Candidate =>
  candidate({ x: pig.x, y: -exeBodyY(pig.y), z: pig.z }, UNTURNED, [PIG_HALF_ACROSS, PIG_HALF_UP, PIG_HALF_ACROSS])

/** A box of the collision world in the exe's space: its centre and its
 * half-height doubled back (`toExeY`), turned by its yaw — and a vehicle's
 * body by the hull's lean as the remake holds it (lib/game/hullFrame.ts). */
function solidCandidate(solid: Obstacle): Candidate {
  const half: Oriented['half'] = [solid.halfX, toExeY((solid.bottom - solid.top) / 2), solid.halfZ]
  const centre = { x: solid.x, y: toExeY((solid.top + solid.bottom) / 2), z: solid.z }
  return candidate(centre, turnedBox(centre, solid.turn, solid.tilt ?? UPRIGHT, half).axes, half)
}

/** Where a shot's body stands: the point, the sphere's centre or the box's. */
const centreOf = (body: ProjectileBody): Vec =>
  'point' in body ? body.point : 'sphere' in body ? body.sphere : body.box.centre

/**
 * **The sweep's reach with no move** (`movement/sweep.md` § The candidates,
 * 0x406985..0x406A36, and the fine walk's 0x4073AF..0x4074B7): a candidate is
 * tested only when its centre lies within its own `[+0xC]` plus the shot's,
 * the equal case in. It never refuses what the null point or a box meets;
 * it refuses the sphere of 14 and 46 at a box's corner, which 0x404200's
 * square reaches past that (`ai/aim-solver.md` § When flight 2 stops in a
 * box).
 */
function inReach(shot: FlyingShot, near: Candidate): boolean {
  const at = centreOf(shot.body)
  const reach = near.radius + shot.radius
  const dx = near.box.centre.x - at.x
  const dy = near.box.centre.y - at.y
  const dz = near.box.centre.z - at.z
  return dx * dx + dy * dy + dz * dz <= reach * reach
}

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
 * Each in reach (`inReach`) is met by the pair test of the shot's class with
 * a box (lib/game/projectileBody.ts, `meetsBox`): the null point of the
 * bullets inside the box or on a face, every half-extent inclusive — the
 * box's 0x403ED0 with no move, its static test 0x4063A2..0x40640C
 * (`movement/box-point.md`) — the sphere of 14 and 46 by 0x404200, the box of
 * 15 by 0x402610 (`ai/aim-solver.md` § When flight 2 stops in a box).
 *
 * `[gap]` A ramp (`Obstacle.sloped`) is the remake's sloped box, asked at the
 * shot's centre: the exe's tilted plank is not built anywhere in the remake
 * (`objects/ramps.md` § In the remake). Owned by #393, which builds a ramp
 * piece as the exe's turned box.
 */
export function lineWorldFor(world: LineAsk, shooter: { id: FieldPig['id']; x: number; z: number }): LineWorld {
  const cells = world.cells()
  const home = gridCell(shooter.x, shooter.z)
  const solids: readonly Obstacle[] =
    home === null ? [] : world.solids().filter((box) => filedRound(home, box.x, box.z))
  const ramps = solids.filter((solid) => solid.sloped)
  const pigs: readonly FieldPig[] =
    home === null
      ? []
      : world.field.filter(
          (pig) => pig.id !== shooter.id && pig.inside === null && !pig.hidden && filedRound(home, pig.x, pig.z)
        )
  const candidates: readonly Candidate[] = [
    ...solids.filter((solid) => !solid.sloped).map(solidCandidate),
    ...pigs.map(pigCandidate)
  ]
  return {
    ground: (x, z) => sampleHeight(cells, x, z),
    struck(shot) {
      // A ramp is in our own space: Y-down, heights halved.
      const at = centreOf(shot.body)
      if (ramps.some((ramp) => holds(ramp, at.x, fromExeY(at.y), at.z))) return true
      return candidates.some((near) => inReach(shot, near) && meetsBox(shot.body, near.box))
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
