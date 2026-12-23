// What a pig runs into: the map's objects, and the other pigs.
//
// Pure, like the rest of lib/game. Everything here is in the game's Y-DOWN
// space, so a smaller y is HIGHER and an obstacle's `top` is less than its
// `bottom`.
//
// The shapes come out of the .POG, which stores a collision box on every
// record — counts of BOX_UNIT in the order (z, y, x), a COLLIDER rather than the
// art, since a tree's is its trunk (docs/formats.md). The PIG's is not in there:
// the loader jumps the box build for a pig outright (0x4a61ad), and the pig's
// own constructor sizes its box (lib/game/pigBox.ts).
//
// The BEHAVIOUR is the one the disassembly already gave up. `TryMove`'s
// dispatch (0x478e78) reads "hitting only the landscape is the successful
// walk", so terrain never refuses a step and an OBJECT does — the step-up
// envelope and the sidestep are its own (movement/step.md). An object is not
// a full stop either: its top is ground when it is within the envelope, and
// a wall only above that.

import { SHAPE_BOX, SHAPE_PIECE } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { colliderSpan } from './hullCollider'
import type { Velocity } from './ballistics'
import { contactNormal } from './boxContact'
import { isBodiless } from './bodiless'
import { buildingKind } from './buildings'
import type { HullTilt } from './hullFrame'
import { mountCentre } from './mountCentre'
import { contains, highestOver, overlap, turnedBox } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import { PIG_HALF, pigBoxOn } from './pigBox'
import { isTilted, plankOf, tiltUnits } from './ramps'
import { recordTurn } from './recordTurn'
import { isSpawnMarker } from './spawns'
import { HEIGHT_SCALE } from './terrain'
import { HULL_SHAPES, vehicleKind } from './vehicles'

/**
 * **How far past an EDGE a pig is still held up: half its own LENGTH, 196.**
 *
 * The drawn body is 182 across and **393 nose to tail** (`pcgru_hi`, bone offsets
 * resolved and halved). How near a WALL it may stand is its box
 * (lib/game/pigBox.ts); how far over a drop it still stands is here its length
 * along the ground, a body being held while any part of it is over the edge.
 *
 * The tutorial asks for a reach past the feet: the GAP in CAMP's first bridge is 512
 * and its own words are JUMP THE GAP, while a running jump carries 493
 * (docs/facts/movement.md), so it takes 10 at least on either side. It does not ask
 * for the 196: the exe holds a pig by its box, 80 a side, which clears it too
 * (senyaak/pigs-of-worldwar#1301).
 */
export const PIG_HOLD = 393 / 2
/** How tall a pig is: its box, from its feet (lib/game/pigBox.ts). */
export const PIG_HEIGHT = 2 * PIG_HALF[1]

/**
 * The crate models: CRATE1, CRATE2, CRATE4.
 *
 * A crate is only a PICKUP when it actually carries something, and that is
 * the difference between the crates a pig collects and the ones it walks
 * round. All 11 CRATE4s carry nothing, and so do two CRATE1s and two
 * CRATE2s out of the 540.
 *
 * The records say a pickup is SOLID — every one of CAMP's eleven carries
 * shape kind 0 and a real box, 3×3×4 on a CRATE1 and 2×2×4 on a CRATE2 —
 * and play remembers the shove that goes with it. It is nonetheless left OUT
 * of the collision world here, because the two halves do not meet yet: this
 * engine refuses a step that would END inside a box, so a solid crate is one
 * the pig can never be inside, and a pickup collected on overlap is one it
 * can never collect. Whatever reconciles them — collecting off the step's
 * TARGET rather than its result, or a shove that resolves — is its own
 * piece of work; until then a crate is walked into and through.
 */
export const CRATE_TYPES = new Set([67, 68, 388])

/**
 * The PROMOTION POINT, object type 395 — the campaign's own currency lying on
 * the ground, and the one thing on a map that is walked into and is not a
 * crate.
 *
 * Eleven records over the 61 shipped maps and ten of them live: DESVAL and
 * EMPLACE carry two each, MASHED, GUNS, LIBERATE, FJORDS, EYRIE and TESTER one
 * each, and BAY's is inert because its field 14 is 0 rather than the 19 that
 * means a record hands something over. All ten live ones are IDENTICAL —
 * field 15 reads `weapon 1, link 0` and field 16 is 1 — so nothing in the
 * record says how much it is worth and every one of them is worth the same.
 */
export const PROPOINT_TYPE = 395

/** Something walked into rather than round: a crate with something in it, or
 * a promotion point. */
export const isPickup = (object: MapObject): boolean =>
  (CRATE_TYPES.has(object.type) || object.type === PROPOINT_TYPE) && object.contents !== null

/**
 * Whether a record is something a pig can run into at all — whatever its box's
 * size: every kind-0 record gets its box and the sweep walks every box
 * (`movement/sweep.md`, 0x406BB0), but for the kinds whose constructor takes
 * the body out of the physics, the flowers, the grass and the animals
 * (lib/game/bodiless.ts).
 *
 * Field 11 is the collision shape: kind 0 is a box, and kind 1 — every bridge,
 * ramp, step and roof piece, 94 records of nine models — is one too: a thin
 * turned plank for the tilted kinds (lib/game/ramps.ts, `plankOf`), the record's
 * own box for the rest, a bridge's abutments (0x4AA99A..0x4AAA4A,
 * objects/ramps.md § How a pig walks on one).
 */
