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

import { SHAPE_BOX } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { colliderSpan } from './hullCollider'
import type { Velocity } from './ballistics'
import { contactNormal } from './boxContact'
import { isBodiless } from './bodiless'
import { buildingKind } from './buildings'
import type { HullTilt } from './hullFrame'
import { mountCentre } from './mountCentre'
import { contains, overlap, turnedBox } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import { PIG_HALF, pigBoxOn } from './pigBox'
import { isTilted, isWalkway } from './ramps'
import { recordTurn } from './recordTurn'
import { isSpawnMarker } from './spawns'
import { HEIGHT_SCALE, fromExeY } from './terrain'
import { HULL_SHAPES, vehicleKind } from './vehicles'

/**
 * **How far past an EDGE a pig is still held up: half its own LENGTH, 196.**
 *
 * The drawn body is 182 across and **393 nose to tail** (`pcgru_hi`, bone offsets
 * resolved and halved). How near a WALL it may stand is its box
 * (lib/game/pigBox.ts); how far over a drop it still stands is here its length
 * along the ground, a body being held while any part of it is over the edge.
 *
 * The tutorial is what forces the second one, and it is the same argument this
 * class was built on: the GAP in CAMP's first bridge is 512 and a running jump
 * carries 303, so nothing narrower than 104 either side can cross it — and the
 * tutorial's own words are JUMP THE GAP. Half the pig's length is 196, which
 * clears it; half its width is 91, which cannot.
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
 * Field 11 is the collision shape: kind 0 is a box. Kind 1 —
 * every bridge, ramp, step and roof piece, 94 records of nine models — is a
 * box in the exe too, a thin turned plank for the tilted kinds
 * (objects/ramps.md § How a pig walks on one); building that is the rest of
 * #393. Until it is, the remake walks the record's own box for six of the nine
 * (`isWalkway`, lib/game/ramps.ts): a ramp's box gets a top that CLIMBS across
 * it — its y extent is the rise and its x extent the run — and an abutment's
 * stays flat.
 */
export function isSolid(object: MapObject): boolean {
  if (isSpawnMarker(object)) return false
  if (isPickup(object)) return false
  if (isBodiless(object.name)) return false
  if (object.shape !== SHAPE_BOX && !isWalkway(object.name)) return false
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
   * vehicle's yaw negated less a quarter (lib/game/recordTurn.ts). The model's
   * +x then points along `(cos turn, −sin turn)` in game (x, z). */
  turn: number
  /**
   * A tilted piece's upper face is not level: it climbs from `bottom` at the
   * box's local −x end to `top` at its +x end, the way the art's own slope runs
   * once it is tilted (lib/game/ramps.ts) — the remake's stand-in for the exe's
   * turned plank (`isWalkway`). False everywhere else, where `top` is the
   * whole face.
   */
  sloped: boolean
  /**
   * A VEHICLE's body, and how it leans: its pitch and roll after the yaw
   * (lib/game/hullFrame.ts), so the box is turned AND leaned as the hull is
   * (`vehicleBodyOf`). A breakable knocked loose has one too, from its first
   * move on. Absent on every other record, whose box stands upright.
   */
  tilt?: HullTilt
}

/** Where a box that moves is now: across the ground, its turn, and how high —
 * a hull's height follows the ground it is set down on — and, for a vehicle's
 * body, how it leans. A breakable knocked loose may come to stand on another of
 * its sides (lib/game/propBox.ts), so its extents across go with it. */
export type ObstaclePose = Pick<Obstacle, 'x' | 'z' | 'turn' | 'top' | 'bottom' | 'tilt'> &
  Partial<Pick<Obstacle, 'halfX' | 'halfZ' | 'sloped'>>

