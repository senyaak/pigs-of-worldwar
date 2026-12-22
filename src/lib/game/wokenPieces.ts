// THE BREAKABLES KNOCKED LOOSE: what wakes one, the frames it lives for after, and
// what ends it.
//
// `[exe]` A piece of scenery is a body asleep until the wake 0x4A9720 puts it on
// the world's awake list (`objects/breakable-wake.md` § The wake 0x4A9720). What
// moves it from then on is the world step (lib/game/propBody.ts). What it makes of
// its frames is its class's own, vtable 0x4BD440:
//
// **The rest rule never puts it to sleep.** The world's rest rule 0x415460 passes
// over a body whose bit 0x20 is clear (0x415477..0x415480), and the piece clears its
// own on its first awake update (0x48E772..0x48E77E) (`objects/woken-life.md`). So it
// lies where it fell, still stepped and still touching, and WEARS OUT:
//
// - every contact, with the ground (slot +0x50, 0x48E8D0) or with a body (slot
//   +0x54, 0x48EA80), costs it an eighth of a point (0x48E96A..0x48E97C,
//   0x48EF12..0x48EF1E), so a piece of 1 point, a target or the dummy, breaks at
//   its first (0x48DB23);
// - awake for more than 100 frames, it loses all it has at the next one
//   (0x48EA59..0x48EA6D, 0x48EF20..0x48EF32), the count being its updates awake
//   (0x48E784); only a target, a stand or the dummy prints the number then
//   (0x48D9C2..0x48D9D4, lib/game/breakable.ts `printsHit`);
// - a TILTED piece, `[obj+0x8A]`, goes at its first touch of the ground
//   (0x48E956..0x48E966).
//
// Two more things end one in its own update, 0x48DC10:
//
// - a kind with `[obj+0xB2]` 0 — the bushes, the trees, a machine's parts, the
//   outhouse — goes on the first update after the wake (0x48E748..0x48E752);
// - one whose whole x or z is past ±15871 is put back where the last frame left it,
//   across the ground, and goes (0x48E877..0x48E8A7). The test's third axis, a
//   height past ±32766, is not built: no piece falls or is thrown that far.
//
// Gone is the break handler 0x48D750 (0x4A8985), the one a blow's break runs.
//
// `[gap]` The thud a touch makes is #813's; what a tenth body awake does to the
// wake (the count is lib/game/battle/awake.ts), which blows wake a piece, and the
// pieces it wakes beside it, are #590's: nothing in a battle calls `wake` yet. A dead pig's boots, which the exe
// wakes and the ground puts back to sleep (0x48EA42..0x48EA54), are #1344's.

import { FRAME_SECONDS } from './ballistics'
import type { MapObject } from '../formats/pog'
import type { Emit } from './events'
import type { FlightBody, FlightGround } from './hullFlight'
import type { Obstacle, ObstacleField } from './obstacles'
import { orientedOf } from './obstacles'
import { printsHit } from './breakable'
import { PieceHit, takeDamage } from './pieceDamage'
import { DAMAGE_UNIT } from './projectile'
import { betweenProps, stepProp, wakeProp } from './propBody'
import type { PropBody, PropPose } from './propBody'
import { placedBody, standAt } from './propBox'
import { isTilted } from './ramps'
import type { Target } from './targets'
import { THROWN_LIMIT } from './terrain'

/** What a contact costs a loose piece, in points: `TakeDamage(0x10, 0)`. */
const TOUCH_DAMAGE = 0x10 / DAMAGE_UNIT

/** The updates awake past which its next contact takes everything (0x48EA59). */
const WORN_AFTER = 0x64

export interface WokenWorld {
  /** Everything breakable still standing (lib/game/targets.ts). */
  targets: Target[]
  /** The map's records, for the box each was placed with. */
  objects: readonly MapObject[]
  obstacles: ObstacleField
  /** How a machine that turns where it stands is turned now, which its body wakes
   * with; null for any other piece (lib/game/turningPieces.ts, `poseOf`). */
  turned(id: Target['id']): PropPose | null
  ground: FlightGround
  /** The crates lying on the ground, each its body. */
  crates(): readonly Obstacle[]
  /** The records that are vehicles, which no piece meets yet, and buildings. */
  vehicles(): ReadonlySet<number>
  buildings(): ReadonlySet<number>
}

/** A loose piece as it is drawn. */
export interface PieceShot extends PropPose {
  id: Target['id']
}

export interface WokenPieces {
  /**
   * **The wake 0x4A9720** of the piece with this id: its body, for whoever wakes it
   * to give a motion, which the exe's callers write after. The body it has, when it
   * is awake already. Null for a piece the map marks fixed (0x4A97AE..0x4A97BB), and
   * for one that is not there or has no record: a dead pig's boots, which the exe
   * does wake (`[gap]` #1344).
   */
  wake(id: Target['id']): PropBody | null
  /** How many are awake. Every wait for the world to be still waits for them, the
   * awake list being what it asks (0x415420, lib/game/battle/waits.ts). */
  awake(): number
  /** Every one, where it is drawn. */
  drawn(): PieceShot[]
  update(delta: number): void
}