export function isSolid(object: MapObject): boolean {
  if (isSpawnMarker(object)) return false
  if (isPickup(object)) return false
  if (isBodiless(object.name)) return false
  if (object.shape !== SHAPE_BOX && object.shape !== SHAPE_PIECE) return false
  return object.box.y > 0
}

/** One thing in the way — an oriented box, game space, Y-down. */
export interface Obstacle {
  /** The POG record's own id, so one can be taken out of the world again —
   * a crate that has been collected. */
  id: number
  /** Mutable, and only for the boxes that move: a VEHICLE being driven, and
   * set down on the ground under it (lib/game/hullSetDown.ts), a BIG_GUN or
   * PILLBOX being turned (lib/game/drive.ts, lib/game/gunTurn.ts), and a
   * breakable knocked loose (lib/game/wokenPieces.ts) or turning where it stands
   * (lib/game/turningPieces.ts), and the ambient airship
   * flying (lib/game/ambientAirships.ts), all through `ObstacleField.moveTo`.
   * Everything else is placed once at load and never touched. */
  x: number
  z: number
  /** The box's upper face: SMALLER than `bottom`, because Y counts down. */
  top: number
  bottom: number
  halfX: number
  halfZ: number
  /** How the box is turned about the vertical — `recordTurn` of the record,
   * which is the SAME turn the art gets: the stored yaw less a quarter, a
   * vehicle's yaw negated less a quarter, a pickup's yaw as it is
   * (lib/game/recordTurn.ts). The model's
   * +x then points along `(cos turn, −sin turn)` in game (x, z). */
  turn: number
  /**
   * A tilted piece — a ramp, a step, a roof: its box is the thin turned plank
   * (`plankOf`, lib/game/ramps.ts), and a pig rests on it by its own box
   * (`restingOn`).
   */
  sloped: boolean
  /**
   * How the box leans: its pitch and roll after the yaw (lib/game/hullFrame.ts).
   * A VEHICLE's body has it, so its box is turned AND leaned as the hull is
   * (`vehicleBodyOf`), and so have a tilted piece, whose pitch is its slope, and
   * a breakable knocked loose, from its first move on. `top` and `bottom` are
   * then the box's own faces before the lean, half its height either side of its
   * centre. Absent on every other record, whose box stands upright.
   */
  tilt?: HullTilt
}

/** Where a box that moves is now: across the ground, its turn, and how high —
 * a hull's height follows the ground it is set down on — and, for a vehicle's
 * body, how it leans. A breakable knocked loose may come to stand on another of
 * its sides (lib/game/propBox.ts), so its extents across go with it. */
export type ObstaclePose = Pick<Obstacle, 'x' | 'z' | 'turn' | 'top' | 'bottom' | 'tilt'> &
  Partial<Pick<Obstacle, 'halfX' | 'halfZ'>>

/** What locomotion asks about the things in its way. */
export interface Obstruction {
  /**
   * The top a pig with its feet at `footY` may step onto here — the highest
   * one that is less than `reach` above those feet, or level with them when there
   * is none (`tooTall`) — or null for nothing
   * to stand on.
   */
  standOn(x: number, z: number, footY: number, reach: number): number | null
  /**
   * Something in the way: a box the pig's body would be inside, whose top
   * is `reach` or further above its feet. Below that it is a step, not a
   * wall, and `standOn` has it.
   */
  blocks(x: number, z: number, footY: number, reach: number): boolean
  /**
   * Is this POINT inside something solid?
   *
   * `blocks` is shaped like a PIG — it works in feet, a step-up reach and a
   * body radius — and a bullet is none of those. The projectile update reads
   * the terrain table itself (0x43715f and three more inside 0x436xxx), so a
   * shot really is stopped by the world; this is the object half of that.
   */
  solid(x: number, y: number, z: number): boolean
  /** Every box filed within `reach` of (x, z), each once: what a projectile's
   * body is held against (lib/game/boxesMet.ts), which says WHICH record
   * stopped it. */
  around(x: number, z: number, reach: number): Obstacle[]
  /**
   * The top a FALLING body comes down on here — `standOn`'s with no reach, the
   * highest face at or below the feet — with which way that face looks and
   * whether it is a BUILDING's, or null for none.
   *
   * A flying pig's bounce off an object is answered by the object and never by
   * the map under it (`movement/pig-contact.md`, 0x470FEE, 0x4711DE): a
   * building with its own pair, anything else met at rest with the pig's own
   * (lib/game/pigContact.ts), off the face's own normal.
   */
  roof(x: number, z: number, footY: number): Roof | null
  /**
   * Every box that stops a body in the AIR with its feet at `feet`, one per
   * box — the ones `blocks` answers for with no reach — and the face each is
   * met on (lib/game/flightContact.ts).
   */
  touches(feet: Vec): Roof[]
}

/** The face of an object a body in the air meets: what a falling one lands on
 * (`Obstruction.roof`), or whatever a flight has run into
 * (`Obstruction.touches`). */
export interface Roof {
  /** The object's upper face's height over the spot, game Y-down. */
  top: number
  /** The face's normal, out of it: up is −y. */
  normal: Velocity
  /** A building's (body type 0x1359, `buildingKind`): a static body with a
   * pair of its own. Everything else in this world is met at rest. */
  building: boolean
}

