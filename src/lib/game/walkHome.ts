// A pig thrown past the line WALKS HOME, and one in the water SWIMS ASHORE.
//
// Play, 2026-08-26: "там можно чтобы взрывом отбросило за проходимую границу
// вроде - но потом обратно свин сам бежит." The exe's whole of it is
// `terrain/boundary.md` and `water/notes.md` in the disasm repo:
//
// - the counter, `[pig+0x1A8]`, in the pig's per-frame update on every frame of
//   every pig, 0x46CD20..0x46CEB0: frames outside the box, zero in the air and
//   riding, and on any hurt but one of exactly 0 (0x467BF4, `hurt` below);
// - past 0x32 of them the shore search, `Pig::MakeForShore` 0x472DD0 (`homeFrom`
//   below), for any pig but the acting one, and for that one in mode 13 only;
// - and the water's own call of the same search, inside the box as well as out,
//   after five frames in it and not while mad (0x47004A..0x470079), on the same
//   terms: any pig but the acting one whatever the mode, that one in mode 13 only.
//   Past the line the bite restarts the counter every frame, so in the water out
//   there too this is what starts the walk;
// - state 2, 0x46DCEB..0x46E10A: turn on the spot, then the pig's ordinary walk
//   along the bearing, out on the first step on dry, clear ground inside the box;
// - the wait: every frame of the counter, in the water (0x47000D) and of the walk
//   raises `[0x537FC0]`, the first test of the wait a turn ends through (0x495288,
//   `waiting` below).
//
// The same search and the same state 2 have a third caller in the battle, the
// computer's: the arm of a mine or a charge calls `Pig::MakeForShore` on its own
// pig from the AI's step (0x446300, `ai/executor-arms.md` § The arms, 0x446010),
// mid-turn, in whatever mode, inside the box or out (`makeForShore` below). The
// fire's swimming arm is the fourth (0x448ACC, `ai/fire.md` § 1), through the
// same entry (lib/game/fireStep.ts).
//
// What the mechanism under it is, is ours: a walking pig has a locomotion state
// of its own and takes the same step the driven pig does (lib/game/locomotion.ts,
// `goingHome`), which is what the exe's `Pig::Walk` amounts to.
//
// **AND THE THREE WAYS IT NEVER COMES BACK** (`terrain/boundary.md`):
//
// - past ±0x3DFF on x or z, at once, flying or not (0x46CF10) — a corpse too, since
//   the test asks no health (0x46CEB6 lets out states 8, 3 and 4 only) — and
// - still out after 500 frames, walk or no walk (0x46CEDC):
//   the pig is put back at its own cell — `[pig+0x2C]`, where the world step filed it
//   at the end of the last frame — and comes apart there, tallied as killed, the turn
//   handed on if it was the acting pig (0x46CFF2..0x46D076). On the training ground
//   the same arm clamps x and z to ±12288 instead and the pig lives (0x46D087).
//   `offTheMap` below.
// - no ray of the search finding a tile, the drowning's arm: dead on the spot
//   with no dying, its kind off the wrong tile, nobody's kill (0x4730D5..0x47320F;
//   lib/game/noShore.ts). `setOff` below.
//
// Pure: pigs, a terrain query and a clock in, positions and deaths out.

import { FRAME_SECONDS } from './ballistics'
import { TILE_STEP, TILE_WALL, TILE_WATER } from '../formats/pmg'
import type { Emit } from './events'
import { standsWounded, winded } from './exertion'
import type { Pig } from './game'
import { isDead, kill, woundBand } from './health'
import {
  ANIM,
  WALL_CLIMB,
  createLocomotion,
  heightWord,
  inWater,
  restingY,
  stepAhead,
  swimClip,
  updateLocomotion,
  strideOut,
  wayIsFree
} from './locomotion'
import type { Intent, LocomotionState } from './locomotion'
import { probeAccepts } from './homeProbe'
import { noShoreDeath } from './noShore'
import { NO_OBSTACLES, withPigs } from './obstacles'
import type { ObstacleField, Obstruction } from './obstacles'
import { THROWN_LIMIT, WATER_TYPES, WORLD_LIMIT, clampToWorld } from './terrain'
import type { TerrainQuery } from './terrain'
import type { Tumbles } from './tumble'
import { walkGrantFor } from './walkGrant'

