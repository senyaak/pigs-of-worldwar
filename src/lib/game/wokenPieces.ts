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
// **What wakes one.** The wake refuses a piece the map fixed, but with ten bodies or
// more awake it breaks the piece instead, a fixed one too, that test being the first
// (0x4A9786..0x4A97BB). It is called by a blast (lib/game/blast.ts), by a hull driven
// or a pig walking home into it (lib/game/battle/pieceBump.ts), and above all by the
// piece's own count, which the NUDGE starts (lib/game/nudge.ts): a piece that wakes
// (0x4A97DF) or breaks (0x48D795) nudges what stands over it. A piece of a building
// set whose count woke it is thrown as well (0x48E534..0x48E714).
//
// The exe walks every object once a frame, in the order they were made, after the
// physics has moved the awake ones: each has its update, count first, and then, if it
// is done for, its break handler (0x4A8982, 0x4A8985). So does `walk`: one that is
// nudged by a piece made before it counts on that same frame.
//
// The thud a touch makes is lib/game/pieceThud.ts's.
//
// `[gap]` A dead pig's boots, which the exe wakes and the ground puts back to sleep
// (0x48EA42..0x48EA54), are #1344's.

import { FRAME_SECONDS } from './ballistics'
import type { MapObject } from '../formats/pog'
import type { Emit } from './events'
import type { Pig } from './game'
import type { FlightGround } from './hullFlight'
import { createCountdowns, nudges } from './nudge'
import type { Mover } from './nudge'
import type { Obstacle, ObstacleField } from './obstacles'
import { orientedOf } from './obstacles'
import type { Oriented, Vec } from './orientedBox'
import { CANOPY_MODEL, isBridge, isStructure } from './breakable'
import { PieceHit, takeDamage } from './pieceDamage'
import { countAtRest, rustles, THUD_JITTER, THUD_PITCH, thudVolume } from './pieceThud'
import { DAMAGE_UNIT } from './projectile'
import { betweenProps, propBoxAt, spinAboutOwnZ, stepProp, wakeProp } from './propBody'
import type { NearBody, PropBody, PropPose } from './propBody'
import { placedBody, standAt } from './propBox'
import { NO_TURN } from './quaternion'
import { isTilted } from './ramps'
import type { Rand } from './random'
import type { Target } from './targets'
import { THROWN_LIMIT } from './terrain'

/** What a contact costs a loose piece, in points: `TakeDamage(0x10, 0)`. */
const TOUCH_DAMAGE = 0x10 / DAMAGE_UNIT

/** The updates awake past which its next contact takes everything (0x48EA59). */
const WORN_AFTER = 0x64

/** The bodies awake at which a wake breaks the piece instead (0x4A978E..0x4A9796). */
const TOO_MANY_AWAKE = 10

/** The throw a building set's piece gets when its count runs out: 70 and
 * `rand() & 31` more a frame, level (0x48E70B..0x48E710). */
const THROW_LEAST = 0x46
const THROW_MORE = 0x1f

/** A pig as the loose pieces know it (lib/game/battle/loosePigs.ts). */
export interface PigNear extends NearBody {
  id: Pig['id']
  /** On its feet with nothing but a roof under them, `[pig+0x382]` 0: the one kind
   * of pig a nudge finds (0x4A9DE2). */
  perched: boolean
}

export interface WokenWorld {
  /** Everything breakable still standing (lib/game/targets.ts). */
  targets: Target[]
  /** Whether the map has put this one out yet (lib/game/scenery.ts). */
  present(id: Target['id']): boolean
  /** The map's records, for the box each was placed with. */
  objects: readonly MapObject[]
  obstacles: ObstacleField
  /** How a machine that turns where it stands is turned now, which its body wakes
   * with; null for any other piece (lib/game/turningPieces.ts, `poseOf`). */
  turned(id: Target['id']): PropPose | null
  ground: FlightGround
  /** The crates lying on the ground, each its body. */
  crates(): readonly Obstacle[]
  /** The hulls and the pickups on the move, which no piece meets yet
   * (lib/game/propBody.ts). */
  passing(): ReadonlySet<Obstacle['id']>
  buildings(): ReadonlySet<Obstacle['id']>
  /** Every pig a piece can meet. */
  pigs(): readonly PigNear[]
  /** A mover's nudge, for the pickups that stand over it (lib/game/pickupDamage.ts). */
  nudgePickups(mover: Mover): void
  /** The floor of this pig has gone, and its count with it: it drops. */
  dropPig(id: Pig['id']): void
  /** `[0x4DE944]`: how many bodies of any kind are awake, these pieces among them
   * (lib/game/battle/awake.ts). */
  awakeBodies(): number
  /** The battle's own stream: every machine draws the same. */
  rand: Rand
}