/** Nothing in the way — the default when a map's objects failed to load. */
export const NO_OBSTACLES: Obstruction = {
  standOn: () => null,
  blocks: () => false,
  solid: () => false,
  around: () => [],
  roof: () => null,
  touches: () => []
}

/** The obstacle a POG record makes, or null when it is not solid: a vehicle's
 * own body (`vehicleBodyOf`), or the record's box. */
export function obstacleOf(object: MapObject): Obstacle | null {
  const kind = vehicleKind(object.name)
  if (kind !== null) return vehicleBodyOf(object, kind)
  return isSolid(object) ? boxOf(object) : null
}

/**
 * **A VEHICLE is its own kind's box, to everything that meets it** — a pig
 * walking into it, a round flying at it — not its record's.
 *
 * `[exe]` objects/vehicle-collision.md § The body and its box: a vehicle has
 * ONE body and ONE collider, the box class 0x4BC070, which the constructor
 * resizes per kind (0x499CB7..0x499D88, `Object::MakeCollider` 0x4AA830) into
 * `HULL_SHAPES` — whatever its record carries. That one body is what every
 * toucher's sweep meets: a pig's box against it (0x402610), a point against it
 * (0x4084C0; `movement/collision-box.md`). § The box turns with the hull: the
 * yaw (0x4A847E) and both leans (0x4A83EE, 0x4A850E) write the body's one 3×3,
 * so the box lies along the heading and leans as the hull does (`tilt`,
 * kept by `ObstacleField.moveTo`).
 *
 * It is centred on the BODY (lib/game/hullCollider.ts), as the hull's own
 * sweep is (lib/game/battle/bodies.ts): a ground hull's body is `up/2` over its
 * record box's bottom (0x49E720), so on flat ground the box reaches 96 under
 * the ground and 288 over it. Over the 61 shipped POGs every one of the 21
 * vehicle records is 384 high, the kind's `2·up`, so the box is the record's
 * height lowered by 96, and only the length differs — a TANK's 704 against its
 * record's 640, an AM_TANK's 640 against 704 (measured with a throwaway script
 * over `parsePog`).
 */
function vehicleBodyOf(object: MapObject, kind: number): Obstacle {
  const record = boxOf(object)
  const shape = HULL_SHAPES[kind]
  const body = mountCentre({ box: record, mount: 'vehicle', kind }).y
  return {
    ...record,
    ...colliderSpan(body, shape),
    halfX: shape.along,
    halfZ: shape.across,
    sloped: false,
    tilt: { pitch: 0, roll: 0 }
  }
}

/** A box in the world, turned by its yaw and lean. */
const bodyBox = (body: Obstacle, tilt: HullTilt): Oriented =>
  turnedBox({ x: body.x, y: (body.top + body.bottom) / 2, z: body.z }, body.turn, tilt, [
    body.halfX,
    (body.bottom - body.top) / 2,
    body.halfZ
  ])

/** A box that does not lean. */
const UPRIGHT: HullTilt = { pitch: 0, roll: 0 }

/** Any box of this world as an oriented box, game space: a vehicle's body, a
 * tilted piece's plank or a loose piece turned and leaned (`bodyBox`), every
 * other record upright and turned by its yaw, from its `top` to its `bottom`. */
export function orientedOf(box: Obstacle): Oriented {
  if (box.tilt !== undefined) return bodyBox(box, box.tilt)
  return bodyBox(box, UPRIGHT)
}

/** How far the corner of the pig's box is from its middle, across the ground:
 * 113 (`movement/collision-box.md` § Where the box stands). */
const PIG_CORNER_ACROSS = Math.hypot(PIG_HALF[0], PIG_HALF[2])

/** How far round a box it is filed: anything a pig's box about that spot could
 * touch, both corner radii — a box that leans has its whole corner radius. */
const spanOf = (box: Obstacle): number =>
  PIG_CORNER_ACROSS +
  (box.tilt === undefined
    ? Math.hypot(box.halfX, box.halfZ)
    : Math.hypot(box.halfX, (box.bottom - box.top) / 2, box.halfZ))

/**
 * The box a record describes, whether or not it is in the collision world —
 * a crate needs its own shape to be collected by (lib/game/pickups.ts) even
 * while it is not something to walk into.
 */
export function boxOf(object: MapObject): Obstacle {
  // Stored y is an elevation of the model's CENTRE, in the PMG's own height
  // space — so it rides HEIGHT_SCALE, exactly as the ground and the drawn
  // prop do. Game space is Y-down, so the centre negates and the box's own
  // half-height straddles it. Collision has to be the surface that is drawn:
  // `three/props.ts` scales the same way, and the two must not drift.
  const centre = -object.y * HEIGHT_SCALE
  const across = TRANSPOSED_BOX.has(object.name.toUpperCase())
  const sloped = isTilted(object)
  // A tilted piece's box is not the record's but the plank turned with the art
  // about the record's own place; the slope lifts its +x, a negative pitch.
  const { x, y, z } = sloped ? plankOf(object) : object.box
  const box: Obstacle = {
    id: object.id,
    x: object.x,
    z: object.z,
    top: centre - y / 2,
    bottom: centre + y / 2,
    halfX: (across ? z : x) / 2,
    halfZ: (across ? x : z) / 2,
    turn: recordTurn(object),
    sloped
  }
  return sloped ? { ...box, tilt: { pitch: -tiltUnits(object), roll: 0 } } : box
}