/** The eight compass steps, in TILES — the pair table at 0x4D1010 read in
 * order, `(dx at +0, dz at +4)` every 8 bytes. */
const RAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1]
]

/** How far along one ray the search looks (`cmp eax,10h`, 0x4730a3). */
const RAY_TILES = 16

/**
 * How long a pig is in the water before it makes for the shore: more than five
 * frames of `[pig+0x384]` (`cmp dword ptr [esi+384h],5`, 0x47004a).
 */
const SOAK_BEFORE_SHORE = 5 * FRAME_SECONDS

/** How long a pig stands outside before it looks for home: past this many frames
 * of the counter (`cmp [pig+0x1A8],0x32`, 0x46CE84). */
export const STAND_OUTSIDE = 0x32 * FRAME_SECONDS

/** How long it may be out at all: `[game+0x4E0]`, written once (0x48F2F4) and read
 * once (0x46CEDC). */
export const OUT_TOO_LONG = 0x1f4 * FRAME_SECONDS

/** Standing to turn, how far off the bearing it may set off: 0x40 of a 4096 turn
 * (`cmp eax,0x40`, 0x46DEBB). */
export const FACING_HOME = (0x40 / 4096) * 2 * Math.PI

/** Within this of the target on BOTH x and z, the walk has arrived (`cmp eax,0x4C`,
 * 0x46DD64, 0x46DD9F). */
export const ARRIVED = 0x4c

/** The tiles a target may be on: 8..0x37 on either axis (0x472EC9). */
const inTheBox = (tile: number): boolean => tile >= 8 && tile < 0x38

/** The height half of the box and of the bound: inside 0x8002..0x7FFE, the word
 * (`heightWord`) compared at 0x46CDA0 and 0x46CDCC, and again at 0x46CF68 and
 * 0x46CF94. */
const LINE_HEIGHT = 0x7ffe

const heightInside = (y: number): boolean => Math.abs(heightWord(y)) <= LINE_HEIGHT

/**
 * The box test of the counter: ±0x3000 inclusive is inside on x and z (`jl`/`jg`,
 * 0x46CD4C..0x46CE24), and the height inside `LINE_HEIGHT`.
 */
export const insideTheBox = ({ x, y, z }: Pig['position']): boolean =>
  Math.abs(x) <= WORLD_LIMIT && Math.abs(z) <= WORLD_LIMIT && heightInside(y)

/**
 * The walk's own test is one unit stricter: ±0x3000 itself still keeps it walking
 * (`jle`/`jge`, 0x46E04B..0x46E0CB).
 */
const clearOfTheLine = (x: number, z: number): boolean =>
  Math.abs(x) < WORLD_LIMIT && Math.abs(z) < WORLD_LIMIT

/**
 * Past the map's bound: x or z beyond ±0x3DFF (`cmp ax,0xC201` / `cmp ax,0x3DFF`,
 * 0x46CF10..0x46CFEC), or the height outside `LINE_HEIGHT` (0x46CF68, 0x46CF94).
 */
export const pastTheBound = ({ x, y, z }: Pig['position']): boolean =>
  Math.abs(x) > THROWN_LIMIT || Math.abs(z) > THROWN_LIMIT || !heightInside(y)

/**
 * `Pig::MakeForShore` (0x472DD0, `water/notes.md`, `terrain/boundary.md`): the tile
 * centre a pig at (x, z) makes for, or null when no ray found anything.
 *
 * Eight rays of sixteen tiles from the pig's own tile. A tile off the map ends a ray
 * and one outside the box is skipped, so a wall ring at ring 7 is never read. A wall
 * tile ends it unless `wallsPass`: on the training ground, a pig wearing none of the
 * swim's clips (0x472F40, the clip test 0x470160). A water tile is passed
 * over. Any other tile is the ray's candidate if `accepts` says a pig fits there
 * (0x478B80), and the ray goes on if not.
 *
 * The smallest dx² + dz² wins and the lower-numbered ray a tie (0x47322D..0x473244).
 * **A ray that found nothing still competes**: its record starts as the pig's own col
 * and row (0x472E49), and the compare does not ask. So near the map's low corner the
 * target comes out at (2·col, 2·row), often still outside, and the pig comes home in
 * hops that double.
 */