/** What locomotion asks about the things in its way. */
export interface Obstruction {
  /**
   * The top a pig with its feet at `footY` may step onto here — the highest
   * one that is no more than `reach` above those feet — or null for nothing
   * to stand on.
   */
  standOn(x: number, z: number, footY: number, reach: number): number | null
  /**
   * Something in the way: a box the pig's body would be inside, whose top
   * is further than `reach` above its feet. Below that it is a step, not a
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
  /**
   * …and WHICH record stopped it, or null for nothing in the way.
   *
   * A bullet needs the id, not the yes/no: half the boxes on a map belong to
   * something BREAKABLE, and a shot that is swallowed by a dummy's collider
   * without hurting the dummy is a shot that hit and did nothing. Play found
   * exactly that — "пуля врезается в манекен и ничего не происходит"
   * (lib/game/bullets.ts).
   */
  stopper(x: number, y: number, z: number): number | null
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
   * met on (lib/game/flightContact.ts). `from` is where the feet came from,
   * which only a ramp asks (`rampNormal`).
   */
  touches(feet: Vec, from: Vec): Roof[]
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
  stopper: () => null,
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

/** A vehicle's body in the world: its kind's box, turned by its yaw and lean. */
const bodyBox = (body: Obstacle, tilt: HullTilt): Oriented =>
  turnedBox({ x: body.x, y: (body.top + body.bottom) / 2, z: body.z }, body.turn, tilt, [
    body.halfX,
    (body.bottom - body.top) / 2,
    body.halfZ
  ])

/** A box that does not lean: every record but a vehicle's body. */
const UPRIGHT: HullTilt = { pitch: 0, roll: 0 }

/** Any box of this world as an oriented box, game space: a vehicle's body or a
 * loose piece turned and leaned (`bodyBox`), every other record upright and turned by its
 * yaw, from its `top` to its `bottom` — a ramp's whole box, the slope not
 * cut off it. */
export function orientedOf(box: Obstacle): Oriented {
  if (box.tilt !== undefined) return bodyBox(box, box.tilt)
  return bodyBox(box, UPRIGHT)
}

/** How far the corner of the pig's box is from its middle, across the ground:
 * 113 (`movement/collision-box.md` § Where the box stands). */
const PIG_CORNER_ACROSS = Math.hypot(PIG_HALF[0], PIG_HALF[2])

/** How far round a box it is filed: anything a pig's box about that spot could
 * touch, both corner radii — a vehicle's body may lean, so its own is the whole
 * box's. */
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
  return {
    id: object.id,
    x: object.x,
    z: object.z,
    top: centre - object.box.y / 2,
    bottom: centre + object.box.y / 2,
    halfX: (across ? object.box.z : object.box.x) / 2,
    halfZ: (across ? object.box.x : object.box.z) / 2,
    turn: recordTurn(object),
    sloped: isTilted(object)
  }
}

/**
 * A PICKUP's body as the exe's collision world has it: a cube of 128 round
 * the record's own place (`movement/sweep.md` § What is IN the list,
 * 0x4A8F2A), not the record's extents — and not in this remake's walking
 * world (`CRATE_TYPES` says why). The computer's gun test meets it
 * (lib/game/gunLine.ts). Its height is the exe's, so it halves into ours. One a
 * blast has thrown is where it was `moved` to.
 */
export const PICKUP_BOX = 128

