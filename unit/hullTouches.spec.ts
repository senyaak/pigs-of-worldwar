// PHASE 002 (domain) — WHAT A VEHICLE'S BOX DOES TO WHAT IT TOUCHES (#609): the crates,
// the drums, a dead pig's boots and a loose piece of scenery. Pure, over the headless
// engine.
//
// `[exe]` `objects/vehicle-touch.md` (the disasm repo). lib/game/battle/hullCrates.ts,
// lib/game/crateBlast.ts, lib/game/battle/pieceBump.ts. The shove of a loosened piece, the
// stop at one as built, and a piece bouncing off a pig on its feet or a parked vehicle
// (R4: 0x40FA10, `movement/prop-meets-pig.md`) are unit/pieceContacts.spec.ts's.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BlastWorld } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { CRATE_BLAST, DRUM_BLAST, blowCrate } from '../src/lib/game/crateBlast'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastRadius, lobOf } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { colliderPose } from '../src/lib/game/hullCollider'
import { startHullFlight } from '../src/lib/game/hullFlight'
import { createLocomotion } from '../src/lib/game/locomotion'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { PickupModel } from '../src/lib/game/pickupModel'
import { SKILL } from '../src/lib/game/skills'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { earsThat, noted } from './listening'
import { record } from './looseField'

const flat = (): number => 0
/** Placed, and in games of one to four players. */
const PLACED = 0x3f
const TANK = 2
const MET = 40
/** Down the x axis, which the TANK's record points it along. */
const AHEAD = -700

const tank = record(TANK, 0, 96, 0, { name: 'TANK', flags: PLACED, box: { x: 640, y: 384, z: 384 } }, 255)
const pickup = (name: string, type: number, contents: MapObject['contents'], x = AHEAD): MapObject =>
  record(MET, x, 96, 0, { name, type, contents, flags: PLACED, box: { x: 192, y: 192, z: 192 } })
const weaponCrate = pickup('CRATE1', 67, { weapon: 1, amount: 2 })
const healthCrate = pickup('CRATE2', 68, { weapon: null, amount: 20 })
const point = pickup('PROPOINT', PROPOINT_TYPE, { weapon: 1, amount: 1 })
const drum = pickup('DRUM', 393, null)
const drum2 = pickup('DRUM2', 435, null)

interface Scene {
  engine: Engine
  acting: Pig
  other: Pig
  heard: BattleEvent[]
  bus: BattleBus
  step: (count?: number) => void
}

/** Every clip as long as the doorway's, 54 frames (`anim/moment-sounds.md`), and not a
 * frame of it moving a bone. */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 54, rotations: new Float32Array(54 * 15 * 3) }))

/** A TANK in the middle of the map, these records, and the two pigs far off. */
const field = (objects: MapObject[], computer = false, clips: ClipFrames[] = []): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: -8000, z: -8000, heading: 0, body: NO_BODY },
      { x: 8000, z: 8000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [tank, ...objects], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => computer
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(30)
  heard.length = 0
  return { engine, acting: game.players[0].pigs[0], other: game.players[1].pigs[0], heard, bus, step }
}

const hullOf = ({ engine }: Scene) => {
  const hull = engine.indoors.all().find((one) => one.id === TANK)
  if (hull === undefined) throw new Error('no TANK')
  return hull
}

/** The acting pig at the keys, going ahead. */
const drive = (one: Scene): void => {
  one.engine.indoors.seat(one.acting, hullOf(one), createLocomotion(one.engine.query, 0, 0, 0))
  one.engine.battle.setIntent(1, 0, true)
}

const count = ({ heard }: Scene, kind: BattleEvent['kind']): number => heard.filter((event) => event.kind === kind).length
const until = (one: Scene, done: () => boolean, most = 600): void => {
  for (let k = 0; !done(); k++) {
    if (k > most) throw new Error(`it never came: ${one.heard.map(({ kind }) => kind).join(' ')}`)
    one.step()
  }
}
const untilGone = (one: Scene): void => until(one, () => count(one, 'taken') > 0)
const blastOf = ({ heard }: Scene) => heard.find((event) => event.kind === 'blasted')
const fill = (pig: Pig): void => {
  pig.carrying.length = 0
  for (let k = 0; k < MAX_SLOTS; k++) pig.carrying.push({ skill: SKILL.GRENADE, amount: 1 })
}