export function homeFrom(
  query: TerrainQuery,
  x: number,
  z: number,
  accepts: (x: number, z: number) => boolean,
  wallsPass: boolean
): { x: number; z: number } | null {
  const here = query.tileCentre(x, z)
  if (here === null) return null
  const { col, row } = here
  /** The world position of the tile (col + dx, row + dz): (col << 9) − 0x3F00, the
   * centre, off the pig's own (0x4732B0..0x4732D4). */
  const centre = (dx: number, dz: number): { x: number; z: number } => ({
    x: here.x + dx * TILE_STEP,
    z: here.z + dz * TILE_STEP
  })
  let found = false
  let nearest = Infinity
  let target = centre(0, 0)
  for (const [dx, dz] of RAYS) {
    let offset: readonly [number, number] = [col, row]
    for (let step = 1; step <= RAY_TILES; step++) {
      const c = col + dx * step
      const r = row + dz * step
      if (c < 0 || c > 0x3f || r < 0 || r > 0x3f) break
      if (!inTheBox(c) || !inTheBox(r)) continue
      const at = centre(dx * step, dz * step)
      const tile = query.tileAddress(at.x, at.z)
      if (tile === null) break
      if ((tile.type & TILE_WALL) !== 0 && !wallsPass) break
      if ((tile.type & TILE_WATER) !== 0 && WATER_TYPES.has(tile.type & 0x1f)) continue
      if (!accepts(at.x, at.z)) continue
      offset = [dx * step, dz * step]
      found = true
      break
    }
    const away = offset[0] * offset[0] + offset[1] * offset[1]
    if (away < nearest) {
      nearest = away
      target = centre(offset[0], offset[1])
    }
  }
  return found ? target : null
}

/** One pig outside the box, or in the water. */
interface Out {
  /** `[pig+0x1A8]`, as time. */
  seconds: number
  /** State 2, or null while it stands. */
  walk: Walk | null
}

/** State 2. */
interface Walk {
  /** `[pig+0x306]`, `[pig+0x30A]`. */
  target: { x: number; z: number }
  /** `[pig+0x1BC]`: facing it, and walking. */
  moving: boolean
  loco: LocomotionState
}

/** A pig on its way home about to step to `at`, its feet at the height it has. */
export type StepsTo = (pig: Pig, at: { x: number; y: number; z: number }) => void