/**
 * A PICKUP's body as the exe's collision world has it: a cube of 128 round
 * the record's own place (`movement/sweep.md` § What is IN the list,
 * 0x4A8F2A), not the record's extents — and not in this remake's walking
 * world (`CRATE_TYPES` says why). The computer's gun test meets it
 * (lib/game/gunLine.ts). One a blast has thrown is where it was `moved` to.
 */
export const PICKUP_BOX = 128

export function pickupBox(object: MapObject, moved?: ObstaclePose): Obstacle {
  const box = { ...boxOf(object), ...moved }
  const centre = (box.top + box.bottom) / 2
  const half = PICKUP_BOX / 2
  return {
    ...box,
    top: centre - half,
    bottom: centre + half,
    halfX: PICKUP_BOX / 2,
    halfZ: PICKUP_BOX / 2,
    sloped: false
  }
}

/**
 * **Models whose stored extents lie ACROSS their own art**, so the footprint has
 * to be transposed to match what the player can see.
 *
 * Play: "моделька больше чем текстуры — с лицевой стороны и задней силовое поле —
 * нельзя подойти вплотную." Measured over every shipped map: of the 1113
 * box-shaped records whose extents ARE their model's own footprint, all but
 * sixteen match as stored — and **fourteen of those sixteen are the SHELTER**.
 * Every SHELTER in the game, at all four yaws (CAMP 270°, MASHED 0°, KEEP 180°,
 * HILLBASE 90°, …), carries 832×640 for art that measures 640×832. So it is not
 * the turn and it is not the reading: this one model's record data is the other
 * way round, in all fourteen places it is used.
 *
 * What play felt is the arithmetic: 96 units of collider hanging past the art on
 * two faces (an invisible wall you stop 96 further out from, on top of the pig's
 * own radius) and 96 units SHORT on the other two, which is the pair you could
 * walk into.
 *
 * A named exception rather than a rule, because the measurement says it is one.
 */
const TRANSPOSED_BOX = new Set(['SHELTER'])

/** Where a point falls in the box's own frame — the axes the art is on. */
function local(obstacle: Obstacle, x: number, z: number): { x: number; z: number } {
  const dx = x - obstacle.x
  const dz = z - obstacle.z
  const cos = Math.cos(obstacle.turn)
  const sin = Math.sin(obstacle.turn)
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
}

/**
 * The upper face at (x, z), game Y-down — `top` on an upright box, on a tilted
 * piece the height a pig's box there rests at (`restingOn`), and otherwise on one
 * that leans the height of its face over that spot, or of the point of it nearest
 * there.
 */
export function topAt(obstacle: Obstacle, x: number, z: number): number {
  const { tilt } = obstacle
  if (tilt === undefined) return obstacle.top
  const rest = obstacle.sloped ? restingOn(obstacle, tilt, x, z) : null
  return rest ?? onTopOf(obstacle, tilt, x, z).y
}

/**
 * Which way a box's upper face looks, out of it (up is −y): straight up on an
 * upright box, and its own up on one that leans — square to its slope on a
 * tilted piece.
 */
export function faceNormal(obstacle: Obstacle): Velocity {
  if (obstacle.tilt !== undefined) {
    const up = bodyBox(obstacle, obstacle.tilt).axes[1]
    return { x: -up.x, y: -up.y, z: -up.z }
  }
  return { x: 0, y: -1, z: 0 }
}

/**
 * The point of a leaning body's upper face that is over (x, z), or the one nearest
 * under it when the face ends short of there: a face leans in over less ground than
 * it covers lying flat, and a long sail half way up over far less
 * (lib/game/turningPieces.ts).
 */
function onTopOf(body: Obstacle, tilt: HullTilt, x: number, z: number): Vec {
  const { centre, axes, half } = bodyBox(body, tilt)
  const [along, up, across] = axes
  const over = { x: x - centre.x, z: z - centre.z }
  // The top face is where the box's own vertical reads `−half` (Y-down).
  const y = (-half[1] - up.x * over.x - up.z * over.z) / up.y
  const on = (axis: Vec, reach: number): number =>
    Math.max(-reach, Math.min(reach, axis.x * over.x + axis.y * y + axis.z * over.z))
  const [u, v] = [on(along, half[0]), on(across, half[2])]
  const at = (from: keyof Vec): number => centre[from] - up[from] * half[1] + along[from] * u + across[from] * v
  return { x: at('x'), y: at('y'), z: at('z') }
}

/**
 * Whether the pig's box, its feet at `footY`, is in an upright box of the map:
 * box against box (`movement/collision-box.md`, 0x402610), so a pig is stopped
 * with its side 80 from its middle on a face square to the world and with its
 * corner, 113 out, on one at 45 degrees. The circle through its corners is asked
 * first, because the routes ask this thousands of times.
 */
function bodyIn(obstacle: Obstacle, x: number, z: number, footY: number): boolean {
  if (!penetrates(obstacle, x, z, PIG_CORNER_ACROSS)) return false
  return overlap(pigBoxOn({ x, y: footY, z }), orientedOf(obstacle))
}

/** Two boxes that only share a face touch nothing, whatever the sums round to. */
const HAIR = 1e-6

