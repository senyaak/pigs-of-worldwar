// What the map has standing on it, and what happens to it.
//
// Three things that are really one: the crates a pig walks into, the map's
// SCRIPT — every record may carry one command, and the objects ARE the program
// (lib/game/script.ts) — and the collision world they share. Breaking a dummy
// runs its command, which places what was waiting on it, which is either
// switched on where it stands or dropped in under a canopy; collecting a crate
// does the same from the other end.
//
// It all lived in `three/battle.ts` because it needed the props' meshes for
// two things: where a record stands, and hiding one. The first is arithmetic
// on the record itself (`restingPlaceOf`), and the second is the only part
// that was ever presentation — so it is announced and everything else is here.

import { pickupsOf, reached, worthOf } from './pickups'
import type { Pickup } from './pickups'
import { openCrate } from './crateRoll'
import { exeRand } from './random'
import { createScript } from './script'
import { HELD_LIFT, createCrateTurn } from './crateTurn'
import { countedRecords, createCrateHandovers } from './crateHandovers'
import type { CountedPickup } from './crateHandovers'
import { ARRIVAL_COUNT, createCrateCountdown } from './crateCountdown'
import { createCrateClock } from './crateClock'
import { DROP_HEIGHT } from './parachute'
import { CRATE_RECORDS, SARGE_DROP_LINES, crateFields, crateRecord } from './scriptDrop'
import type { ScriptDrop } from './scriptDrop'
import { SARGE_TAKE_BACK, medalTaken, medalsTakenBack } from './medalTally'
import { MEDAL_OPCODES } from './sergeant'
import { downOn, tileOf } from './moveObjective'
import { ObstacleField, boxOf } from './obstacles'
import { isDrum } from './crateBlast'
import { pigMiddle } from './pigBox'
import { filedBox, placedBody } from './propBox'
import { propBoxAt } from './propBody'
import { NO_TURN, aboutY, upright } from './quaternion'
import type { Quat } from './quaternion'
import { pickupModelOf } from './pickupModel'
import type { PickupModel } from './pickupModel'
import { MAX_SLOTS, amountOf, clearSlots, give } from './inventory'
import type { GiveResult } from './inventory'
import { heal } from './health'
import { originY } from './body'
import { HEIGHT_SCALE } from './terrain'
import type { Point } from './pose'
import type { PickupBody } from './wokenCrates'
import type { Game, Pig } from './game'
import type { MapObject } from '../formats/pog'
import type { Emit } from './events'

/**
 * Where a record's art stands, in game space.
 *
 * The stored y is an ELEVATION in the PMG's own height space, so it rides
 * `HEIGHT_SCALE` exactly as the ground does; game space is Y-down, hence the
 * negation. `three/props.ts` places every mesh by this and nothing else, which
 * is why the domain can work it out rather than ask.
 */
export const restingPlaceOf = (object: MapObject): Point => ({
  x: object.x,
  y: -object.y * HEIGHT_SCALE,
  z: object.z
})

/** The exe's angles, 4096ths of a circle, in radians. */
const BEARING_UNIT = (2 * Math.PI) / 4096

/**
 * A crate the acting pig has just walked into, as the briefing bar needs it —
 * the two events (`collected`, `refused`) carry the same fields and the view
 * says one line for either (ui/battle.ts).
 */
export interface Collected {
  /** Skill id, or null on a health crate (lib/game/skills.ts). */
  skill: number | null
  /** What the crate held — the map's own count or the one rolled, before the
   * training ground makes it unlimited. */
  amount: number
  /** What the pig actually got: its slot's new amount, or the health. */
  given: number
  /** Whether the pig had room for it (lib/game/inventory.ts). */
  result: GiveResult
  /** Who picked it up. */
  pig: number
}

/** Which wait a made pickup is held back for (lib/game/scenery.ts, `make`). */
enum MadeHold {
  /** `Object::RunScript`'s makers: the "just placed" byte, for the crate turn
   * (lib/game/crateTurn.ts). */
  CrateTurn = 'crateTurn',
  /** The arrival's makers: a count of its own (lib/game/crateCountdown.ts). */
  Countdown = 'countdown'
}

/** A pickup on the exe's list, and where its centre is. */
export interface ListedPickup {
  id: MapObject['id']
  at: Point
}