/** A loose piece as it is drawn. */
export interface PieceShot extends PropPose {
  id: Target['id']
}

export interface WokenPieces {
  /**
   * **The wake 0x4A9720** of the piece with this id: its body, for whoever wakes it
   * to give a motion, which the exe's callers write after. The body it has, when it
   * is awake already. Null for a piece the map marks fixed (0x4A97AE..0x4A97BB), for
   * one it broke, ten bodies being awake, and for one that is not there or has no
   * record: a dead pig's boots, which the exe does wake (`[gap]` #1344).
   *
   * `by` is the map's record of the vehicle or the pig whose own update wakes it; none
   * for a blast, which is made after every piece (`updateToCome`).
   */
  wake(id: Target['id'], by?: MapObject['id'] | null): PropBody | null
  /** The body of an awake piece, for a thrown lob to push (lib/game/lobThing.ts); null
   * for one at rest or done for. */
  bodyOf(id: Target['id']): PropBody | null
  /** A blow has broken this piece and taken it off the list: its break handler runs
   * on the next frame, and what stood over it is nudged. */
  broke(id: Target['id']): void
  /** A hit on an awake piece by no weapon, in points: broken by it, it goes at its own
   * update, and no wait after a blow begins. */
  hurt(id: Target['id'], amount: number): void
  /** The box of a vehicle, or a thrown lob, going at `velocity`, units a frame, has touched it: an awake
   * piece thuds and pays what any contact costs it (the shared tail
   * 0x48EE12..0x48EF32); one at rest does neither. `by` is that vehicle's record when it
   * touched it from its own update, driven or settling (0x49E913), and none when the
   * world step's sweep did, as it does for every lob. */
  touched(id: Target['id'], velocity: Vec, by?: MapObject['id'] | null): void
  /** It is done for with no blow, `[obj+0x31]` = 1, and goes in its smoke: a dead pig's
   * boots under a hull (0x48EB87..0x48EB8F). */
  finish(id: Target['id']): void
  /** Whether something nudged is still counting down to its wake, which holds the
   * turn as the awake do (`[0x537FC0]`, 0x48E518). */
  counting(): boolean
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
  /** `[obj+0xB0]`: its updates awake. */
  updates: number
  /** `[obj+0xAC]`: its updates since its last thud. */
  sinceThud: number
  /** Whether it makes the bush's sound and not the crate's. */
  rustles: boolean
  /** It has nothing left, and goes at its own update. */
  gone: boolean
}

/** The updates a piece still has to come in the frame it is touched in, 1 or 0: the exe
 * walks its objects in the order they were made (0x4A7DDC..0x4A7E00), a map's in its
 * records' order (`objects/load-order.md`), so one touched from the update of a thing
 * made before it has its own later in that same walk, and one touched from the update of a
 * thing behind it has had it (`objects/prop-thud.md` § The count). */
const updateToCome = (id: Target['id'], by: MapObject['id'] | null): number => (by !== null && by < id ? 1 : 0)