/**
 * **Where a pig's box rests on a tilted piece's plank**: the feet's height at
 * which the box's bottom face comes down on it, or null where the plank reaches
 * under no part of the box.
 *
 * `[exe]` The walk moves the pig's whole box, 160 across and never turned, and
 * tests it against the plank's (`TryMove`, movement/step.md, 0x478EF9..0x4790D4;
 * box and box 0x402610, whose crossings of edges and faces are 0x401000;
 * `movement/collision-box.md`). So it is the box's uphill side that lies on the
 * slope: on a 45° piece climbed straight the feet are 80 over the face under the
 * pig's middle, and past the slope's upper edge the pig is held by that edge.
 */
function restingOn(plank: Obstacle, tilt: HullTilt, x: number, z: number): number | null {
  if (Math.hypot(x - plank.x, z - plank.z) > spanOf(plank)) return null
  return highestOver(bodyBox(plank, tilt), { x, z }, { x: PIG_HALF[0] - HAIR, z: PIG_HALF[2] - HAIR })
}

/** The height a box holds a pig up at over (x, z), or null where it does not: a
 * tilted piece by the pig's own box on its plank (`restingOn`), anything else as
 * far out as the pig's own length rather than its width (`PIG_HOLD`). */
function heldAt(obstacle: Obstacle, x: number, z: number): number | null {
  const { tilt } = obstacle
  if (tilt === undefined) return penetrates(obstacle, x, z, PIG_HOLD) ? obstacle.top : null
  if (obstacle.sloped) return restingOn(obstacle, tilt, x, z)
  const on = onTopOf(obstacle, tilt, x, z)
  return Math.hypot(on.x - x, on.z - z) <= PIG_HOLD ? on.y : null
}

/** How near the pig's centre comes to a box, in its own frame. */
export function penetrates(
  obstacle: Obstacle,
  x: number,
  z: number,
  radius: number
): boolean {
  const point = local(obstacle, x, z)
  const nearX = Math.max(-obstacle.halfX, Math.min(obstacle.halfX, point.x))
  const nearZ = Math.max(-obstacle.halfZ, Math.min(obstacle.halfZ, point.z))
  const gapX = point.x - nearX
  const gapZ = point.z - nearZ
  return gapX * gapX + gapZ * gapZ <= radius * radius
}

/**
 * How near a face has to come to the feet to BE what they are standing on.
 *
 * One unit of a world whose tile is 512 and whose pig is 320 tall: this is the
 * "same height" test and nothing more, so it stays a unit rather than becoming
 * a tolerance anybody is tempted to tune.
 */
export const STANDING_ON = 1

/** Tiles the buckets are this wide — a tile, like everything else. */
const BUCKET = 512

/**
 * The map's solid objects, bucketed so a step tests a handful rather than
 * all 370 of them.
 */
export class ObstacleField implements Obstruction {
  private readonly buckets = new Map<number, Obstacle[]>()
  /** Records taken out of the world since it was built: a crate a pig has
   * collected is no longer something to push against. */
  private readonly gone = new Set<number>()
  /** …and the ones that have been DRIVEN off their filed position, so a field
   * elsewhere can be told (`changes`). */
  private readonly shifted = new Set<number>()
  /** The mounts out of the physics for now (`passOver`). */
  private passed: (id: Obstacle['id']) => boolean = () => false
  /** The breakables and the pickups knocked loose (`setLoose`). */
  private readonly loose = new Set<Obstacle['id']>()
  /** The boxes put in mid-battle that no record placed (`add`). */
  private readonly placed = new Set<number>()
  /** The map's pickups, which are no boxes here (`CRATE_TYPES`), and where each one
   * a blast has thrown now lies: kept for `changes` alone. */
  private readonly pickups: ReadonlySet<number>
  private readonly thrown = new Map<number, ObstaclePose>()
  readonly obstacles: Obstacle[] = []
  /** The records that are BUILDINGS (`buildingKind`), the one class here a
   * flying pig meets with a pair of its own (`roof`). */
  private readonly buildings = new Set<number>()

  constructor(objects: MapObject[]) {
    this.pickups = new Set(objects.filter(isPickup).map(({ id }) => id))
    for (const object of objects) {
      const obstacle = obstacleOf(object)
      if (!obstacle) continue
      this.obstacles.push(obstacle)
      if (buildingKind(object.name) !== null) this.buildings.add(object.id)
      this.file(obstacle)
    }
  }

  private cell(x: number, z: number): { col: number; row: number } {
    return { col: Math.floor(x / BUCKET), row: Math.floor(z / BUCKET) }
  }

  /** File a box under every cell its footprint can reach: turned any way, a box
   * stays inside the circle round its corners. */
  private file(box: Obstacle): void {
    const span = spanOf(box)
    const from = this.cell(box.x - span, box.z - span)
    const to = this.cell(box.x + span, box.z + span)
    for (let col = from.col; col <= to.col; col++) {
      for (let row = from.row; row <= to.row; row++) {
        const key = col * 65536 + row
        this.buckets.set(key, [...(this.buckets.get(key) ?? []), box])
      }
    }
  }

  /** …and take it out of every cell it is filed under. */
  private unfile(box: Obstacle): void {
    for (const [key, list] of this.buckets) {
      const at = list.indexOf(box)
      if (at >= 0) {
        const kept = [...list]
        kept.splice(at, 1)
        this.buckets.set(key, kept)
      }
    }
  }