export interface Scenery {
  /** The map's boxes, as things to walk into. */
  readonly obstacles: ObstacleField
  /** The map's records as fielded — what the computer's path grid is built
   * from (lib/game/aiGround.ts); `obstacles` says which are gone. */
  readonly objects: readonly MapObject[]
  /** Whether the script is still holding this record back. */
  absent(id: number): boolean
  /** Every record the script has not placed yet. */
  waiting(): number[]
  /** Hand over any crate this pig is standing in. */
  /**
   * Walk everything within reach into the pig, and answer with the SKILL the
   * last crate handed over — null for a health crate, a promotion point, or
   * nothing within reach at all. One in the air is met by its own body
   * (lib/game/fallingCrates.ts), so whoever has any gives their ids, `falling`. A full
   * kit's pig gets no weapon crate and a `computer`'s no promotion point: nothing
   * happens, and it stays (0x466851..0x466880).
   *
   * The answer exists for the training ground's step jump, which has to put
   * what it just collected in the pig's hands (three/battle.ts). That used to
   * be guessed as `carrying[last]`, which is only the crate's own skill while
   * the pig is carrying nothing else — true until every pig started spawning
   * with its CLASS KIT (lib/game/kits.ts), and false ever since: a grunt's kit
   * ends in three grenades and `give` MERGES into an existing slot rather than
   * appending, so the jump to the bayonet put a grenade in hand. Nothing else
   * reads this; the ordinary frame collects and ignores it.
   */
  collect(pig: Pig, how?: { computer?: boolean; falling?: ReadonlySet<Pickup['id']> }): number | null
  /**
   * A pig has met this pickup by no step of its own, coming down under a canopy or
   * met by a pickup that moves, so its contact slot
   * runs (`objects/vehicle-touch.md`). `descending`, the crate is under a canopy
   * of its own: the hand-over at once, with no look at the kit, and the crate
   * gone (0x466690). On the ground a full kit takes no weapon crate, not even of
   * a skill it holds, and a full kit of the COMPUTER's no promotion point
   * (0x466851..0x466878): nothing happens. Whether it was handed over.
   */
  metInPassing(pig: Pig, id: Pickup['id'], how: { descending: boolean; computer: boolean }): boolean
  /** What is still on the ground AND placed — the pickups an AI weighs
   * walking to; a script-held record is not on the map yet, nor one the crate
   * turn, its own count or a handover has still to switch on
   * (lib/game/crateTurn.ts, lib/game/crateCountdown.ts, lib/game/crateHandovers.ts). */
  remaining(): readonly Pickup[]
  /**
   * Every pickup not yet collected, one the script still holds back included:
   * the loader builds that one too and only hides it, so it stays on the exe's
   * object list from load (`script/notes.md` § A held-back object is on the
   * object list all the time, 0x4A5C42). In the order made: the map's records
   * first, then each crate the battle makes.
   */
  uncollected(): readonly Pickup[]
  /** The centre of every pickup there is, the drums among
   * them, one that waits where it waits (`heldAt`): the exe's pickup list, in the
   * order made, which 34 HOMING MISSILE's snap (lib/game/snapObjects.ts) and
   * HIDE's choice (lib/game/hide.ts) walk with no look at whether it is drawn. */
  listed(): readonly ListedPickup[]
  /** Where a record the script still holds back stands — the spot its record
   * put it, which the hide leaves alone (0x4A5BD9..0x4A5BF6) — or one waiting
   * for the crate turn, its count or a handover, `HELD_LIFT` over where it was
   * made (0x46450D..0x464559); null for one on the map. */
  heldAt(id: number): Point | null
  /**
   * How many pickups are ALIVE — the exe's `[0x51ED94]`, which the pickup
   * constructor counts up (0x464393) and its destructor down (0x46461A): every
   * crate, point and drum not yet taken, one held back by the script or by a
   * count included, since the loader builds those too and only leaves them
   * unplaced (`script/notes.md`, 0x4A62E2).
   */
  alive(): number
  /**
   * The records on the map whose command would still pay a MEDAL — opcode 2
   * or 8, not yet run (`MEDAL_OPCODES`, lib/game/sergeant.ts) — what the
   * sergeant's first hint is gated on (0x498090..0x4980C1). A record the
   * script or a count still holds back is left out, the exe's `[obj+0x30]` being 0
   * for it (0x4A62F2, 0x464559); whether a PIG carrying one is on the map is the battle's to ask.
   */
  medalCommands(): number[]
  /**
   * Make a crate holding `amount` of `skill` at a pig whose SOLES are at `at` —
   * one the battle makes out of nothing, with a SKILL id in it rather than a crate
   * byte: a land death's (lib/game/deathSpill.ts), model 0x14, the art of CRATE1.
   *
   * `[exe]` Its CENTRE is put at the pig's body centre, 160 over the soles
   * (0x4684F7, `damage/remains.md`), and it is born asleep: its bottom hangs 64 over
   * the ground until something wakes it (lib/game/wokenCrates.ts). It is turned about
   * the vertical by `bearing`, 4096ths of a circle, the one it lies along (0x4684DA).
   */
  handOut(skill: number, amount: number, at: Point, bearing: number): void
  /**
   * …and the skip-turn ladder's (lib/game/skipLadder.ts), which waits for handover
   * `count` as the map's own do (lib/game/crateHandovers.ts): `HELD_LIFT` over that
   * same body centre (0x497084, 0x46450D), not turned (0x496F64), to come down onto
   * the ground under the pig if nobody takes it on the way.
   */
  handDown(skill: number, amount: number, at: Point, count: Game['handovers']): void
  /** …and one made in the AIR, its centre at `at`: the downed ambient airship's
   * (lib/game/ambientWreck.ts), the same CRATE1 holding `amount` of `skill`, which
   * is woken as it is made (`objects/airship-crate-fall.md`). Its id. */
  fallFrom(skill: number, amount: number, at: Point): MapObject['id']
  /** The body of a pickup — a crate, a medal, a drum — as it was
   * placed or last moved to; null for one no longer there. */
  bodyOf(id: MapObject['id']): PickupBody | null
  /** Every one on the map that is not awake, those under a canopy included. */
  lying(): readonly PickupBody[]
  /** This one is AWAKE (lib/game/wokenCrates.ts): a pig meets it only by its body
   * from now, so nothing walks into it where it lay. */
  lift(id: MapObject['id']): void
  /** …and whether it is. */
  awake(id: MapObject['id']): boolean
  /** …this is where it now is, for everything that asks… */
  place(body: PickupBody): void
  /** …and it is down and takeable, where it last was: its landing slot
   * (0x466200), which writes no position. */
  land(id: MapObject['id']): void
  /** …or it is gone, sunk out of sight in water (`[obj+0x31]` = 1, 0x464956;
   * `objects/pickup-height.md`): off the map with nothing handed over. */
  lose(id: MapObject['id']): void
  /** …or it has gone UP (lib/game/crateBlast.ts): off the map with nothing handed over,
   * and its command run as a collected one's is, both out of the pickup's own end
   * (0x464630). In a death match neither its end nor its command comes: `comeBack` does. */
  burst(id: MapObject['id']): void
  /**
   * In a death match, one that has just gone up waits to come back: the reset 0x464680,
   * asked for once its blast has been made (0x464801, 0x46482E). Nothing in any other
   * battle. One taken or sunk sees to its own.
   */
  comeBack(id: MapObject['id']): void
  /** How many have gone up this battle. */
  bursts(): number
  /** Which pickup on the map this is, or null for anything else, one off it included. */
  pickupModel(id: MapObject['id']): PickupModel | null
  /**
   * The id the next object the battle makes takes — past every record's, and
   * past every one made before it, crates and HIDE's decoys alike: the order
   * the exe's object list has them in, its one insert appending
   * (`objects/load-order.md`), which 34's snap breaks a tie by
   * (lib/game/snapObjects.ts).
   */
  claimId(): MapObject['id']
  /**
   * Something has been finished — a crate collected, a dummy broken — so run
   * its command and put on the map whatever was waiting on it.
   *
   * `fromY` is the FINISHER's height, because that is what the exe measures a
   * canopy drop from rather than the crate's own ground (0x4aa755).
   */
  advance(id: number, fromY: number): void
  /** Whether a crate or a medal a command made is waiting, hidden, for the
   * crate turn (lib/game/crateTurn.ts). */
  holding(): boolean
  /**
   * The CRATE TURN, 0x4661A0: every made pickup still waiting is switched on
   * and sent down under its canopy from where it waits, `HELD_LIFT` over its
   * resting place (0x466010; `turns/crate-turn-camera.md`). The ids, in the
   * order made — the first is the one handed to the camera (0x4661C9).
   */
  crateTurn(): number[]
  /**
   * The handovers have come to this many: every pickup that waited for it is
   * switched on and sent down under its canopy from where it waits (0x497353..
   * 0x497394; lib/game/crateHandovers.ts). The ids, in the order made: the last
   * keeps the camera (0x497376).
   */
  handedOver(handovers: Game['handovers']): MapObject['id'][]
  /** Whether a crate or a medal an arrival made is still counting its fifty
   * frames: the pickup update's `[0x537FC0]`, which every wait holds on
   * (0x464B87; lib/game/crateCountdown.ts). */
  counting(): boolean
  /**
   * One world step of every count (the pickup's update, 0x4648B0): each one
   * that reaches 0 is switched on and sent down under its canopy from where it
   * waits, `HELD_LIFT` over its resting place (0x464BA4 → 0x466010). The ids,
   * in the order made.
   */
  countDown(delta: number): number[]
  /**
   * The pig built from record `record` is where it is this frame. On the
   * frame it enters another tile — the exe's re-file, 0x4A7730, called from
   * the world step when a body crosses into a new tile (0x4A8A4E..0x4A8AD8) —
   * the record's move-to-objective command is asked: on its tile, down on the
   * ground and the pig whose turn it is, it runs (lib/game/moveObjective.ts).
   * The id of the crate or medal it made, or null.
   */
  moved(pig: Pig, record: number): MapObject['id'] | null
  /**
   * A pickup has LANDED, or a body has touched it: its two contact slots, the
   * landing (+0x50) and any toucher (+0x54). A crate an arrival made lets the
   * turn clock go there, once (0x466421, 0x46651C; lib/game/crateClock.ts).
   * Collecting one is such a touch, and `collect` says so itself.
   */
  touched(id: number): void
  /** Take a broken record off the map and out of the collision world. */
  remove(id: number): void
  /** Where a record rests, or null if the map carries no such object. */
  restingY(id: number): number | null
  /** …and where it stands. */
  at(id: number): Point | null
  /**
   * A turn is starting: on a map whose crates come back, whatever was taken since
   * the last one is on the ground again, drawn and takeable. Nothing to do
   * anywhere else.
   */
  turnStarted(): void
}