export interface WalkHome {
  /**
   * One step, over every pig on the map, in every mode.
   *
   * `acting` is the pig whose turn it is, `walkAway` is mode 13, the only mode that
   * pig goes home in (0x46CE8D..0x46CE9F), and `loco` is its own state, which its
   * flight runs on. `fall` takes the state of an acting pig that has walked off an
   * edge: its flight is the battle's, where everybody else's goes to the tumbles.
   * `stepsTo` hears where every step of a walk home is about to put the pig, feet
   * at `y`, before anything in the way is asked: what it runs into there hears of
   * it whatever becomes of the step (0x46B6B9, 0x46B753; lib/game/battle/toss.ts,
   * lib/game/battle/homeThrow.ts). Not of a step with the way ahead free (`wayIsFree`),
   * which throws nothing.
   */
  update(
    delta: number,
    where: {
      acting: Pig | null
      walkAway: boolean
      loco: LocomotionState
      fall: (loco: LocomotionState) => void
      stepsTo: StepsTo
    }
  ): void
  /**
   * This pig was hurt, for any amount but none, whatever hurt it: the wait
   * starts again. `Pig::TakeDamage` zeroes the count on every call that is
   * not for exactly 0 (0x467BF4; an amount of 0 jumps past it at 0x467B7F;
   * `damage/hit-cancels-attack.md`), before the subtraction and the training
   * floor — so a pig the floor holds at one point restarts it too.
   */
  hurt(pig: Pig['id']): void
  /** A blow landed on this pig: the walk is over (0x467C47..0x467C50). The
   * wait starting again is the hurt's (`hurt`). */
  struck(pig: Pig['id']): void
  /** Whether this pig is on its way home, which nothing else may dress or move. */
  walking(pig: Pig): boolean
  /** The legs a pig on its way home walks on, or null while it stands: what
   * the exertion counter reads its step off (lib/game/exertion.ts). */
  legs(pig: Pig): LocomotionState | null
  /**
   * **`Pig::MakeForShore` from the computer's arm** (0x4462FD..0x446305): the
   * search run for this pig now, whatever the mode and wherever it stands, and
   * state 2 to the tile it found, which the next step walks like any other
   * (0x4732C4..0x473302); no tile at all, the drowning's arm (0x4730D5..0x47320F,
   * lib/game/noShore.ts). The arm calls it on the acting pig in its own turn
   * (`ai/executor-arms.md` § The arms, 0x446010; lib/game/chargeArm.ts).
   */
  makeForShore(pig: Pig): void
  /**
   * How many pigs the turn's end is waiting to see home or ashore — `[0x537FC0]`.
   *
   * The acting pig counts only in mode 13. In the exe a blow on it IS mode 13
   * (0x467C6B); this engine cashes that on the quiet after the blow, and the quiet
   * cannot wait for a walk that only the beat after it can start.
   */
  waiting(): number
}