  /** Everything that could reach (x, z), less whatever has been removed. */
  private filed(x: number, z: number): Obstacle[] {
    const { col, row } = this.cell(x, z)
    const here = this.buckets.get(col * 65536 + row) ?? []
    return this.gone.size === 0 ? here : here.filter((box) => !this.gone.has(box.id))
  }

  /** …and less the mounts out of the physics (`passOver`): what a body meets. */
  private near(x: number, z: number): Obstacle[] {
    return this.filed(x, z).filter(({ id }) => !this.passed(id))
  }

  /**
   * Ask this of every box a moving BODY could meet, and leave out the ones it
   * answers for: a mount whose own gun has just fired (lib/game/launchHold.ts).
   *
   * `[exe]` Bit 0 of its body's `[+0x44]` keeps it off every sweep's candidates
   * (0x406A3F, 0x4171A8). A line asks no such bit (the scope's, 0x4082C0), so
   * `solid`, `stopper` and `live` still find it.
   */
  passOver(passed: (id: Obstacle['id']) => boolean): void {
    this.passed = passed
  }

  /**
   * Every box a body could meet (`near`) filed anywhere within `reach` of (x, z), each once — for a
   * body that can be in a cell its centre is not: a driven HULL
   * (lib/game/hullBody.ts), a projectile (lib/game/boxesMet.ts).
   */
  around(x: number, z: number, reach: number): Obstacle[] {
    const from = this.cell(x - reach, z - reach)
    const to = this.cell(x + reach, z + reach)
    const found = new Set<Obstacle>()
    for (let col = from.col; col <= to.col; col++) {
      for (let row = from.row; row <= to.row; row++) {
        for (const box of this.buckets.get(col * 65536 + row) ?? []) {
          if (!this.gone.has(box.id) && !this.passed(box.id)) found.add(box)
        }
      }
    }
    return [...found]
  }

  /** Take a record out of the collision world until something `restore`s it. */
  remove(id: number): void {
    this.gone.add(id)
  }

  /**
   * What has been taken out, and what has MOVED — the whole difference
   * between this field and the one built from the same objects.
   *
   * It is here for the AI's process, which keeps a field of its own and is
   * sent this snapshot with every ask (lib/game/brainPort.ts, `SceneryDelta`).
   * A snapshot rather than a stream of events because replaying a snapshot
   * twice is a no-op and a missed event is forever.
   */
  changes(): {
    gone: number[]
    moved: ({ id: number } & ObstaclePose)[]
  } {
    return {
      gone: [...this.gone],
      moved: [
        ...[...this.shifted].flatMap((id) => {
          const box = this.obstacles.find((one) => one.id === id)
          if (!box) return []
          const { x, z, turn, top, bottom, halfX, halfZ } = box
          const pose = { id, x, z, turn, top, bottom, halfX, halfZ }
          return [box.tilt === undefined ? pose : { ...pose, tilt: { ...box.tilt } }]
        }),
        ...[...this.thrown].map(([id, pose]) => ({ ...pose, id }))
      ]
    }
  }

  /**
   * **Move one.** The first thing in this world that is not nailed down: a
   * VEHICLE is a solid box that drives (lib/game/drive.ts), so its bucket
   * membership has to follow it or it would go on blocking the tile it was
   * parked in and pass clean through everything else.
   *
   * Buckets are 512 across and a tank's body is 704 by 384, so this is not a
   * refinement — one tile of driving and a field that only re-pointed the
   * obstacle would be wrong in both directions at once.
   *
   * Cheap enough at the rate it is called: one mount, on the frames a player
   * is actually driving or turning it, the few pieces knocked loose, and, on
   * every step of the battle, every sail, pump's arm and radar dish of the map
   * (`turningPieces.ts`): five at the most on one map, FINAL's pumps. It
   * re-files the box under the cells its new footprint can reach.
   *
   * The HEIGHT moves with it: a hull is set down on the ground under it every
   * frame it drives (lib/game/hullSetDown.ts), and a pig walking up to one, or
   * another hull, meets it where it now stands.
   *
   * A PICKUP has no box here, and is remembered for `changes`: the computer weighs
   * walking to it and shooting past it where it lies now.
   */
  moveTo(id: number, pose: ObstaclePose): void {
    if (this.pickups.has(id)) {
      this.thrown.set(id, pose)
      return
    }
    const box = this.obstacles.find((one) => one.id === id)
    if (!box) return
    this.unfile(box)
    box.x = pose.x
    box.z = pose.z
    box.turn = pose.turn
    box.top = pose.top
    box.bottom = pose.bottom
    // A vehicle's pose is its BODY's, its kind's box about the body
    // (lib/game/hullCollider.ts, `colliderBox`), and it leans as the hull now does.
    if (pose.tilt !== undefined) box.tilt = { pitch: pose.tilt.pitch, roll: pose.tilt.roll }
    // …and a piece knocked loose stands on whichever side is down.
    box.halfX = pose.halfX ?? box.halfX
    box.halfZ = pose.halfZ ?? box.halfZ
    if (!this.placed.has(id)) this.shifted.add(id)
    this.file(box)
  }