interface Piece {
  target: Target
  body: PropBody
  tilted: boolean
  /** Whether its own TakeDamage prints the number of a hit (0x48D9C2..0x48D9D4). */
  printsNumber: boolean
  /** `[obj+0xB0]`: its updates awake. */
  updates: number
}

export function createWokenPieces(world: WokenWorld, emit: Emit): WokenPieces {
  const records = new Map(world.objects.map((one) => [one.id, one]))
  const pieces = new Map<Target['id'], Piece>()
  /** Real time not stepped yet: every awake body steps on the world's one clock. */
  let carry = 0

  /** Whether a blow has broken it since it was last stepped: the blast, the blade
   * and the round take a piece off the one list themselves. */
  const broken = ({ target }: Piece): boolean => !world.targets.includes(target)

  /** Put the piece, for everything that asks where it is, where it is drawn. */
  const show = ({ target, body }: Piece, at: PropPose): void => standAt(target, world.obstacles, at, body.half)

  /** It goes, where it now is. */
  const finish = (piece: Piece): void => {
    const { target, body } = piece
    show(piece, body)
    world.targets.splice(world.targets.indexOf(target), 1)
    pieces.delete(target.id)
    emit({ kind: 'broke', target: target.id, at: { x: body.x, y: body.y, z: body.z }, bog: target.bog, worn: true })
  }

  /** One contact; true when the piece has nothing left. */
  const touch = ({ target, body, updates, printsNumber }: Piece): boolean => {
    if (takeDamage(target, TOUCH_DAMAGE) === PieceHit.Broke) return true
    if (updates <= WORN_AFTER) return false
    const amount = target.health
    const at = { x: body.x, y: body.y, z: body.z }
    emit({ kind: 'damaged', at, amount: Math.trunc(amount), structure: printsNumber })
    return takeDamage(target, amount) === PieceHit.Broke
  }

  /** The solids near it that are at rest. */
  const atRestNear = (piece: Piece): FlightBody[] => {
    const { body, target } = piece
    const reach = Math.hypot(...body.half) + Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z)
    const vehicles = world.vehicles()
    const buildings = world.buildings()
    const boxes = world.obstacles
      .around(body.x, body.z, reach)
      .filter(({ id }) => id !== target.id && !pieces.has(id) && !vehicles.has(id))
      .map((box) => ({ box: orientedOf(box), building: buildings.has(box.id) }))
    const crates = world.crates().map((box) => ({ box: orientedOf(box), building: false }))
    // The sweep's own pre-test, the two corner radii (0x406A2D).
    return [...boxes, ...crates].filter(
      ({ box: { centre, half } }) =>
        Math.hypot(centre.x - body.x, centre.y - body.y, centre.z - body.z) <= reach + Math.hypot(...half)
    )
  }

  /** One exe frame of one: the world step and its contacts, then its own update. */
  const frame = (piece: Piece): void => {
    const { body, target, tilted } = piece
    const { x, z } = body
    const met = stepProp(body, atRestNear(piece), world.ground)
    let gone = tilted && met.ground !== null
    for (let i = met.bodies.length + (met.ground === null ? 0 : 1); i > 0; i--) gone = touch(piece) || gone
    if (target.healBack === null) gone = true
    piece.updates++
    if (Math.abs(Math.trunc(body.x)) > THROWN_LIMIT || Math.abs(Math.trunc(body.z)) > THROWN_LIMIT) {
      // The words the object is filed by, whole, its height left as it is.
      body.x = Math.trunc(x)
      body.z = Math.trunc(z)
      gone = true
    }
    if (gone) finish(piece)
  }

  return {
    wake(id) {
      const awake = pieces.get(id)
      if (awake !== undefined && !broken(awake)) return awake.body
      const target = world.targets.find((one) => one.id === id)
      const record = records.get(id)
      if (target === undefined || record === undefined || target.fixed) return null
      const { at, half } = placedBody(record)
      const body = wakeProp(world.turned(id) ?? at, half)
      pieces.set(id, { target, body, tilted: isTilted(record), printsNumber: printsHit(record.name), updates: 0 })
      // (0x4A97EC)
      target.atRest = false
      return body
    },
    awake: () => [...pieces.values()].filter((one) => !broken(one)).length,
    drawn: () =>
      [...pieces.values()]
        .filter((one) => !broken(one))
        .map(({ target, body }) => ({ id: target.id, ...betweenProps(body, carry / FRAME_SECONDS) })),
    update(delta) {
      for (const [id, one] of pieces) if (broken(one)) pieces.delete(id)
      if (pieces.size === 0) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        for (const one of [...pieces.values()]) frame(one)
      }
      for (const one of pieces.values()) show(one, betweenProps(one.body, carry / FRAME_SECONDS))
    }
  }
}