export function pickupBox(object: MapObject, moved?: ObstaclePose): Obstacle {
  const box = { ...boxOf(object), ...moved }
  const centre = (box.top + box.bottom) / 2
  const half = fromExeY(PICKUP_BOX / 2)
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
 * The upper face at (x, z), game Y-down — `top` on a box, and on a RAMP the
 * height of the slope over that spot.
 *
 * Clamped to the box, so a pig whose radius reaches the low end before its
 * centre does gets the ramp's own foot rather than a level off the end of it.
 */
export function topAt(obstacle: Obstacle, x: number, z: number): number {
  if (obstacle.tilt !== undefined) return onTopOf(obstacle, obstacle.tilt, x, z).y
  if (!obstacle.sloped) return obstacle.top
  const along = local(obstacle, x, z).x
  const climbed = (Math.max(-obstacle.halfX, Math.min(obstacle.halfX, along)) + obstacle.halfX) / (2 * obstacle.halfX)
  return obstacle.bottom + (obstacle.top - obstacle.bottom) * climbed
}

/**
 * Which way a box's upper face looks, out of it (up is −y): straight up on a
 * level box; on a RAMP square to the slope `topAt` climbs, which rises along
 * the box's own +x, `(cos turn, −sin turn)` in game (x, z); on a vehicle's body
 * its own up as it leans.
 */
export function faceNormal(obstacle: Obstacle): Velocity {
  if (obstacle.tilt !== undefined) {
    const up = bodyBox(obstacle, obstacle.tilt).axes[1]
    return { x: -up.x, y: -up.y, z: -up.z }
  }
  if (!obstacle.sloped) return { x: 0, y: -1, z: 0 }
  // Y-down height per unit along: negative, since the top is the smaller y.
  const rise = (obstacle.top - obstacle.bottom) / (2 * obstacle.halfX)
  const size = Math.hypot(rise, 1)
  return { x: (rise * Math.cos(obstacle.turn)) / size, y: -1 / size, z: (-rise * Math.sin(obstacle.turn)) / size }
}

/**
 * Which face of a RAMP a body in the air is met on, its feet now at `feet` and
 * come from `from`: the slope itself when they came down or across onto it from
 * over it, and otherwise the side of its footprint nearest them. The exe's
 * turned plank is met by its own box; this slope is the remake's stand-in for
 * it, held under the feet alone (`bodyIn`), so its faces are asked there too.
 */
function rampNormal(ramp: Obstacle, feet: Vec, from: Vec): Velocity {
  if (penetrates(ramp, from.x, from.z, 0) && from.y <= topAt(ramp, from.x, from.z) + STANDING_ON) return faceNormal(ramp)
  const at = local(ramp, feet.x, feet.z)
  const along = ramp.halfX - Math.abs(at.x) < ramp.halfZ - Math.abs(at.z)
  const out = along ? { x: Math.sign(at.x), z: 0 } : { x: 0, z: Math.sign(at.z) }
  const cos = Math.cos(ramp.turn)
  const sin = Math.sin(ramp.turn)
  return { x: out.x * cos + out.z * sin, y: 0, z: -out.x * sin + out.z * cos }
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
 *
 * A RAMP is asked at the feet alone. Measured on CAMP's own bridge: with the
 * body's width, a pig climbing the lower ramp stalls short of the join, because
 * the body ahead of it touches the upper ramp's footprint while the feet are
 * still below the low end of it — a clamped top that far above the feet is a
 * wall by the envelope. A slope has no side to be shouldered into; walk at the
 * high side of one and the envelope still refuses it, off the centre.
 */
function bodyIn(obstacle: Obstacle, x: number, z: number, footY: number): boolean {
  if (obstacle.sloped) return penetrates(obstacle, x, z, 0)
  if (!penetrates(obstacle, x, z, PIG_CORNER_ACROSS)) return false
  return overlap(pigBoxOn({ x, y: footY, z }), orientedOf(obstacle))
}

/** Whether a box holds up a pig at (x, z): as far out as its own length rather than
 * its width (`PIG_HOLD`). A slope still holds a pig by the feet alone. */
function holdsUp(obstacle: Obstacle, x: number, z: number): boolean {
  if (obstacle.tilt === undefined) return penetrates(obstacle, x, z, obstacle.sloped ? 0 : PIG_HOLD)
  const on = onTopOf(obstacle, obstacle.tilt, x, z)
  return Math.hypot(on.x - x, on.z - z) <= PIG_HOLD
}

/** The point of this box nearest (x, z) — in the world, not its own frame. */
function nearestOn(obstacle: Obstacle, x: number, z: number): { x: number; z: number } {
  const point = local(obstacle, x, z)
  const nearX = Math.max(-obstacle.halfX, Math.min(obstacle.halfX, point.x))
  const nearZ = Math.max(-obstacle.halfZ, Math.min(obstacle.halfZ, point.z))
  const cos = Math.cos(obstacle.turn)
  const sin = Math.sin(obstacle.turn)
  return { x: obstacle.x + nearX * cos + nearZ * sin, z: obstacle.z - nearX * sin + nearZ * cos }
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
  private near(x: number, z: number): Obstacle[] {
    const { col, row } = this.cell(x, z)
    const here = this.buckets.get(col * 65536 + row) ?? []
    return this.gone.size === 0 ? here : here.filter((box) => !this.gone.has(box.id))
  }

  /**
   * Every live box filed anywhere within `reach` of (x, z), each once — for a
   * body bigger than a cell, which a driven HULL is (lib/game/hullBody.ts):
   * its nose can be in a cell its centre is not.
   */
  around(x: number, z: number, reach: number): Obstacle[] {
    const from = this.cell(x - reach, z - reach)
    const to = this.cell(x + reach, z + reach)
    const found = new Set<Obstacle>()
    for (let col = from.col; col <= to.col; col++) {
      for (let row = from.row; row <= to.row; row++) {
        for (const box of this.buckets.get(col * 65536 + row) ?? []) {
          if (!this.gone.has(box.id)) found.add(box)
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
          const { x, z, turn, top, bottom, halfX, halfZ, sloped } = box
          const pose = { id, x, z, turn, top, bottom, halfX, halfZ, sloped }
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
    box.sloped = pose.sloped ?? box.sloped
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
   * the GAP in CAMP's first bridge is 512 and a running jump carries 303, so the
   * only way over it is to reach the far side with one's own body — 512 less the
   * 196 either side is 120, which a jump clears easily. Held by the feet, the step
   * is impossible. The cost is that a pig stands up to 196 units out over a drop
   * before it falls, and that is what a box on a ledge does in a solver that cannot
   * tip it.
   *
   * A RAMP still gets none of it — see `bodyIn` for why a slope has to
   * hold a pig by its feet.
   */
  standOn(x: number, z: number, footY: number, reach: number): number | null {
    const on = this.highestUnder(this.near(x, z), x, z, footY, reach)
    return on === null ? null : topAt(on, x, z)
  }

  /** …and WHICH box that top belongs to. Y counts down, so the highest face is
   * the smallest number. */
  private highestUnder(among: readonly Obstacle[], x: number, z: number, footY: number, reach: number): Obstacle | null {
    let best: Obstacle | null = null
    let bestTop = 0
    for (const obstacle of among) {
      const top = topAt(obstacle, x, z)
      if (top < footY - reach) continue // too tall to step onto
      if (!holdsUp(obstacle, x, z)) continue
      if (best === null || top < bestTop) {
        best = obstacle
        bestTop = top
      }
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
    return { top: topAt(on, x, z), normal: faceNormal(on), building: this.buildings.has(on.id) }
  }

  blocks(x: number, z: number, footY: number, reach: number): boolean {
    const here = this.near(x, z)
    return here.some((obstacle) => this.inTheWay(here, obstacle, x, z, footY, reach))
  }

  /** Whether this one box, of those `here`, is in the way (`blocks`). */
  private inTheWay(here: Obstacle[], obstacle: Obstacle, x: number, z: number, footY: number, reach: number): boolean {
    if (obstacle.tilt !== undefined) return bodyBlocks(obstacle, obstacle.tilt, x, z, footY, reach)
    if (topAt(obstacle, x, z) >= footY - reach) return false // a step, not a wall
    if (obstacle.bottom <= footY - PIG_HEIGHT) return false // the pig walks under
    if (!bodyIn(obstacle, x, z, footY)) return false
    return !rampLeadsTo(here, obstacle, x, z)
  }

  touches(feet: Vec, from: Vec): Roof[] {
    const { x, y, z } = feet
    const here = this.nearInTheAir(x, z)
    return here
      .filter((obstacle) => this.inTheWay(here, obstacle, x, z, y, 0))
      .flatMap((obstacle) => {
        const normal = obstacle.sloped ? rampNormal(obstacle, feet, from) : contactNormal(pigBoxOn(feet), orientedOf(obstacle))
        return normal === null ? [] : [{ top: topAt(obstacle, x, z), normal, building: this.buildings.has(obstacle.id) }]
      })
  }

  /**
   * Whether a RAMP over this spot delivers the pig to that box's top — in
   * which case the box is where the ramp GOES and not a wall across it.
   *
   * The envelope is measured from the pig's feet, and a pig on a slope has its
   * feet half its box behind its front: 80 further up a 45° ramp is 80 higher.
   * So what is flush with a ramp reads as a wall from a stride away — measured
   * on CAMP, a pig stalls short of the join between the two ramp pieces and
   * again short of the deck at the top, both times against something exactly
   * level with the ramp under its own feet. The test is therefore the surface at the box's own EDGE,
   * where the pig will be standing when it touches: level with the box's top
   * or above it, and the box is the end of the climb.
   *
   * What it costs is written down: a pig can walk through the pillars UNDER a
   * bridge, since their tops are under the same walkway. Nothing in the exe
   * has been read either way: the exe's ramp is a turned plank, and this
   * whole surface is the remake's stand-in for it (lib/game/ramps.ts,
   * `isWalkway`).
   */

  solid(x: number, y: number, z: number): boolean {
    return this.stopper(x, y, z) !== null
  }

  stopper(x: number, y: number, z: number): number | null {
    for (const obstacle of this.near(x, z)) {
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
 * top and the bottom that way round; a point has no radius of its own. A
 * vehicle's body is its kind's box, turned and leaned (`vehicleBodyOf`): the
 * point is taken into its frame (`contains`). */
export function holds(obstacle: Obstacle, x: number, y: number, z: number): boolean {
  if (obstacle.tilt !== undefined) return contains(bodyBox(obstacle, obstacle.tilt), { x, y, z })
  if (y < topAt(obstacle, x, z) || y > obstacle.bottom) return false
  return penetrates(obstacle, x, z, 0)
}

/**
 * Whether a vehicle's body is a WALL to a pig whose step ends at (x, z): its
 * top over that spot within the step-up is a step onto it (`standOn`), as any
 * object's is; otherwise the pig's box (lib/game/pigBox.ts) in its own, turned
 * and leaned, is refused. No ramp leads onto one: a ramp's exception is for the
 * walkways' pieces (`rampLeadsTo`).
 */
function bodyBlocks(body: Obstacle, tilt: HullTilt, x: number, z: number, footY: number, reach: number): boolean {
  if (topAt(body, x, z) >= footY - reach) return false
  return overlap(pigBoxOn({ x, y: footY, z }), bodyBox(body, tilt))
}

function rampLeadsTo(near: Obstacle[], box: Obstacle, x: number, z: number): boolean {
  if (box.sloped) return false
  const edge = nearestOn(box, x, z)
  return near.some(
    (ramp) => ramp.sloped && penetrates(ramp, x, z, 0) && topAt(ramp, edge.x, edge.z) <= box.top
  )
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
    // The pigs are not part of this one: a bullet resolves a body itself, so
    // that it can hurt it (three/shots.ts).
    solid: (x, y, z) => field.solid(x, y, z),
    // A PIG is not a record and has no id, so it can never be the stopper: a
    // bullet is resolved against bodies by its own test (lib/game/bullets.ts).
    stopper: (x, y, z) => field.stopper(x, y, z),
    roof: (x, z, footY) => field.roof(x, z, footY),
    // …nor is one a wall in the AIR: what a flight makes of another pig is
    // lib/game/tumble.ts's (`around`, `barge`).
    touches: (feet, from) => field.touches(feet, from)
  }
}