  /**
   * **Put in a box that no record placed**, mid-battle: the AMBIENT AIRSHIP's,
   * whose body the vehicle constructor builds in the physics when the battle
   * sends it (0x47079B; with no cargo the body stays in, 0x499ECA —
   * `objects/airship.md` § The ambient airship), so a round, a pig or a lob
   * meets its box from then on (lib/game/ambientAirships.ts). It moves by
   * `moveTo`, and `discard` takes it out for good.
   *
   * Its id is its own, out of every record's range (the ambient airships count
   * down from −1), and it is no part of `changes`: a field built from the same
   * records never had it.
   */
  add(box: Obstacle): void {
    if (this.obstacles.some((one) => one.id === box.id)) throw new Error(`obstacles: box ${box.id} is already in the world`)
    this.obstacles.push(box)
    this.placed.add(box.id)
    this.file(box)
  }

  /** …and take one `add` put in out for good, as its object is deleted: the
   * body and its box go with it (`objects/vehicle-wreck.md` § The destructor). */
  discard(id: number): void {
    const at = this.obstacles.findIndex((one) => one.id === id)
    if (at < 0 || !this.placed.has(id)) return
    this.unfile(this.obstacles[at])
    this.obstacles.splice(at, 1)
    this.placed.delete(id)
  }

  /**
   * This one is knocked LOOSE, a body of its own (lib/game/wokenPieces.ts; a drum or an
   * empty crate, lib/game/wokenCrates.ts, until it lies still again), and a pig
   * in the air no longer lands on it or runs into it here: the two of them are one
   * contact, which the piece answers for both (lib/game/propBody.ts, `AwakeBody`),
   * and the pig's landing refuses a body that moves (0x479AD0). To a pig on its feet,
   * a shot and a hull it is still the box it was.
   */
  setLoose(id: Obstacle['id'], loose = true): void {
    if (loose) this.loose.add(id)
    else this.loose.delete(id)
  }

  /** …and put one back, which is what the map SCRIPT does when it places an
   * object that started off the map (lib/game/script.ts), and what the proving
   * ground does with a crate that was taken (lib/game/scenery.ts). A collected
   * crate anywhere else never returns. */
  restore(id: number): void {
    this.gone.delete(id)
  }

  /**
   * What holds the pig up is its OWN BODY resting on something — `PIG_HOLD`, half
   * the length of the drawn pig — so it is held while any part of it is over the
   * edge, the way a box on a ledge is.
   *
   * That was tried the other way, by the feet alone, and the tutorial says no:
   * the GAP in CAMP's first bridge is 512 and a running jump carries 493, so the
   * only way over it is to reach the far side with one's own body — 512 less the
   * 196 either side is 120, which a jump clears easily. Held by the feet, the step
   * is impossible. The cost is that a pig stands up to 196 units out over a drop
   * before it falls, and that is what a box on a ledge does in a solver that cannot
   * tip it.
   *
   * A TILTED piece gets none of that length: it holds a pig by the pig's own
   * box (`restingOn`).
   */
  standOn(x: number, z: number, footY: number, reach: number): number | null {
    const on = this.highestUnder(this.near(x, z), x, z, footY, reach)
    return on === null ? null : on.top
  }

  /** …and WHICH box holds it there. Y counts down, so the highest is the smallest
   * number. */
  private highestUnder(
    among: readonly Obstacle[],
    x: number,
    z: number,
    footY: number,
    reach: number
  ): { box: Obstacle; top: number } | null {
    let best: { box: Obstacle; top: number } | null = null
    for (const box of among) {
      const top = heldAt(box, x, z)
      if (top === null || tooTall(top, footY, reach)) continue
      if (best === null || top < best.top) best = { box, top }
    }
    return best
  }

  /** What is near a pig in the AIR: all but the pieces knocked loose (`setLoose`). */
  private nearInTheAir(x: number, z: number): Obstacle[] {
    const here = this.near(x, z)
    return this.loose.size === 0 ? here : here.filter(({ id }) => !this.loose.has(id))
  }

  roof(x: number, z: number, footY: number): Roof | null {
    const on = this.highestUnder(this.nearInTheAir(x, z), x, z, footY, 0)
    if (on === null) return null
    return { top: on.top, normal: faceNormal(on.box), building: this.buildings.has(on.box.id) }
  }

  blocks(x: number, z: number, footY: number, reach: number): boolean {
    return this.near(x, z).some((obstacle) => inTheWay(obstacle, x, z, footY, reach))
  }

  touches(feet: Vec): Roof[] {
    const { x, y, z } = feet
    return this.nearInTheAir(x, z)
      .filter((obstacle) => inTheWay(obstacle, x, z, y, 0))
      .flatMap((obstacle) => {
        const normal = contactNormal(pigBoxOn(feet), orientedOf(obstacle))
        return normal === null ? [] : [{ top: topAt(obstacle, x, z), normal, building: this.buildings.has(obstacle.id) }]
      })
  }

  solid(x: number, y: number, z: number): boolean {
    return this.stopper(x, y, z) !== null
  }

  /** …and WHICH record's box the point is in, or null for none. */
  stopper(x: number, y: number, z: number): number | null {
    for (const obstacle of this.filed(x, z)) {
      if (holds(obstacle, x, y, z)) return obstacle.id
    }
    return null
  }

  /** Every box still in the world, where it now stands. */
  live(): Obstacle[] {
    return this.gone.size === 0
      ? [...this.obstacles]
      : this.obstacles.filter((box) => !this.gone.has(box.id))
  }
}

/** Whether a POINT is inside a box. Y counts DOWN, so inside is between the
 * top and the bottom that way round; a point has no radius of its own. Into a
 * box that leans, a vehicle's body or a tilted piece's plank, the point is taken
 * by its frame (`contains`). */