test.describe('R1: the driver takes the crate', () => {
  test('a weapon goes into the pig\'s own kit, and the hull drives on', { tag: '@nodata' }, () => {
    const one = field([weaponCrate])
    drive(one)
    const hull = hullOf(one)
    const magazine = JSON.stringify(hull.magazine)
    const before = one.acting.carrying.length
    untilGone(one)
    // exe: objects/vehicle-touch.md, 0x4668AD → 0x465420 — the PIG's fifteen slots.
    expect(one.acting.carrying).toHaveLength(before + 1)
    expect(JSON.stringify(hull.magazine)).toBe(magazine)
    const collected = one.heard.find((event) => event.kind === 'collected')
    if (collected?.kind !== 'collected') throw new Error('nobody took it')
    expect(collected).toMatchObject({ pig: one.acting.id, amount: 2 })
    expect(one.acting.carrying).toContainEqual(expect.objectContaining({ skill: collected.skill, amount: collected.given, gained: true }))
    expect(count(one, 'crateBurst')).toBe(0)
    // exe: 0x466782 — gone at the first touch, so nothing holds the hull after it.
    const x = hull.box.x
    one.step(60)
    expect(hull.box.x).toBeLessThan(x - 200)
  })

  test('a pig still climbing in takes it too, when the hull is thrown into it', { tag: '@nodata' }, () => {
    const one = field([pickup('CRATE1', 67, { weapon: 1, amount: 2 }, -420)], false, CLIPS)
    const { engine, acting } = one
    engine.battle.warp(0, 500, Math.PI)
    engine.battle.action(ActionPress.DoorOrPutAway)
    until(one, () => engine.battle.climbingIn(acting), 5)
    const hull = hullOf(one)
    hull.flight = startHullFlight(colliderPose(hull))
    hull.flight.velocity = { x: -30, y: 0, z: 0 }
    const before = acting.carrying.length
    untilGone(one)
    expect(engine.battle.climbingIn(acting), 'the crate came in the climb').toBe(true)
    // exe: 0x469FBA — listed by the climb's first frame, which is all 0x49A680 asks.
    expect(count(one, 'crateBurst')).toBe(0)
    expect(acting.carrying).toHaveLength(before + 1)
  })

  test('a health crate heals the pig, a full kit no bar', { tag: '@nodata' }, () => {
    const one = field([healthCrate])
    drive(one)
    fill(one.acting)
    const pig = one.acting.health
    untilGone(one)
    // exe: 0x465420 — `[pig+0x38]`; 0x466851..0x466878 — the kit is not asked of a CRATE2.
    expect(one.acting.health).toBe(pig + 20)
    expect(one.heard.filter((event) => event.kind === 'healed')).toEqual([expect.objectContaining({ pig: one.acting.id, amount: 20 })])
    expect(count(one, 'crateBurst')).toBe(0)
  })

})