export function createWalkHome(world: {
  pigs: () => Pig[]
  query: TerrainQuery
  /** The map's objects: what a pig cannot walk through, and, as the boxes still in the
   * world, what the search's probe meets (lib/game/homeProbe.ts). */
  obstacles: Obstruction & Pick<ObstacleField, 'live'>
  training: boolean
  /** A pig inside a mount is riding, states 3 and 4 (0x46CE70): not out at all. */
  riding: (pig: Pig) => boolean
  tumbles: Pick<Tumbles, 'has' | 'aloft' | 'adopt' | 'flight' | 'drop'>
  /** Put a clip on a pig. */
  wear: (pig: Pig, clip: number) => void
  /** The clip a pig is wearing, or null in the bind pose: the search asks it on the
   * training ground (0x472F40). */
  worn: (pig: Pig) => number | null
  /** How long a pig has been in the water, `[pig+0x384]` as time
   * (lib/game/drowning.ts): what the water's own search waits on. */
  soaked: (pig: Pig) => number
  /** Whether a pig is mad, `[pig+0x3AE]` up (lib/game/madness.ts): the water's
   * search leaves it be (0x470053). */
  mad: (pig: Pig) => boolean
  /** What madness asks of a walking pig's legs this step, or null: its jitter, and
   * once it is released a step and now and then a hop (lib/game/madRun.ts `asks`). */
  asks: (pig: Pig) => Intent | null
  /** Where a death is announced: the corpse, the tally and the turn hear `killed`. */
  emit: Emit
}): WalkHome {
  const { query } = world
  const out = new Map<Pig['id'], Out>()
  /**
   * `[pig+0x2C]`, `[pig+0x2E]`: where each pig stood at the end of its last update.
   * The world step writes the body's x and z there after every object's own update
   * (0x4A8AAA..0x4A8ACB, or 0x4A7D72..0x4A7D97 through 0x4A7730 when the tile
   * changed), after the physics has already moved it (0x4A8930 -> 0x4166A0), so
   * inside the update it is still the last frame's.
   */
  const cells = new Map<Pig['id'], { x: number; z: number }>()
  let waited = 0

  const others = (pig: Pig): { x: number; y: number; z: number }[] =>
    world.pigs()
      .filter((one) => one !== pig && !isDead(one) && !one.gone)
      .map((one) => ({ ...one.position }))

  /**
   * What the walk's own look ahead meets (`wayIsFree`): the map's objects and every body a
   * sweep finds, so a corpse still lying and a pig this one stands in too, which its step
   * itself passes (`others`, `withPigs`). `[gap]` A body out of the exe's sweep that is not
   * riding, one hidden, climbing in or playing its dying out, is met here as well: the step
   * is then the ordinary one.
   */
  const aheadOf = (pig: Pig): Obstruction =>
    withPigs(
      world.obstacles,
      world.pigs()
        .filter((one) => one !== pig && !one.gone && !world.riding(one))
        .map((one) => ({ ...one.position }))
    )

  /** The stand a pig is left in, the same pick as everybody else's
   * (lib/game/battle/dress.ts): the swim where it is still in the water. */
  const stand = (pig: Pig): void => {
    const { x, y, z } = pig.position
    if (inWater(query, x, z, y)) world.wear(pig, ANIM.SWIM)
    else world.wear(pig, standsWounded(pig) ? ANIM.WOUNDED : ANIM.IDLE)
  }

  /**
   * Past the bound, or out too long: 0x46CFF2..0x46D17C. The pig is put back at its own
   * cell first, on every map. Then, off the training ground, it is dead: `Game::EndTurn`
   * if it was acting (0x46D039), the kill tallies (0x46D049..0x46D06C), and the death
   * dispatcher's kind 3 (0x46D076), the gib's arm (`damage/notes.md`, 0x467CB1), so the
   * body comes apart where it was put. The turn is the battle's to hand on, the moment it
   * sees its acting pig dead (lib/game/battle/turnEnd.ts).
   *
   * On the training ground x and z are clamped to ±12288 (0x46D087..0x46D17C) and the pig
   * lives. Nothing there stills the body, so a flight flies on from the line.
   *
   * The arm asks no health, so a corpse comes here too: killed again, which is the
   * tallies a second time, and gibbed — the corpse list dispatches a body already dying
   * (lib/game/corpses.ts, `claim`).
   *
   * `flight` is the state stepping this pig through the air, if anything is.
   */
  const offTheMap = (pig: Pig, flight: LocomotionState | undefined, flies: () => void): void => {
    const cell = cells.get(pig.id) ?? { x: pig.position.x, z: pig.position.z }
    out.delete(pig.id)
    const at = world.training ? clampToWorld(cell.x, cell.z) : cell
    const aloft = flight !== undefined && flight.airborne !== null
    // Only x and z are written; a body on the ground is kept on it.
    const y = aloft || !world.training ? pig.position.y : restingY(query, at.x, at.z)
    pig.position = { x: at.x, y, z: at.z }
    if (flight !== undefined) {
      flight.x = at.x
      flight.y = y
      flight.z = at.z
    }
    if (world.training) {
      // A corpse keeps the clip its death put on it.
      if (!aloft && !isDead(pig)) stand(pig)
      return
    }
    flies()
    // The kill handler is called with its whole health (0x46D044).
    kill(pig, world.emit, { gibbed: true })
  }

  /**
   * No ray found a tile: `Pig::MakeForShore`'s own end, the drowning's arm
   * (0x4730D5..0x47320F) — no dying clip, the kind off the wrong tile, nobody's kill,
   * and `Game::EndTurn` if it was the acting pig (lib/game/noShore.ts). No
   * training-ground test stands in that arm, and it asks nothing of where the search
   * was started from.
   */
  const noWayHome = (pig: Pig): void => {
    out.delete(pig.id)
    world.emit(noShoreDeath(query, pig))
  }

  /** The search: `accepts` is the probe 0x478B80, a box 256 by the pig's height by 256
   * on the tile's ground, clear of every prop and pig the sweep reaches from where the
   * pig is filed; the landscape it may touch (lib/game/homeProbe.ts). */
  const setOff = (pig: Pig, record: Out): void => {
    const filed = cells.get(pig.id) ?? { x: pig.position.x, z: pig.position.z }
    const boxes = world.obstacles.live()
    const bodies = others(pig)
    const target = homeFrom(
      query,
      pig.position.x,
      pig.position.z,
      (x, z) => probeAccepts({ x, z }, query.height(x, z), filed, boxes, bodies),
      world.training && !swimClip(world.worn(pig))
    )
    if (target === null) {
      noWayHome(pig)
      return
    }
    const loco = createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
      y: pig.position.y,
      obstruction: world.obstacles
    })
    loco.heldAtLimit = false
    loco.goingHome = true
    record.walk = { target, moving: false, loco }
  }

  /** The walk over: the old state back (0x46E0D4). If it is still outside, the
   * counter is still over 0x32 and the next step searches again. */
  const stopWalking = (pig: Pig, record: Out): void => {
    // A mad pig runs on with these legs (lib/game/madRun.ts), no longer in state 2.
    if (record.walk !== null) record.walk.loco.goingHome = false
    record.walk = null
    stand(pig)
  }

  /** The step this walk asks for and what madness asks besides: one update spends
   * the bits both raise (0x46D2CD and 0x46D47C beside 0x46DEC8 and 0x46E10A). */
  const withMadness = (own: Intent, asked: Intent | null): Intent =>
    asked === null
      ? own
      : { walk: Math.max(own.walk, asked.walk), turn: own.turn + asked.turn, jump: own.jump || asked.jump }

  /**
   * A refused step tried again as long as the exe's, a whole frame's at once (16 in
   * water, 0x46ADF7): `TryMove` refuses it by what is where it ENDS, at the pig's height
   * (`strideOut`) and then 128 up (0x478F6C), so a pig inside the edge of a piece
   * may climb it in one, where a stroke of this engine's shorter step ends inside it for
   * ever. Whether it was taken.
   */
  const wholeStep = (loco: LocomotionState, intent: Intent, inTheWay: Obstruction): boolean => {
    const to = stepAhead(loco, query, world.obstacles, intent.walk, FRAME_SECONDS)
    if (to === null || inTheWay.blocks(to.x, to.z, Math.min(loco.y, query.height(to.x, to.z)), WALL_CLIMB)) return false
    loco.x = to.x
    loco.y = restingY(query, to.x, to.z)
    loco.z = to.z
    return true
  }

  /** One step of the pig's own legs, and what became of it. */
  const stride = (
    pig: Pig,
    record: Out,
    walk: Walk,
    wanted: Intent,
    delta: number,
    fall: (loco: LocomotionState) => void,
    stepsTo: StepsTo
  ): void => {
    const { loco } = walk
    loco.x = pig.position.x
    loco.y = pig.position.y
    loco.z = pig.position.z
    const asked = world.asks(pig)
    const intent = withMadness(wanted, asked)
    loco.steps = pig.steps
    loco.wounded = woundBand(pig.health)
    // Madness asks for a step only of a released pig (0x46D46B).
    loco.loose = asked !== null && asked.walk !== 0
    loco.walkGrant = walkGrantFor(pig.record)
    loco.winded = winded(pig)
    const inTheWay = withPigs(world.obstacles, others(pig), { ...pig.position })
    // The way free, the pig goes through whatever it stands in, and throws nothing: that
    // arm neither asks nor queues a contact (0x46B3E3..0x46B52C). It only nudges what rests
    // over the pig, as any walk does (0x46B647, `movement/walk-nudge.md`): not built, #939.
    const free = wayIsFree(loco, query, aheadOf(pig), intent.walk)
    // …and where it is not, one whole frame's step may still take it out, before any
    // sidestep (`strideOut`).
    const out = free ? null : strideOut(loco, query, inTheWay, intent.walk, delta)
    const ahead = free || out !== null ? null : stepAhead(loco, query, world.obstacles, intent.walk, delta)
    if (ahead !== null) stepsTo(pig, { ...ahead, y: loco.y })
    updateLocomotion(loco, query, intent, delta, free || out !== null ? NO_OBSTACLES : inTheWay)
    if (out !== null) {
      loco.x = out.x
      loco.y = restingY(query, out.x, out.z)
      loco.z = out.z
    }
    const refused = intent.walk !== 0 && loco.x === pig.position.x && loco.z === pig.position.z
    const stopped = refused && !wholeStep(loco, intent, inTheWay)
    pig.position = { x: loco.x, y: loco.y, z: loco.z }
    pig.heading = loco.heading
    if (loco.airborne !== null) {
      // Ground falling away starts a fall (`TryMove` returning 2, 0x46B969); state 5
      // zeroes the counter, so it stands the fifty frames again where it lands.
      loco.goingHome = false
      record.walk = null
      record.seconds = 0
      fall(loco)
      return
    }
    world.wear(pig, loco.clip)
    // An object it can neither step up nor sidestep ends the walk (`TryMove` returning
    // 1, 0x46B8CC..0x46B8DB), and the counter, still over 0x32, searches again next frame.
    if (stopped) stopWalking(pig, record)
  }

  /** State 2, one step: 0x46DD22..0x46E10A. */
  const walkOn = (
    pig: Pig,
    record: Out,
    walk: Walk,
    delta: number,
    fall: (loco: LocomotionState) => void,
    stepsTo: StepsTo
  ): void => {
    const toX = walk.target.x - pig.position.x
    const toZ = walk.target.z - pig.position.z
    walk.loco.heading = pig.heading
    if (Math.abs(toX) < ARRIVED && Math.abs(toZ) < ARRIVED) {
      // One more `Pig::Walk(0x40)` and out (0x46DDB1).
      stride(pig, record, walk, { walk: 1, turn: 0, jump: false }, delta, fall, stepsTo)
      if (record.walk !== null) stopWalking(pig, record)
      return
    }
    const bearing = Math.atan2(toX, toZ)
    if (!walk.moving) {
      let off = bearing - pig.heading
      while (off > Math.PI) off -= 2 * Math.PI
      while (off < -Math.PI) off += 2 * Math.PI
      if (Math.abs(off) > FACING_HOME) {
        // `Pig::Turn(±0x20)`, and that is the frame (0x46DEC8). The turn rate is the
        // driven pig's, the same routine's (`TURN_SPEED`).
        stride(pig, record, walk, { walk: 0, turn: Math.sign(off), jump: false }, delta, fall, stepsTo)
        return
      }
      walk.moving = true
      return
    }
    const { x, z } = pig.position
    // Dry, free ground inside the box lets it out, on the first step that lands
    // there (0x46DFBC..0x46E0CD). It walks on to the tile's centre only if that
    // ground is water or wall. `isWater` is the remake's one water verdict, where
    // the exe's reads the type (4 or 11) and 0x4A6FA0.
    if (!query.isWater(x, z) && query.walkable(x, z) && clearOfTheLine(x, z)) {
      stopWalking(pig, record)
      return
    }
    // The yaw set to the bearing, and `Pig::Walk(0x40)` (0x46E0F0..0x46E10A).
    walk.loco.heading = bearing
    stride(pig, record, walk, { walk: 1, turn: 0, jump: false }, delta, fall, stepsTo)
  }

  return {
    update(delta, { acting, walkAway, loco, fall: actingFalls, stepsTo }) {
      waited = 0
      const step = (pig: Pig): void => {
        const fall =
          pig === acting ? actingFalls : (state: LocomotionState): void => world.tumbles.adopt(pig, state)
        const flight = pig === acting ? loco : world.tumbles.flight(pig)
        const inTheAir = pig === acting ? loco.airborne !== null : world.tumbles.aloft(pig)
        // The flight ends with the body: the battle's own for the acting pig, the
        // tumbles' for everybody else.
        const flies = (): void => {
          if (pig !== acting) {
            world.tumbles.drop(pig)
            return
          }
          loco.airborne = null
          loco.getUp = 0
        }
        // Dead, riding or off the field, the counter is at zero (0x46CE66..0x46CEAA),
        // and riding or gone none of the rest is asked (0x46CEB6..0x46CECB).
        if (pig.gone || world.riding(pig)) {
          out.delete(pig.id)
          return
        }
        // …but a corpse, states 6 and 7, is not among the states 0x46CEB6 lets out, and
        // the bound asks no health: thrown past it, the body is killed again, tallied a
        // second time and gibbed (0x46CF10, 0x46D044..0x46D076). Its counter is at zero,
        // so it is never out too long.
        if (isDead(pig)) {
          out.delete(pig.id)
          if (pastTheBound(pig.position)) offTheMap(pig, flight, flies)
          return
        }
        const held = out.get(pig.id)
        // In the water, its frames there counted: `[pig+0x384]` over nought, which
        // the ground update has just asked (0x46FF9B..0x470006, lib/game/drowning.ts).
        const wet = world.soaked(pig) > 0
        // Inside the box the counter is zero, and on dry ground nothing here happens
        // — but a walk already under way runs to its own end (0x46CE26, then the
        // state switch).
        if (insideTheBox(pig.position) && !wet && (held === undefined || held.walk === null)) {
          out.delete(pig.id)
          return
        }
        // Past the bound it is over at once, in the air or not: state 5 is not among
        // the states 0x46CEB6 lets out.
        if (pastTheBound(pig.position)) {
          offTheMap(pig, flight, flies)
          return
        }
        // In the air the counter is at zero (0x46CEAA), and a walk the physics has
        // taken back is over (0x46DCEB).
        if (inTheAir) {
          out.delete(pig.id)
          return
        }
        const record: Out = held ?? { seconds: 0, walk: null }
        out.set(pig.id, record)
        record.seconds = insideTheBox(pig.position) ? 0 : record.seconds + delta
        // A get-up is the flight's last act, and the tumbles still own the body.
        if (world.tumbles.has(pig)) return
        // Standing in the water it raises the wait too (0x47000D).
        if (pig !== acting || walkAway) waited++
        if (record.seconds > OUT_TOO_LONG) {
          offTheMap(pig, flight, flies)
          return
        }
        const free = pig !== acting || walkAway
        if (record.walk === null && record.seconds > STAND_OUTSIDE && free) {
          setOff(pig, record)
          if (!out.has(pig.id)) return
        }
        // …and the water's own search, in the ground update before the state switch
        // (0x46D799, 0x46DCE7), so the walk it starts takes its first step this frame:
        // after more than five frames in it, not while mad, and on the counter's terms
        // for the acting pig (0x47004A..0x470079). It asks nothing of the box, and past
        // the line the bite restarts the counter above every frame (0x467BF4), so this
        // is what gets a pig out of the water there too. A pig already walking is
        // passed by (0x470045).
        if (record.walk === null && free && world.soaked(pig) > SOAK_BEFORE_SHORE && !world.mad(pig)) {
          setOff(pig, record)
          if (!out.has(pig.id)) return
        }
        if (record.walk !== null) walkOn(pig, record, record.walk, delta, fall, stepsTo)
      }
      for (const pig of world.pigs()) {
        step(pig)
        // …and the world step files where it now stands (0x4A8AAA).
        cells.set(pig.id, { x: pig.position.x, z: pig.position.z })
      }
    },
    hurt(id) {
      const record = out.get(id)
      if (record !== undefined) record.seconds = 0
    },
    struck(id) {
      const record = out.get(id)
      if (record === undefined || record.walk === null) return
      const pig = world.pigs().find((one) => one.id === id)
      if (pig === undefined) {
        console.warn(`a struck pig ${id} is not on the map`)
        return
      }
      record.walk.loco.goingHome = false
      record.walk = null
      if (!isDead(pig)) stand(pig)
    },
    walking(pig) {
      const record = out.get(pig.id)
      return record !== undefined && record.walk !== null
    },
    legs(pig) {
      const record = out.get(pig.id)
      return record === undefined || record.walk === null ? null : record.walk.loco
    },
    makeForShore(pig) {
      const record: Out = out.get(pig.id) ?? { seconds: 0, walk: null }
      out.set(pig.id, record)
      setOff(pig, record)
    },
    waiting: () => waited
  }
}