export function holds(obstacle: Obstacle, x: number, y: number, z: number): boolean {
  if (obstacle.tilt !== undefined) return contains(bodyBox(obstacle, obstacle.tilt), { x, y, z })
  if (y < obstacle.top || y > obstacle.bottom) return false
  return penetrates(obstacle, x, z, 0)
}

/**
 * Whether a top is too tall for feet at `footY` to step onto. One EXACTLY `reach` over
 * them is: the exe's boxes touch when faces only meet, an edge ending on the other's
 * face counting (0x401000, `t` over 0 and up to 1, 0x4010F0..0x401114), so the step
 * up's probe with its bottom on that top hits it (0x478F6C, 0x479053). Only a pig
 * whose whole footprint is over the top is let past there, and no step or slide ends
 * so: a step is shorter than the pig's box. With no reach
 * the question is what the feet are ON, and a top level with them holds them.
 */
const tooTall = (top: number, footY: number, reach: number): boolean =>
  reach > 0 ? top <= footY - reach : top < footY

/**
 * Whether a box is a WALL to a pig whose step ends at (x, z) with its feet at
 * `footY`: the pig's box (lib/game/pigBox.ts) is in it, and its top there is
 * `tooTall`; a lower one is a step onto it (`standOn`).
 *
 * A tilted piece overhead is a wall like any box: the pig's head meets its
 * underside (`movement/sweep.md`, 0x406BB0: every box is tested, and nothing is
 * let past for what stands over it).
 */
function inTheWay(obstacle: Obstacle, x: number, z: number, footY: number, reach: number): boolean {
  const { tilt } = obstacle
  if (tilt === undefined) {
    if (!tooTall(obstacle.top, footY, reach)) return false // a step, not a wall
    if (obstacle.bottom <= footY - PIG_HEIGHT) return false // the pig walks under
    return bodyIn(obstacle, x, z, footY)
  }
  if (obstacle.sloped) {
    const rest = restingOn(obstacle, tilt, x, z)
    if (rest === null || !tooTall(reach > 0 ? rest : rest + HAIR, footY, reach)) return false
  } else if (!tooTall(topAt(obstacle, x, z), footY, reach)) return false
  return overlap(pigBoxOn({ x, y: footY, z }), bodyBox(obstacle, tilt))
}

/** Where another pig is standing: its feet, its box over them (lib/game/pigBox.ts). */
export interface PigBody {
  x: number
  z: number
  /** The FEET, game Y-down. */
  y: number
}

/** Whether two pigs are standing in each other — the same test `withPigs`
 * blocks a step by, asked about a pair rather than about a destination. Two
 * boxes along the same axes, so they share an inner point when they do on every
 * axis (`movement/collision-box.md`, 0x402610). */
export const bodiesOverlap = (a: PigBody, b: PigBody): boolean =>
  Math.abs(a.x - b.x) < 2 * PIG_HALF[0] &&
  Math.abs(a.y - b.y) < 2 * PIG_HALF[1] &&
  Math.abs(a.z - b.z) < 2 * PIG_HALF[2]

/**
 * The static field plus the pigs that are not the one moving. A pig is
 * never something to stand on: its top is a whole body height up, which no
 * step-up envelope reaches, so it can only ever be in the way.
 *
 * **`at` is where the moving body IS, and every pig it is ALREADY inside is
 * dropped from the list.** Without it a body that overlaps another is held
 * there for good: `blocks` is a test on the DESTINATION alone, the flight
 * zeroes its horizontal velocity the first frame one comes back true
 * (lib/game/locomotion.ts), and every direction out of an overlap is still
 * inside it. Play found what that costs on a BAYONET — "свинья будто на месте
 * летит пол секунды вместо настоящего отбрасывания" — and the arithmetic says
 * it could never have worked: a walking pig is stopped with its box on the box
 * of the one it is walking at, which is the same distance this
 * blocks at, so a body struck at melee range starts its flight already on the
 * boundary. A blast catching two pigs shoulder to shoulder is the same trap,
 * which is the other half of what play saw ("граната тоже както странно
 * отбросила").
 *
 * A body cannot be pushed further INTO the pig it overlaps by this, because it
 * cannot be pushed at all — the only thing being dropped is a refusal that had
 * no way out.
 */
export function withPigs(field: Obstruction, pigs: PigBody[], at?: PigBody): Obstruction {
  const inTheWay = at ? pigs.filter((pig) => !bodiesOverlap(pig, at)) : pigs
  return {
    standOn: (x, z, footY, reach) => field.standOn(x, z, footY, reach),
    blocks(x, z, footY, reach) {
      if (field.blocks(x, z, footY, reach)) return true
      return inTheWay.some((pig) => bodiesOverlap(pig, { x, y: footY, z }))
    },
    // The pigs are not part of these two: a round is resolved against a pig by
    // its own test, so that it can hurt it (lib/game/bullets.ts).
    solid: (x, y, z) => field.solid(x, y, z),
    around: (x, z, reach) => field.around(x, z, reach),
    roof: (x, z, footY) => field.roof(x, z, footY),
    // …nor is one a wall in the AIR: what a flight makes of another pig is
    // lib/game/battle/pigMeeting.ts's.
    touches: (feet) => field.touches(feet)
  }
}