test.describe('R2: and what blows up', () => {
  test('a crate with fifteen skills aboard: 30 points over 1024, and the drive goes on', { tag: '@nodata' }, () => {
    const one = field([weaponCrate, record(1, AHEAD, 64, 500, { flags: PLACED }, 5)])
    drive(one)
    fill(one.acting)
    untilGone(one)
    // …what it breaks opens none either.
    expect(count(one, 'broke')).toBe(1)
    // exe: 0x466888 → 0x465200 — effect 0x57, range 0x400, force 0x640 (0x4653A0..0x4653B7).
    expect(blastOf(one)).toMatchObject({ effect: 0x57, radius: 0x400, force: 0x640, at: { x: AHEAD, y: -96, z: 0 } })
    expect(one.acting.carrying).toHaveLength(MAX_SLOTS)
    expect(count(one, 'crateBurst')).toBe(1)
    // No line of the full kit's: the arm leaves for the blast before it.
    expect(count(one, 'refused')).toBe(0)
    // exe: objects/vehicle-touch.md § The crate's blast — no wait after it.
    const hull = hullOf(one)
    const { x } = hull.box
    one.step(60)
    expect(hull.box.x).toBeLessThan(x - 200)
  })

  test('an empty weapon crate with fifteen skills aboard goes up too, an empty health crate does not', { tag: '@nodata' }, () => {
    for (const [name, type, bursts] of [['CRATE1', 67, 1], ['CRATE4', 70, 1], ['CRATE2', 68, 0]] as const) {
      const one = field([pickup(name, type, null)])
      expect(one.engine.scenery.holds(MET)).toBe(false)
      drive(one)
      fill(one.acting)
      one.step(200)
      // exe: 0x466851..0x466888 — the slots and the kind, and never what is in it.
      expect(count(one, 'crateBurst'), name).toBe(bursts)
    }
  })

  test('a drum always, for 75 points over 2048', { tag: '@nodata' }, () => {
    const one = field([drum])
    drive(one)
    untilGone(one)
    // exe: 0x46691B — no question of who is aboard; 0x4652D1..0x4652E2.
    expect(blastOf(one)).toMatchObject({ effect: 0x59, radius: 0x800, force: 0x960 })
    expect(count(one, 'crateBurst')).toBe(1)
    expect(one.engine.scenery.obstacles.around(AHEAD, 0, 50).some(({ id }) => id === MET)).toBe(false)
  })

  test('a DRUM2 lets one poison cloud go, and no blast', { tag: '@nodata' }, () => {
    const one = field([drum2])
    one.other.position = { x: AHEAD, y: 0, z: 400 }
    drive(one)
    const { health } = one.other
    untilGone(one)
    expect(blastOf(one)).toBeUndefined()
    const cloud = one.heard.find((event) => event.kind === 'gasPuffed')
    // exe: 0x465314..0x465322 — the row at 0x4C2494: 512 of radius, 0 of force, 15 points.
    expect(cloud).toMatchObject({ radius: 512, force: 0 })
    expect(health - one.other.health).toBe(15)
    // exe: 0x4A896B, `scale/frame-rate.md` 0x48F02B — one update a 40 ms frame, the one it
    // is born in included: never a second inside the first.
    for (let step = 0; step <= 12; step++, one.step()) {
      const clouds = one.engine.effects.all().filter(({ gas }) => gas !== null)
      const whole = Math.floor((step * STEP_SECONDS) / FRAME_SECONDS + 1e-9)
      expect(clouds).toHaveLength(1)
      expect(clouds[0].frame, `${step} steps on`).toBeLessThanOrEqual(whole + 1)
      expect(clouds[0].frame, `${step} steps on`).toBeGreaterThanOrEqual(whole)
    }
  })

  test('a second one\'s cloud pays a pig again only past an attack or the turn\'s end', { tag: '@nodata' }, () => {
    const { id } = field([]).acting
    const between: [BattleEvent | null, number][] = [
      [null, 15],
      // exe: 0x46965E — a gun or a throw, a blow, and a skill that answers with neither.
      [{ kind: 'fired', skill: SKILL.GRENADE }, 30],
      [{ kind: 'whoosh' }, 30],
      [{ kind: 'shot', pig: id, skill: SKILL.TNT }, 30],
      // exe: 0x467ED8 — the pass over every pig between two turns.
      [{ kind: 'turnBegan', pig: id, player: 0, computer: false, health: 75, voice: 0, origin: 0, poisoned: false, sheltered: true }, 30]
    ]
    for (const [event, points] of between) {
      const one = field([drum2, { ...pickup('DRUM2', 435, null, AHEAD - 500), id: MET + 1 }])
      one.other.position = { x: AHEAD - 250, y: 0, z: 300 }
      const { health } = one.other
      drive(one)
      untilGone(one)
      if (event !== null) one.bus.emit(event)
      until(one, () => count(one, 'gasPuffed') === 2)
      expect(health - one.other.health, event?.kind ?? 'neither').toBe(points)
    }
  })

  test('a crate that meets a hull the acting pig is not in, empty or with another in it', { tag: '@nodata' }, () => {
    for (const manned of [false, true]) {
      const one = field([pickup('CRATE1', 67, { weapon: 1, amount: 2 }, -420)])
      if (manned) one.engine.indoors.seat(one.other, hullOf(one), createLocomotion(one.engine.query, 0, 0, 0))
      const hull = hullOf(one)
      hull.flight = startHullFlight(colliderPose(hull))
      hull.flight.velocity = { x: -30, y: 0, z: 0 }
      untilGone(one)
      // exe: 0x466808..0x46682F, 0x49A680 — the acting pig on the vehicle's own list.
      expect(count(one, 'crateBurst')).toBe(1)
      expect(count(one, 'collected')).toBe(0)
    }
  })

  test('a promotion point with a full kit blows up for a computer\'s pig alone', { tag: '@nodata' }, () => {
    for (const computer of [false, true]) {
      const one = field([point], computer)
      drive(one)
      fill(one.acting)
      const { medals } = one.acting
      until(one, () => {
        one.engine.battle.setIntent(1, 0, true)
        return count(one, 'taken') > 0
      })
      // exe: 0x466862..0x466878 — `[side+0x10]` 2 is the computer's.
      expect(count(one, 'crateBurst')).toBe(computer ? 1 : 0)
      expect(one.acting.medals - medals).toBe(computer ? 0 : 1)
    }
  })

  test('under its parachute a full kit does not blow it up: the crate is gone', { tag: '@nodata' }, () => {
    const one = field([pickup('CRATE1', 67, { weapon: 1, amount: 2 }, -420)])
    drive(one)
    fill(one.acting)
    one.engine.airDrops.send(MET, 0, 250)
    untilGone(one)
    // exe: 0x4665B1..0x4666BE — the hand-over with no count of the slots before it.
    expect(count(one, 'crateThud')).toBe(1)
    expect(count(one, 'crateBurst')).toBe(0)
    expect(one.acting.carrying).toHaveLength(MAX_SLOTS)
  })
})