export function createWokenPieces(world: WokenWorld, emit: Emit): WokenPieces {
  const records = new Map(world.objects.map((one) => [one.id, one]))
  const pieces = new Map<Target['id'], Piece>()
  /** The counts a nudge has started, 0x48E50D of a piece and 0x46CD01 of a pig. */
  const counts = createCountdowns<Target['id']>(world.rand)
  const pigCounts = createCountdowns<Pig['id']>(world.rand)
  /** `[obj+0xAC]` of each a nudge has started, before it wakes. A second nudge starts the
   * count to the wake anew and leaves this one alone (0x4A9DEC..0x4A9DF9). */
  const atRest = new Map<Target['id'], number>()
  /** `[obj+0xAC]` of a piece at rest. */
  const countBefore = (id: Target['id']): number => {
    const counted = atRest.get(id)
    if (counted !== undefined) return counted
    const record = records.get(id)
    // What has no record is never woken (`wake`), and never nudged.
    return record === undefined ? 0 : countAtRest(record.name)
  }
  /** The pieces that have broken, and nudge at their turn of the next walk. */
  const fallen = new Map<Target['id'], Mover>()
  /** Real time not stepped yet: every awake body steps on the world's one clock. */
  let carry = 0

  /** Whether a blow has broken it since it was last stepped: the blast, the blade
   * and the round take a piece off the one list themselves. */
  const broken = ({ target }: Piece): boolean => !world.targets.includes(target)

  /** Put the piece, for everything that asks where it is, where it is drawn. */
  const show = ({ target, body }: Piece, at: PropPose): void => standAt(target, world.obstacles, at, body.half)

  /** The box a piece at rest stands in. */
  const boxAtRest = (record: MapObject): Oriented => {
    const { at, half } = placedBody(record)
    return propBoxAt(world.turned(record.id) ?? at, half)
  }

  /** The nudge 0x4A9800 of a mover, `self` its id when it is a piece. */
  const nudge = (mover: Mover, self: Target['id'] | null): void => {
    for (const { id, atRest, bodiless } of world.targets) {
      if (id === self || bodiless || pieces.has(id) || !world.present(id)) continue
      if (atRest && !mover.anyPiece) continue
      const record = records.get(id)
      if (record === undefined || record.name.toUpperCase() === CANOPY_MODEL) continue
      if (nudges(mover, boxAtRest(record))) counts.arm(id)
    }
    for (const { id, perched, box } of world.pigs()) if (perched && nudges(mover, box)) pigCounts.arm(id)
    world.nudgePickups(mover)
  }

  /** What a record's piece nudges as. */
  const moverOf = (id: Target['id'], box: Oriented, anyPiece: boolean): Mover => {
    const record = records.get(id)
    return { box, bridge: record !== undefined && isBridge(record.name), anyPiece }
  }

  /** It goes, with no blow. */
  const remove = (target: Target, at: PropPose): void => {
    world.targets.splice(world.targets.indexOf(target), 1)
    pieces.delete(target.id)
    counts.forget(target.id)
    emit({ kind: 'broke', target: target.id, at: { x: at.x, y: at.y, z: at.z }, bog: target.bog, worn: true })
  }

  /** One contact at `speed`, units a frame; true when the piece has nothing left. The
   * thud is before the end of it: a piece this very touch breaks is heard. `toCome` is
   * `updateToCome`: a vehicle's update runs here after the frame's walk, so the count has
   * that update in it already. */
  const touch = (piece: Piece, speed: number, toCome = 0): boolean => {
    const { target, body, updates } = piece
    const volume = thudVolume(speed, piece.sinceThud - toCome)
    if (volume !== null) {
      piece.sinceThud = toCome
      const at = { x: Math.trunc(body.x), y: Math.trunc(body.y), z: Math.trunc(body.z) }
      emit({ kind: 'pieceThudded', at, rustles: piece.rustles, volume, pitch: THUD_PITCH + (world.rand() & THUD_JITTER) })
    }
    if (takeDamage(target, TOUCH_DAMAGE) === PieceHit.Broke) return true
    if (updates <= WORN_AFTER) return false
    const amount = target.health
    const at = { x: body.x, y: body.y, z: body.z }
    emit({ kind: 'damaged', at, amount: Math.trunc(amount), structure: target.printsHit })
    return takeDamage(target, amount) === PieceHit.Broke
  }

  /** The solids near it that are at rest, and the pigs, on the ground or off it. */
  const bodiesNear = (piece: Piece): NearBody[] => {
    const { body, target } = piece
    const reach = Math.hypot(...body.half) + Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z)
    const passing = world.passing()
    const buildings = world.buildings()
    const boxes = world.obstacles
      .around(body.x, body.z, reach)
      .filter(({ id }) => id !== target.id && !pieces.has(id) && !passing.has(id))
      .map((box) => ({ box: orientedOf(box), building: buildings.has(box.id) }))
    const crates = world.crates().map((box) => ({ box: orientedOf(box), building: false }))
    // The sweep's own pre-test, the two corner radii (0x406A2D).
    return [...boxes, ...crates, ...world.pigs()].filter(
      ({ box: { centre, half } }) =>
        Math.hypot(centre.x - body.x, centre.y - body.y, centre.z - body.z) <= reach + Math.hypot(...half)
    )
  }

  /** One exe frame of one's body: the world step and its contacts. */
  const move = (piece: Piece): void => {
    const met = stepProp(piece.body, bodiesNear(piece), world.ground)
    if (piece.tilted && met.ground !== null) piece.gone = true
    for (const speed of met.speeds) piece.gone = touch(piece, speed) || piece.gone
  }

  /** The awake end of its own update; what it nudges as, when it is done for. */
  const live = (piece: Piece): Mover | null => {
    const { body, target } = piece
    // A kind that does not move goes before `[obj+0xA5]` is cleared, so it nudges as
    // one that broke at rest does (0x48E748..0x48E75E).
    const atOnce = target.healBack === null && !piece.gone
    if (target.healBack === null) piece.gone = true
    piece.updates++
    if (Math.abs(Math.trunc(body.x)) > THROWN_LIMIT || Math.abs(Math.trunc(body.z)) > THROWN_LIMIT) {
      // The words the object is filed by, whole, its height left as it is.
      body.x = Math.trunc(body.from.x)
      body.z = Math.trunc(body.from.z)
      piece.gone = true
    }
    if (!piece.gone) return null
    show(piece, body)
    remove(target, body)
    return moverOf(target.id, propBoxAt(body, body.half), atOnce)
  }

  const wake = (id: Target['id'], by: MapObject['id'] | null = null): PropBody | null => {
    const awake = pieces.get(id)
    if (awake !== undefined && !broken(awake)) return awake.body
    const target = world.targets.find((one) => one.id === id)
    const record = records.get(id)
    if (target === undefined || record === undefined) return null
    const { at: placed, half } = placedBody(record)
    const at = world.turned(id) ?? placed
    const mover = moverOf(id, propBoxAt(at, half), true)
    if (world.awakeBodies() >= TOO_MANY_AWAKE) {
      remove(target, at)
      // A fixed one's own nudge is refused by its bit (0x4A9826).
      if (!target.fixed) fallen.set(id, mover)
      return null
    }
    if (target.fixed) return null
    const body = wakeProp(at, half)
    pieces.set(id, {
      target,
      body,
      tilted: isTilted(record),
      updates: 0,
      sinceThud: countBefore(id) + updateToCome(id, by),
      rustles: rustles(record.name),
      gone: false
    })
    // A pig in the air is answered by the piece from here on (`bodiesNear`).
    world.obstacles.setLoose(id)
    nudge(mover, id)
    // (0x4A97EC)
    target.atRest = false
    return body
  }

  /** The throw a building set's piece gets with its count's last frame, whatever the
   * wake made of it (no test between 0x48E52F and 0x48E534): level, the way its own x
   * axis bears with z the other way, and a spin about its own z
   * (`objects/woken-matrix.md` § The push). */
  const throwOff = (id: Target['id']): void => {
    const speed = THROW_LEAST + (world.rand() & THROW_MORE)
    const piece = pieces.get(id)
    if (piece === undefined) return
    const { body } = piece
    const [along] = propBoxAt(body, body.half).axes
    const bearing = Math.atan2(along.x, -along.z)
    body.velocity = { x: speed * Math.sin(bearing), y: 0, z: speed * Math.cos(bearing) }
    body.spin = spinAboutOwnZ(body)
  }

  /** One object's turn of the walk: its update, then its break handler. */
  const turnOf = (id: Target['id']): void => {
    // (0x48DC33..0x48DC42)
    const awake = pieces.get(id)
    if (awake !== undefined) awake.sinceThud++
    else if (counts.running().includes(id)) atRest.set(id, countBefore(id) + 1)
    if (counts.due(id)) {
      wake(id)
      const record = records.get(id)
      if (record !== undefined && isStructure(record.name)) throwOff(id)
    }
    const piece = pieces.get(id)
    if (piece !== undefined && broken(piece)) {
      // A blow broke it awake, which leaves `[obj+0xA5]` 0 (0x48DB9A).
      pieces.delete(id)
      fallen.set(id, moverOf(id, propBoxAt(piece.body, piece.body.half), false))
    } else if (piece !== undefined) {
      const mover = live(piece)
      if (mover !== null) fallen.set(id, mover)
    }
    const mover = fallen.get(id)
    if (mover === undefined) return
    fallen.delete(id)
    nudge(mover, id)
  }

  /** Every object with something to do, in the order they were made; one that gets it
   * from another made before it has its turn in the same walk. */
  const walk = (): void => {
    let last = -Infinity
    for (;;) {
      const next = Math.min(...[...pieces.keys(), ...counts.running(), ...fallen.keys()].filter((id) => id > last))
      if (next === Infinity) break
      turnOf(next)
      last = next
    }
    for (const id of pigCounts.running()) {
      if (!pigCounts.due(id)) continue
      const pig = world.pigs().find((one) => one.id === id)
      if (pig === undefined || pig.awake !== undefined) continue
      world.dropPig(id)
      // The wake nudges for a pig too, which finds only what is loosened (0x4A9DA3).
      nudge({ box: pig.box, bridge: false, anyPiece: false }, null)
    }
  }

  const counting = (): boolean => counts.running().length > 0 || pigCounts.running().length > 0 || fallen.size > 0

  return {
    wake,
    bodyOf(id) {
      const piece = pieces.get(id)
      return piece === undefined || piece.gone || broken(piece) ? null : piece.body
    },
    broke(id) {
      counts.forget(id)
      const record = records.get(id)
      // One that was awake is found out by its own turn.
      if (record !== undefined && !pieces.has(id)) fallen.set(id, moverOf(id, boxAtRest(record), true))
    },
    hurt(id, amount) {
      const piece = pieces.get(id)
      if (piece === undefined || piece.gone || broken(piece)) return
      const { target, body } = piece
      const hit = takeDamage(target, amount)
      if (hit === PieceHit.Refused) return
      const at = { x: body.x, y: body.y, z: body.z }
      emit({ kind: 'damaged', at, amount, structure: target.printsHit, metal: target.metal })
      if (hit === PieceHit.Broke) piece.gone = true
    },
    touched(id, { x, y, z }, by = null) {
      const piece = pieces.get(id)
      if (piece === undefined || piece.gone || broken(piece)) return
      const { velocity } = piece.body
      piece.gone = touch(piece, Math.hypot(velocity.x - x, velocity.y - y, velocity.z - z), updateToCome(id, by))
    },
    finish(id) {
      const target = world.targets.find((one) => one.id === id)
      if (target === undefined) return
      const { x, y, z } = target
      remove(target, { x, y, z, turn: NO_TURN })
    },
    counting,
    awake: () => [...pieces.values()].filter((one) => !broken(one)).length,
    drawn: () =>
      [...pieces.values()]
        .filter((one) => !broken(one))
        .map(({ target, body }) => ({ id: target.id, ...betweenProps(body, carry / FRAME_SECONDS) })),
    update(delta) {
      if (pieces.size === 0 && !counting()) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        for (const one of [...pieces.values()]) if (!one.gone && !broken(one)) move(one)
        walk()
      }
      for (const one of pieces.values()) if (!broken(one)) show(one, betweenProps(one.body, carry / FRAME_SECONDS))
    }
  }
}