export function createScenery(
  objects: MapObject[],
  /** The training ground hands out its crates on its own terms
   * (lib/game/pickups.ts). */
  training: boolean,
  /** Whether a taken crate is back at the start of the next turn — the proving
   * ground's own rule, `[play]` (docs/facts/proving-ground.md). */
  returning: boolean,
  /** Whose inventory a placed crate clears — the acting pig. */
  actingPig: () => Pig,
  /** Send a record down under a canopy from `lift` over `fromY`
   * (lib/game/airDrop.ts). A domain call rather than an event: the descent is
   * part of the game, and the battle waits on it. */
  drop: (id: number, fromY: number, lift: number) => void,
  /** The ground at a point, game space — `Map::SampleHeight`'s answer, where a
   * crate the script MAKES is put (lib/game/scriptDrop.ts). */
  groundAt: (x: number, z: number) => number,
  /** The battle's one random stream, in [0, 1) (lib/game/random.ts) — the
   * sergeant's line over a made crate is a roll, and so is what a crate with
   * nothing written in it hands over. */
  roll: () => number,
  emit: Emit,
  /** Whether the sergeant says nothing now: a line of his is still playing,
   * `0x43BB10() == 3`, or SPEECH is off (lib/game/battle/sargeVoice.ts,
   * `sargeMute`). */
  mute: () => boolean,
  /** In a death match, the handover a pickup that ends now comes back on
   * (lib/game/crateHandovers.ts, `returnsOn`), one draw of the battle's stream; null in
   * every battle where it is gone for good. */
  returnsOn: (() => CountedPickup['count']) | null = null
): Scenery {
  const obstacles = new ObstacleField(objects)
  /** The crates and the promotion points. A collected one is spliced out, so the
   * list is what is still on the ground. */
  const pickups: Pickup[] = pickupsOf(objects)
  const rand = exeRand(roll)
  const script = createScript(objects, training)
  const places = new Map<number, Point>()
  for (const object of objects) places.set(object.id, restingPlaceOf(object))
  /** Taken off the ground on a map whose crates come back, until the next turn
   * starts. Empty on every other map. */
  const away: Pickup[] = []
  /** The id the next object the battle MAKES takes — past every record's, so
   * a made crate's art and its pickup are told apart from the map's own
   * (`claimId`). */
  let nextId = objects.reduce((most, one) => Math.max(most, one.id), 0) + 1
  /** The tile each pig was last seen in — the exe's words `[obj+0x2C]`,
   * `[obj+0x2E]`, which only a re-file or a move inside the tile rewrites. */
  const tiles = new Map<Pig['id'], { tx: number; tz: number }>()
  const placeOf = (id: MapObject['id']): Point => {
    const place = places.get(id)
    if (place === undefined) throw new Error(`scenery: object ${id} has no place`)
    return place
  }
  /** The made pickups waiting for the crate turn (lib/game/crateTurn.ts). */
  const turn = createCrateTurn()
  /** The made pickups counting their own frames (lib/game/crateCountdown.ts). */
  const countdown = createCrateCountdown()
  /** The pickups waiting for a handover (lib/game/crateHandovers.ts). */
  const handovers = createCrateHandovers()
  /** Whether a pickup is still waiting, hidden 0xA00 up and out of the
   * world, for any of the three (0x46450D..0x464559). */
  const waits = (id: number): boolean => turn.held(id) || countdown.held(id) || handovers.held(id) !== null
  /** The made pickups holding the turn clock until they are down
   * (lib/game/crateClock.ts). */
  const clock = createCrateClock()
  /** The pickups awake, whatever woke them (`lift`). */
  const aloft = new Set<MapObject['id']>()
  /** Every pickup's body, the drums among them: those stand in the
   * collision world as boxes. */
  const bodies = new Map<MapObject['id'], PickupBody>()
  /** …and which of them each is. */
  const models = new Map<MapObject['id'], PickupModel>()
  for (const object of objects) {
    const model = pickupModelOf(object.name)
    if (model === null) continue
    bodies.set(object.id, { id: object.id, ...placedBody(object) })
    models.set(object.id, model)
  }
  /** The ones no longer on the map: collected, sunk, gone up. */
  const gone = new Set<MapObject['id']>()
  /** How many of those went up. */
  let bursts = 0
  /** …and where the ones that have moved were made, for the battles whose crates
   * come back. */
  const homes = new Map<MapObject['id'], PickupBody>()
  /** The ones ended in a death match and not sent back yet, and what each held. */
  const ended = new Map<MapObject['id'], Pickup | null>()
  /** The map's own: each comes down onto what its record stands it on. One the
   * load made (`MapObject.made`) has no record, and comes down on the ground. */
  const recorded = new Set(objects.filter((one) => one.made === undefined).map((one) => one.id))

  /** Where this pickup's body is, for everything that asks: the art and the camera
   * (`at`), whoever walks into it or weighs walking to it, and the collision world. */
  const place = (body: PickupBody): void => {
    const { id, at, half } = body
    const was = bodies.get(id)
    if (was !== undefined && !homes.has(id)) homes.set(id, was)
    bodies.set(id, body)
    places.set(id, { x: at.x, y: at.y, z: at.z })
    const box = filedBox(at, half)
    const pickup = pickups.find((one) => one.id === id)
    if (pickup !== undefined) {
      pickup.x = at.x
      pickup.z = at.z
      pickup.body = { ...pickup.body, ...box }
    }
    obstacles.moveTo(id, box)
  }

  /** A pickup the battle has made, on the field at `centre`, its body and its art
   * turned as `turn`: the angle its maker hands the constructor (0x46443A..0x46444D),
   * which is a bearing for a land death's alone (`handOut`) and 0 for the script's
   * (0x4AA215, 0x4AA274), the arrival's, the skip-turn ladder's (0x496F64) and the
   * downed airship's (`objects/airship-crate-fall.md`). */
  const field = (record: MapObject, centre: Point, turn: Quat, pickup: Pickup): void => {
    const { half } = placedBody(record)
    const at = { ...centre, turn }
    bodies.set(record.id, { id: record.id, at, half })
    const model = pickupModelOf(record.name)
    if (model === null) throw new Error(`the battle made a pickup of ${record.name}`)
    models.set(record.id, model)
    places.set(record.id, centre)
    pickups.push({ ...pickup, body: { ...pickup.body, ...filedBox(at, half) } })
    emit({ kind: 'crateMade', id: record.id, name: record.name, at: centre, turn })
  }

  /**
   * A CRATE1 the battle makes out of nothing, holding `amount` of `skill`, its
   * centre where `centreOf` its record puts it, turned by `bearing` — the art's record, never a crate byte for
   * 0x4D9DC8 to turn into something else, so the record's own contents are left
   * empty. Its id.
   */
  const madeCrate = (
    skill: number,
    amount: number,
    at: Point,
    bearing: number,
    centreOf: (record: MapObject) => Point['y'] = () => at.y
  ): MapObject['id'] => {
    const crate = CRATE_RECORDS.supply
    const x = Math.round(at.x)
    const z = Math.round(at.z)
    // The record gives the model and the box; the centre is the maker's.
    const record = crateRecord({ name: crate.name, fields: crateFields(crate, x, z, 0, 0) }, nextId++, at.y)
    const turn = aboutY(bearing * BEARING_UNIT)
    const centre = { x, y: centreOf(record), z }
    field(record, centre, turn, { id: record.id, x, z, kind: 'crate', skill, amount, body: boxOf(record) })
    return record.id
  }

  /**
   * A pickup the script has just MADE (lib/game/scriptDrop.ts) when a record
   * was finished, or when the pig it built arrived at its drop point
   * (lib/game/moveObjective.ts): a record of its own, at the spot the drop
   * says — and the sergeant says what it is.
   *
   * Either way it is built held back, hidden and out of the world
   * (0x46450D..0x464559), for one of two waits, `hold`:
   * `Object::RunScript`'s makers set its "just placed" byte, so the crate turn
   * switches it on (0x46422D; lib/game/crateTurn.ts); the arrival's pass 0
   * there and a count of fifty frames instead, which its own update counts down
   * (0x4A7A0D, 0x4A7B6D, 0x4A7C55; lib/game/crateCountdown.ts).
   *
   * **One voice.** The line is said only when no line of his is still playing:
   * `0x43BB10() == 3` jumps past the speech call, roll and all (RunScript's
   * 0x4AA2CE and 0x4AA5DB, `script/notes.md`; the arrival's 0x4A7C82,
   * `script/move-to-objective.md`). With SPEECH off the builder refuses it ahead
   * of its roll (0x43B856, `speech/sarge-builder.md`).
   */
  const make = (drop: ScriptDrop, hold: MadeHold): MapObject['id'] => {
    const record = crateRecord(drop, nextId++, groundAt(drop.x, drop.z))
    for (const pickup of pickupsOf([record])) field(record, restingPlaceOf(record), NO_TURN, pickup)
    if (hold === MadeHold.CrateTurn) turn.hold(record.id)
    else countdown.hold(record.id, ARRIVAL_COUNT)
    // Not drawn (`[obj+0x30]` = 0, 0x464559) until 0x466010 draws it again.
    emit({ kind: 'shown', id: record.id, visible: false })
    if (!mute()) emit({ kind: 'sergeant', section: drop.section, line: 1 + Math.floor(roll() * SARGE_DROP_LINES) })
    return record.id
  }

  /** 0x466010: a pickup that waited switched on and sent down under its canopy from
   * where the hold put it, `HELD_LIFT` over `y`: where it was made, its resting
   * place for all but the skip-turn ladder's. */
  const switchOn = (id: number, y = places.get(id)?.y): void => {
    if (y === undefined) {
      console.warn(`scenery: made pickup ${id} has no place`)
      return
    }
    drop(id, y, HELD_LIFT)
  }

  /** The pickup's contact slots: the hold its arrival raised is let go, once
   * (0x466413..0x466421, 0x46650E..0x46651C). */
  const touched = (id: number): void => {
    if (clock.letGo(id)) emit({ kind: 'crateFreedClock', id })
  }

  /** A pig has just walked this one out of `pickups`. */
  const takeOff = (index: number, pickup: Pickup): void => {
    pickups.splice(index, 1)
    gone.add(pickup.id)
    aloft.delete(pickup.id)
    // It was something to push against a frame ago; leaving it in the
    // collision world would leave an invisible crate behind.
    obstacles.remove(pickup.id)
    if (returning) {
      away.push(pickup)
      // Hidden and not `taken`, which deletes the mesh (three/props.ts): it has
      // to have one to come back with.
      emit({ kind: 'shown', id: pickup.id, visible: false })
      return
    }
    vanish(pickup.id, pickup)
  }

  /** Its art goes: for good, or in a death match until it comes back. */
  const vanish = (id: MapObject['id'], held: Pickup | null): void => {
    if (returnsOn === null) {
      emit({ kind: 'taken', id })
      return
    }
    ended.set(id, held)
    emit({ kind: 'shown', id, visible: false })
  }

  /** The order they were made in, the exe's pickup list's. */
  const listOrder = (): MapObject['id'][] => [...models.keys()]

  /** How far a box reaches up and down from its middle, as it is turned. */
  const reachOf = ({ at, half }: PickupBody): number =>
    propBoxAt(at, half).axes.reduce((sum, axis, i) => sum + Math.abs(axis.y) * half[i], 0)

  /**
   * THE RESET 0x464680 (`objects/vehicle-touch.md` § Gone, or back in the score game):
   * back over the spot it was built at (0x464468..0x464487), for its handover, and in its
   * old place on the list. What it held it holds. However it lay, it is upright by the
   * time it is drawn, its heading alone kept (0x464BFE..0x464C16).
   */
  const comeBack = (id: MapObject['id']): void => {
    const held = ended.get(id)
    const was = bodies.get(id)
    if (returnsOn === null || held === undefined || was === undefined) return
    ended.delete(id)
    gone.delete(id)
    if (held !== null) {
      const order = listOrder()
      const after = pickups.findIndex((one) => order.indexOf(one.id) > order.indexOf(id))
      pickups.splice(after < 0 ? pickups.length : after, 0, held)
    }
    const born = homes.get(id) ?? was
    const { x, z } = born.at
    // What it comes down on: under its record, or the ground under one the battle made.
    const floor = recorded.has(id) ? born.at.y + reachOf(born) : groundAt(x, z)
    const body = { ...was, at: { ...was.at, x, z, turn: upright(was.at.turn) } }
    body.at.y = floor - reachOf(body)
    place(body)
    obstacles.setLoose(id, false)
    handovers.hold({ id, count: returnsOn(), y: born.at.y })
    emit({ kind: 'crateStopped', id, at: body.at })
  }

  /** The pickup's own end 0x464630 runs its command, and a death match's is never ended,
   * only reset (0x4668FE). */
  const finish = (id: MapObject['id'], fromY: number): void => {
    if (returnsOn === null) advance(id, fromY)
  }

  // Most of what CAMP carries is not on its ground at the start — eight
  // dummies, the second bridge, and every crate but the first three.
  for (const id of script.waiting()) {
    emit({ kind: 'shown', id, visible: false })
    // Off the map means off it entirely: an invisible dummy is not something
    // to walk into either.
    obstacles.remove(id)
  }

  // …and the map's own that wait for a handover, built hidden and out of the world
  // the same way (0x46450D..0x464559).
  for (const { id, count } of countedRecords(objects, training)) {
    handovers.hold({ id, count, y: placeOf(id).y })
    emit({ kind: 'shown', id, visible: false })
    obstacles.remove(id)
  }

  /**
   * Medals taken back (lib/game/medalTally.ts): `value` off the tally of the
   * pig whose turn it is, and the sergeant says so — unless a line of his is
   * still playing (`cmp eax, 3` at 0x4AA3D8) or SPEECH is off, as in `make`.
   */
  const takeBack = (value: number): void => {
    medalsTakenBack(actingPig(), value)
    if (mute()) return
    emit({ kind: 'sergeant', section: SARGE_TAKE_BACK, line: 1 + Math.floor(roll() * SARGE_DROP_LINES) })
  }

  const advance = (id: number, fromY: number): void => {
    const { placed, drop: made, takeBack: medals } = script.finish(id)
    if (made) make(made, MadeHold.CrateTurn)
    if (medals !== null) takeBack(medals)
    // Putting a CRATE down takes everything off the acting pig: the exe calls
    // `Pig::ClearInventory` (0x468f50) from the placement arms — but only on
    // the pickup branch, the one that drops the thing in under a canopy
    // (0x4aa6cb; the dummy branch jumps clean over it at 0x4aa659). That is
    // why the bayonet goes missing the moment the first dummy falls: the step
    // is over, the rifle is on its way down, and the tutorial hands you one
    // weapon at a time (lib/game/inventory.ts).
    //
    // Clearing what it HOLDS is the remake's own line: the exe leaves
    // `[pig+0x2f4]` pointing at a weapon the pig no longer owns.
    if (placed.some((one) => one.parachute)) {
      const pig = actingPig()
      clearSlots(pig.carrying)
      pig.holding = null
    }
    for (const one of placed) {
      if (one.parachute) {
        // The collision world waits for the landing; a crate still in the air
        // is not standing anywhere.
        drop(one.id, fromY, DROP_HEIGHT)
        // …and this is the moment the training ground's script talks at. The
        // exe announces it from the same arm, between setting the crate's own
        // "just placed" byte and clearing the pig (0x4aa69c..0x4aa6b7), and
        // what it says is about the crate's CONTENTS — so the event carries
        // them (lib/game/tutorial.ts).
        const crate = pickups.find((each) => each.id === one.id)
        if (crate) {
          emit({ kind: 'placed', id: one.id, skill: crate.skill, amount: crate.amount })
        }
        continue
      }
      emit({ kind: 'shown', id: one.id, visible: true })
      obstacles.restore(one.id)
    }
  }

  const moved = (pig: Pig, record: number): MapObject['id'] | null => {
    const now = { tx: tileOf(pig.position.x), tz: tileOf(pig.position.z) }
    const was = tiles.get(pig.id)
    tiles.set(pig.id, now)
    // First seen: where it was filed, which is no arrival (0x4A7600 files the
    // pig where it is built, 0x466FA8).
    if (was === undefined || (was.tx === now.tx && was.tz === now.tz)) return null
    // exe: 0x4A78BC..0x4A78D9 — a pig runs it only on its own turn…
    if (pig !== actingPig()) return null
    // …and only down on the ground (0x4A78B4).
    if (!downOn(pig.position.y, groundAt(pig.position.x, pig.position.z))) return null
    const made = script.arrive(record, pig.position.x, pig.position.z)
    if (!made) return null
    const id = make(made, MadeHold.Countdown)
    // exe: script/move-to-objective.md, 0x4A7A5F/0x4A7A66 and 0x4A7CB1/0x4A7CB8
    // — after the crate or the medal, the arm raises the game's clock hold and
    // the pickup's own flag beside it: the clock stands until it is down.
    clock.hold(id)
    emit({ kind: 'crateHeldClock', id })
    return id
  }

  /** Whether a pig's kit keeps it from this pickup on the ground, whatever skill is in
   * it: asked before the hand-over (0x466851..0x466878). */
  const kitRefuses = (pig: Pig, pickup: Pickup, computer: boolean): boolean =>
    pig.carrying.length >= MAX_SLOTS && (pickup.kind === 'point' ? computer : pickup.skill !== null)

  /** The pickup at `index` handed to this pig, and off the map whatever the pig makes
   * of it. The skill it was, null for a health crate and a point. */
  const handOver = (pig: Pig, index: number): number | null => {
    const pickup = pickups[index]
    // **A PROMOTION POINT IS NOT A CRATE.** It never reaches the pig's
    // inventory, it cannot be refused, and what it is worth is not in the
    // record (lib/game/obstacles.ts): one on the pig's medal tally (0x4659D2,
    // lib/game/medalTally.ts). It leaves the map the way a crate does, command
    // and all.
    if (pickup.kind === 'point') {
      medalTaken(pig)
      takeOff(index, pickup)
      finish(pickup.id, places.get(pickup.id)?.y ?? 0)
      comeBack(pickup.id)
      emit({ kind: 'promotionPoint', pig: pig.id, total: pig.medals })
      return null
    }
    const { skill, amount } = openCrate(pickup, rand)
    const worth = worthOf({ skill, amount }, training)
    let result: GiveResult = 'taken'
    let given = worth
    let tooMany = false
    // **COLLECTING A CRATE TAKES NOTHING AWAY**, and the invention that said
    // otherwise is gone — both halves of it, on play's word: "ящик с оружием
    // при подборе всё ещё забирает то, что несёшь — а вот это давай сразу
    // почистим."
    //
    // It began as this repo reading play BACKWARDS. "Тнт не забирается когда
    // аптечку в доме подбираешь… должен" was taken for a request that it BE
    // taken; it was a report that it survives a medkit, and that it should.
    // What the misreading cost was the training ground: play blew a WALL
    // instead of the door — which places nothing, correctly, the door being
    // the one piece of the house with a command (record 45, `STW04_D2`,
    // opcode 22, waiting on 89 and signalling the 7 the bazooka crate and
    // the house's own medkit wait on) and the one with a health of its own,
    // **50 against every wall's 60, exactly TNT's damage at the core** —
    // then took a medkit, and the charge that every training skill makes
    // UNLIMITED went with it. There is no second TNT crate; record 52 is the
    // only one, and it waits on label 6.
    //
    // The exe never clears on a collection at all. `Pig::ClearInventory`
    // (0x468f50, unconditional — no training-ground guard in it) is called
    // from the PLACEMENT arm alone (0x4aa6cb), which `advance` above does,
    // and only on the PICKUP branch: the other one jumps clean over it at
    // 0x4aa659. So "one weapon at a time" is not lost with this — the
    // tutorial's swaps ride the placements, which is where the exe puts
    // them.
    if (skill === null) {
      // No ceiling: the original's heal adds and stops (lib/game/health.ts).
      heal(pig, worth)
      given = pig.health
      // …and it is not silent. `Pig::Heal` converts the pig's own position
      // and hands it to 0x487B90 — the SAME floating-number spawner
      // `Pig::TakeDamage` uses (0x468081, against 0x467b73) — then plays
      // sound 0x53 at 100/100 (0x468089). The only difference is the
      // spawner's fifth argument: a hit passes 0 and takes the team's
      // colour out of the records at 0x4CF1E0, a heal passes 1 and gets the
      // fixed 0x6405 (0x487c19). Nothing here carries a colour, because the
      // number is drawn in the game's own letters (ui/hud.ts).
      emit({
        kind: 'healed',
        at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z },
        amount: worth,
        pig: pig.id
      })
    } else {
      const stacked = pig.carrying.some((slot) => slot.skill === skill)
      result = give(pig.carrying, skill, worth)
      // A kit of fifteen comes here only for a crate out of the air (0x466690). It is
      // told it has too many toys whether there was no slot for it or it has just gone
      // onto one, a defect of the exe (0x46577B → 0x46584A, docs/facts/exe-fixes.md).
      tooMany = (stacked || result === 'full') && pig.carrying.length >= MAX_SLOTS
      given = amountOf(pig.carrying, skill)
    }
    takeOff(index, pickup)
    // A collected crate runs its own command — the exe does it from inside
    // the pickup class (0x464633).
    finish(pickup.id, places.get(pickup.id)?.y ?? 0)
    comeBack(pickup.id)
    if (result !== 'full') emit({ kind: 'collected', skill, amount, given, pig: pig.id })
    if (tooMany) emit({ kind: 'refused', skill, amount, pig: pig.id })
    return skill
  }

  /** Sunk or gone up: off the map, nothing handed over. */
  const lose = (id: MapObject['id']): void => {
    const index = pickups.findIndex((one) => one.id === id)
    const [held] = index >= 0 ? pickups.splice(index, 1) : [null]
    gone.add(id)
    aloft.delete(id)
    if (returnsOn === null) bodies.delete(id)
    obstacles.remove(id)
    vanish(id, held)
  }

  const remaining = (): Pickup[] => pickups.filter((one) => !script.absent(one.id) && !waits(one.id) && !aloft.has(one.id))

  const heldAt = (id: MapObject['id']): Point | null => {
    const place = places.get(id)
    if (place === undefined) return null
    if (script.absent(id)) return place
    if (!waits(id)) return null
    return { x: place.x, y: (handovers.held(id) ?? place).y - HELD_LIFT, z: place.z }
  }

  /** The pickups there are, whatever is in them. */
  const there = (): MapObject['id'][] => [...models.keys()].filter((id) => !gone.has(id))

  /** The drums on the map, which no pig ever has: standing, or on their way down, when
   * they are not in the collision world yet. */
  const drums = (): MapObject['id'][] =>
    there().filter((id) => {
      const model = models.get(id)
      return model !== undefined && isDrum(model) && !script.absent(id) && !waits(id)
    })

  return {
    obstacles,
    objects,
    moved,
    touched,
    absent: (id) => script.absent(id),
    waiting: () => script.waiting(),
    remaining,
    uncollected: () => pickups,
    listed: () => there().map((id) => ({ id, at: heldAt(id) ?? placeOf(id) })),
    heldAt,
    alive: () => there().length,
    medalCommands: () => script.live(MEDAL_OPCODES).filter((id) => !script.absent(id) && !waits(id)),
    claimId: () => nextId++,
    handOut(skill, amount, at, bearing) {
      madeCrate(skill, amount, pigMiddle(at), bearing)
    },
    handDown(skill, amount, at, count) {
      const middle = pigMiddle(at)
      const ground = groundAt(at.x, at.z)
      // What it holds is a skill id as the ladder pushes it (0x496FD5).
      const id = madeCrate(skill, amount, middle, 0, (record) => ground - placedBody(record).half[1])
      handovers.hold({ id, count, y: middle.y })
      emit({ kind: 'shown', id, visible: false })
    },
    fallFrom(skill, amount, at) {
      // `[exe]` 0x464150 with the wreck's skill and an amount of 1 (0x49AD93,
      // 0x49AE4A, 0x49AF0A; `objects/airship-crate-fall.md`).
      return madeCrate(skill, amount, at, 0)
    },
    bodyOf: (id) => bodies.get(id) ?? null,
    lying: () =>
      [...remaining().map(({ id }) => id), ...drums()].flatMap((id) => {
        const body = bodies.get(id)
        return body === undefined || aloft.has(id) ? [] : [body]
      }),
    lift(id) {
      aloft.add(id)
      obstacles.setLoose(id)
    },
    awake: (id) => aloft.has(id),
    place,
    land(id) {
      aloft.delete(id)
      obstacles.setLoose(id, false)
      // One whose canopy was cut was still off the map when it was thrown.
      obstacles.restore(id)
      touched(id)
    },
    lose(id) {
      lose(id)
      comeBack(id)
    },
    comeBack,
    bursts: () => bursts,
    burst(id) {
      bursts++
      const fromY = places.get(id)?.y ?? 0
      const index = pickups.findIndex((one) => one.id === id)
      // On the map whose crates come back, one that went up does too.
      if (index >= 0) takeOff(index, pickups[index])
      else lose(id)
      finish(id, fromY)
    },
    pickupModel: (id) => (gone.has(id) ? null : (models.get(id) ?? null)),
    advance,
    holding: () => turn.holding(),
    crateTurn() {
      const switched = turn.take()
      for (const id of switched) switchOn(id)
      return switched
    },
    handedOver(count) {
      const order = listOrder()
      const switched = handovers.due(count).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
      for (const { id, y } of switched) switchOn(id, y)
      return switched.map(({ id }) => id)
    },
    counting: () => countdown.counting(),
    countDown(delta) {
      const switched = countdown.update(delta)
      for (const id of switched) switchOn(id)
      return switched
    },
    remove(id) {
      emit({ kind: 'taken', id })
      obstacles.remove(id)
    },
    restingY: (id) => places.get(id)?.y ?? null,
    at: (id) => places.get(id) ?? null,
    turnStarted() {
      for (const pickup of away.splice(0)) {
        gone.delete(pickup.id)
        pickups.push(pickup)
        obstacles.restore(pickup.id)
        // Where the map put it, wherever a blast had thrown it.
        const home = homes.get(pickup.id)
        if (home !== undefined) {
          place(home)
          emit({ kind: 'crateStopped', id: home.id, at: home.at })
        }
        emit({ kind: 'shown', id: pickup.id, visible: true })
      }
    },
    metInPassing(pig, id, { descending, computer }) {
      const index = pickups.findIndex((one) => one.id === id)
      if (index < 0) return false
      touched(id)
      if (!descending && kitRefuses(pig, pickups[index], computer)) return false
      handOver(pig, index)
      return true
    },
    collect(pig, { computer = false, falling } = {}) {
      let handed: number | null = null
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pickup = pickups[i]
        // A crate the script has not placed yet is not there to be walked into.
        if (script.absent(pickup.id)) continue
        // …nor one a command made that is still waiting 2560 up, out of the
        // physics (0x464553), for the crate turn or its count.
        if (waits(pickup.id)) continue
        // …nor one awake, which meets a pig by its body (lib/game/wokenCrates.ts).
        if (aloft.has(pickup.id)) continue
        // …nor one still coming down, the same.
        if (falling?.has(pickup.id)) continue
        if (!reached(pickup, pig.position)) continue
        // The pig touches it: the contact slot's head lets the clock go before
        // it asks anything else — what the crate is, whether the kit is full
        // (0x46650E..0x46651C, `objects/vehicle-touch.md`).
        touched(pickup.id)
        if (kitRefuses(pig, pickup, computer)) continue
        const skill = handOver(pig, i)
        if (pickup.kind === 'crate') handed = skill
      }
      return handed
    }
  }
}