test.describe('R2: the blast itself', () => {
  const at = { x: 0, y: -96, z: 0 }
  const world = (cloud: (where: typeof at) => void): BlastWorld & { cloud: typeof cloud } => ({
    pigs: () => [],
    targets: [],
    present: () => true,
    training: false,
    cloud
  })

  test('is by what stood there, and opens no wait', { tag: '@nodata' }, () => {
    const kinds: [PickupModel, number, number][] = [
      [PickupModel.Crate, 0x57, 0x400],
      [PickupModel.Health, 0x57, 0x400],
      [PickupModel.Medal, 0x57, 0x400],
      [PickupModel.Drum, 0x59, 0x800]
    ]
    for (const [model, effect, radius] of kinds) {
      const heard: BattleEvent[] = []
      blowCrate(model, at, world(() => { throw new Error('no cloud') }), (event) => heard.push(event))
      // exe: 0x465200, 0x4652A3..0x4653B7.
      expect(heard).toEqual([
        { kind: 'crateBurst', at, drum: model === PickupModel.Drum },
        expect.objectContaining({ kind: 'blasted', at, effect, radius, quiet: true, unwatched: true })
      ])
    }
    // exe: 0x4653B2, 0x4652DD — 0xF00 and 0x2580 in 128ths.
    expect(CRATE_BLAST.damage / 128).toBe(30)
    expect(DRUM_BLAST.damage / 128).toBe(75)
    expect(blastRadius(DRUM_BLAST.reach)).toBe(2048)
    expect(lobOf(SKILL.POISON_GAS)).toMatchObject({ blast: 512, force: 0, damage: 15 * 128 })
  })

  test('its noise: E_1 at 80, a drum\'s at 100 with the gas over it', { tag: '@nodata' }, () => {
    const played: { name: string; gain: number; rate: number }[] = []
    const audio = createBattleAudio(earsThat((ask) => void played.push(noted(ask))))
    audio.listen({ kind: 'crateBurst', at, drum: false })
    // exe: 0x4653BC..0x4653DC.
    expect(played).toEqual([{ name: 'E_1', gain: 0.8, rate: 1 }])
    played.length = 0
    audio.listen({ kind: 'crateBurst', at, drum: true })
    // exe: 0x46535F, 0x4653DC — pitches of 0x5F and 0x69 with rand & 15 on them.
    expect(played.map(({ name, gain }) => ({ name, gain }))).toEqual([
      { name: 'E_1', gain: 1 },
      { name: 'BG_GAS', gain: 0.5 }
    ])
    expect(played[0].rate).toBeGreaterThanOrEqual(0.95)
    expect(played[0].rate).toBeLessThanOrEqual(1.1)
    expect(played[1].rate).toBeGreaterThanOrEqual(1.05)
    expect(played[1].rate).toBeLessThanOrEqual(1.2)
  })
})

test.describe('R3: the scenery', () => {
  const wall = record(1, AHEAD, 64, 0, { flags: PLACED })
  const targetOf = ({ engine }: Scene, id: number) => engine.targets.find((one) => one.id === id)

  test('a dead pig\'s boots go at the touch, in grey smoke, unhurt and no wait', { tag: '@nodata' }, () => {
    const one = field([])
    one.other.position = { x: AHEAD, y: 0, z: 0 }
    die(one.other)
    one.bus.emit({ kind: 'killed', pig: one.other.id, by: one.acting.id })
    one.engine.corpses.mark(one.other)
    until(one, () => count(one, 'remains') > 0, 1200)
    const boots = one.engine.targets.find(({ built }) => built === 'BOOTS')
    if (boots === undefined) throw new Error('no boots')
    drive(one)
    until(one, () => count(one, 'broke') > 0, 1200)
    // exe: 0x48EB87..0x48EB8F — `[obj+0x31]` = 1, and the finisher's smoke 0x3E.
    expect(one.heard.find((event) => event.kind === 'broke')).toMatchObject({ target: boots.id, worn: true })
    expect(targetOf(one, boots.id)).toBeUndefined()
  })

  test('a loosened piece pays an eighth of a point for the touch that shoves it', { tag: '@nodata' }, () => {
    const one = field([wall])
    targetOf(one, 1)!.atRest = false
    drive(one)
    until(one, () => one.engine.woken.awake() > 0)
    // exe: 0x48EF12 — TakeDamage(0x10) in the tail every toucher's contact ends in.
    expect(targetOf(one, 1)!.health).toBeCloseTo(60 - 0x10 / 128, 9)
  })

  test('#813 R1: the drive\'s shove makes no thud, for the piece was at rest when they met', { tag: '@nodata' }, () => {
    // A SWILL2's update runs from the start (0x48D24C..0x48D254), so its count is no gate.
    const one = field([record(1, AHEAD, 64, 0, { name: 'SWILL2', flags: PLACED })])
    targetOf(one, 1)!.atRest = false
    drive(one)
    until(one, () => one.engine.woken.awake() > 0)
    // exe: 0x48EE4F - the speed is the contact's, made before the shove's 64 (0x48EE0D).
    expect(count(one, 'pieceThudded')).toBe(0)
  })

  test('#813 R1: a hull in the air thuds on a loose piece by its own speed too', { tag: '@nodata' }, () => {
    // Tall and broad, so that the hull comes off its face.
    const one = field([record(1, -420, 256, 0, { name: 'SWILL2', flags: PLACED, box: { x: 128, y: 512, z: 512 } })])
    const hull = hullOf(one)
    hull.flight = startHullFlight(colliderPose(hull))
    hull.flight.velocity = { x: -100, y: 0, z: 0 }
    if (one.engine.woken.wake(1) === null) throw new Error('the piece did not wake')
    until(one, () => count(one, 'pieceThudded') > 0)
    // exe: 0x407976..0x40799A - the difference of the two: the hull's 100 less a 128th
    // (0x410DF3), as it was before the piece turned it, the piece's all but nothing.
    expect(one.heard.find(({ kind }) => kind === 'pieceThudded')).toMatchObject({ volume: 9, rustles: false })
  })

  test('one as it was built pays nothing, however long the hull leans on it', { tag: '@nodata' }, () => {
    const one = field([wall])
    drive(one)
    one.step(120)
    // exe: 0x48EBC6..0x48EBCE, and the tail's own asleep gate 0x48EE12.
    expect(targetOf(one, 1)!.health).toBe(60)
    expect(-hullOf(one).box.x).toBeLessThan(700)
  })
})
