// PHASE 002 (domain) — what becomes of a body. Pure, no Electron.
//
// The SHAPE is the exe's state machine (lib/game/corpses.ts): death is a state
// change, the body lies in the wounded pose, and on land the dying clip starts
// only once the turn-end pass has marked it. In wet water it marks itself: the
// dying starts once the feet are down (damage/dying-body.md). Then the clip
// runs out where the body lies — no pig code moves it, though the physics
// carries one a blast has woken since it died down through the bed — the corpse
// blows up, and on land the boots go down; in the water it goes off deep under
// the bed. An overkill and a crush skip the lot.

import { test, expect } from '@playwright/test'

import {
  createCorpses,
  DEATH_CHARGES,
  dispatchedAtOnce,
  DEATH_EFFECT,
  DeathKind,
  deathKind,
  SWAMP_DEATH_EFFECT,
  LAND_DEATH_DAMAGE,
  LAND_DEATH_FORCE,
  LAND_DEATH_RANGE,
  WET_DEATH_DAMAGE,
  WET_DEATH_EFFECT,
  WET_DEATH_FORCE,
  WET_DEATH_RANGE
} from '../src/lib/game/corpses'
import { burst } from '../src/lib/game/blast'
import { blastReach } from '../src/lib/game/grenade'
import type { BlastWorld, Charge } from '../src/lib/game/blast'
import { ANIM } from '../src/lib/game/locomotion'
import { NO_BODY, originY } from '../src/lib/game/body'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { Anim } from '../src/lib/game/anim'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import type { Point } from '../src/lib/game/pose'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import type { TerrainArt } from '../src/lib/game/watermask'
import { terrain, terrainBlocks } from './fixture'

/** The calls corpses makes of the clip state, and a hand on the answer. */
function stubAnim(): Anim & {
  busy: boolean
  played: number[]
  worn: number[]
  overlays: number[]
} {
  const stub = {
    busy: false,
    played: [] as number[],
    worn: [] as number[],
    overlays: [] as number[],
    setClip: (_pig: Pig, index: number) => {
      stub.worn.push(index)
    },
    playOnce: (_pig: Pig, index: number) => {
      stub.played.push(index)
      stub.busy = true
    },
    overlay: (_pig: Pig, index: number) => {
      stub.overlays.push(index)
    },
    animating: () => stub.busy,
    replay: (_pig: Pig, index: number) => {
      stub.worn.push(index)
    },
    hold: () => {},
    held: () => false,
    pace: () => {},
    drive: () => {},
    keepRows: () => {},
    update: () => {},
    wornBy: () => ({ index: null, once: false, revision: 0, left: 0, elapsed: 0, passes: 1, silent: { from: 0, to: 0 }, driven: null }),
    overlayOf: () => ({ index: -1, phase: 0 }),
    clear: () => {}
  }
  return stub
}

/** Long past any wait of the turn's end: two seconds of steps. */
const A_WHILE = Math.round(2 / STEP_SECONDS)

const pigAt = (x: number, y: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 0,
    carrying: [],
    holding: null,
    position: { x, y, z },
    body: NO_BODY,
    heading: 0.5,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/**
 * The corpse's blast port, wired to the REAL `burst` over an empty world —
 * so the `blasted` picture still comes out of the code that draws it, and the
 * CHARGE the death asked for is recorded beside it. The exe's own numbers are
 * in lib/game/corpses.ts with the addresses they came from.
 */
const blaster = (
  events: BattleEvent[]
): { charges: Charge[]; blast: (at: { x: number; y: number; z: number }, charge: Charge) => void } => {
  const charges: Charge[] = []
  return {
    charges,
    blast: (at, charge) => {
      charges.push(charge)
      burst(at, charge, { pigs: () => [], targets: [], present: () => true, training: false }, (event) =>
        events.push(event)
      )
    }
  }
}

test('a death on land: it lies until the pass marks it, THEN the clip, then the bang, then the boots', { tag: '@nodata' }, () => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, null)
  // Death is a STATE CHANGE: no dying clip yet — the body wears the WOUNDED
  // pose — and the aiming arms come down with it: the weapon overlay is
  // cleared on the way.
  expect(anim.played).toEqual([])
  expect(anim.worn).toEqual([ANIM.WOUNDED])
  expect(anim.overlays).toEqual([-1])
  // exe: damage/dying-body.md, 0x46F62B — on land state 6 waits for the byte
  // `[pig+0x233]`, however long and however still the field.
  for (let step = 0; step < A_WHILE; step++) corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([])
  expect(events).toEqual([])
  expect(corpses.live()).toBe(1)
  // Nobody's dying clip is on yet, so there is nothing for the camera to
  // watch (the exe's mode 15 waits on the clip's own flag).
  expect(corpses.watching()).toBeNull()
  // exe: damage/dying-body.md, 0x49778A — the turn-end pass writes it: the
  // dying starts — one of the SEVENTEEN falls, rolled (a roll of 0 is the
  // first) — and it is announced with the side that fielded the pig, for the
  // death line's voice.
  corpses.mark(pig)
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DEATHS[0]])
  expect(events.map((one) => one.kind)).toEqual(['dying'])
  expect(events[0]).toMatchObject({ pig: 1, player: 0, wet: false })
  // …and from here the camera has a body to watch, where it lies.
  expect(corpses.watching()).toEqual({ id: pig.id, x: 0, y: 0, z: 0 })
  // Nothing more while the clip runs.
  corpses.update(STEP_SECONDS)
  expect(events.map((one) => one.kind)).toEqual(['dying'])
  anim.busy = false
  corpses.update(STEP_SECONDS)
  expect(events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'remains'])
  // …and the bang is a REAL one — twenty points at the exe's own range
  // (0x4688ad), not a picture (lib/game/corpses.ts).
  expect(bang.charges).toEqual([
    {
      damage: LAND_DEATH_DAMAGE,
      reach: blastReach(LAND_DEATH_RANGE),
      effect: DEATH_EFFECT,
      force: LAND_DEATH_FORCE,
      quiet: true
    }
  ])
  // The picture carries the DEATH's own effect id — 0x56, whose parameter row
  // (7) is not transcribed, so the field falls back on the grenade's row 0.
  expect(events[1]).toMatchObject({ effect: DEATH_EFFECT })
  expect(events[2]).toMatchObject({ pig: 1, at: { x: 0, y: 0, z: 0 }, heading: 0.5 })
  expect(pig.gone).toBe(true)
  expect(corpses.live()).toBe(0)
})

test('the falls are ROLLED off the battle stream — seventeen, exe range', { tag: '@nodata' }, () => {
  const anim = stubAnim()
  // Three rolls, three different bins of the seventeen — the exe's own
  // `rand() % 0x11 + 0x39`, clips 57..73.
  const rolls = [0, 0.5, 0.999]
  let handed = 0
  const corpses = createCorpses(
    {
      anim,
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => rolls[handed++ % rolls.length],
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    () => {}
  )
  for (const pig of [pigAt(0, 0, 0, 3), pigAt(100, 0, 0, 4), pigAt(200, 0, 0, 5)]) {
    corpses.claim(pig, null)
    corpses.mark(pig)
  }
  corpses.update(STEP_SECONDS)
  expect(new Set(anim.played).size).toBe(3)
  expect(anim.played).toContain(57)
  expect(anim.played).toContain(73)
  for (const clip of anim.played) expect(ANIM.DEATHS).toContain(clip)
})

test('an overkill skips the CLIP — and its bang is wider and weaker, and throws harder',{ tag: '@nodata' }, () => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, DeathKind.Gibbed)
  expect(anim.played).toEqual([])
  expect(anim.worn).toEqual([])
  // No dying clip, and the body goes at once — but the GIB has a blast of its
  // own, half a whole body's damage over twice its reach, and thrown HARDER
  // than either: exe: damage/remains.md, the kind-3 arm 0x468A23 — id 0x56,
  // range 0x800, force 0xFA0, damage 0x500 (0x468A5F).
  expect(events.map((one) => one.kind)).toEqual(['blasted', 'remains'])
  expect(bang.charges).toEqual([{ damage: 0x500, reach: blastReach(0x800), effect: 0x56, force: 0xfa0, quiet: true }])
  expect(pig.gone).toBe(true)
})

test('R1 a gib throws the pig 1024 from it with force 0xFA0 over range 0x800', { tag: '@nodata' }, () => {
  // The neighbour stands 1024 off, alive, and the gib's bang goes through the
  // REAL sweep (lib/game/blast.ts) over a world that holds it.
  const flungBy = (at: Point, charge: Charge): number => {
    let speed = 0
    const neighbour = { ...pigAt(1024, 0, 0, 2), health: 100 * 128 } as Pig
    const world: BlastWorld = {
      pigs: () => [neighbour],
      targets: [],
      present: () => true,
      training: false,
      fling: (_pig, v) => {
        speed = Math.hypot(v.vx, v.vy, v.vz)
      }
    }
    burst(at, charge, world, () => {})
    return speed
  }
  const shots: { at: Point; charge: Charge }[] = []
  const corpses = createCorpses(
    {
      anim: stubAnim(),
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: (at, charge) => {
        shots.push({ at, charge })
      },
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    () => {}
  )
  corpses.claim(pigAt(0, 0, 0), DeathKind.Gibbed)
  expect(shots).toHaveLength(1)
  for (const { at, charge } of shots) {
    const gib = flungBy(at, charge)
    // What the exe's kind-3 arm sets off: exe: damage/remains.md, 0x468A23 —
    // the sweep's push of force 0xFA0 over range 0x800, damage 0x500 (0x468A5F).
    const exe = flungBy(at, { damage: 0x500, reach: blastReach(0x800), force: 0xfa0 })
    expect(exe).toBeGreaterThan(0)
    expect(gib).toBeCloseTo(exe, 6)
    // …not the wet death's 0xA28 (exe: damage/remains.md, 0x468927).
    expect(gib).toBeGreaterThan(flungBy(at, { damage: 0x500, reach: blastReach(0x800), force: 0xa28 }))
  }
})

test('a death in the water lies still WHILE the clip plays and goes off under the bed', { tag: '@nodata' }, () => {
  // Flat water at elevation zero — the shipped shape: the bed sits AT the
  // waterline. Type 4 under the water bit: the wet death is that type in
  // the water (exe: damage/remains.md, 0x46fac3), and the swim's (0x46ad8b).
  const query = terrain(
    () => 0,
    () => ({ type: 0x24 })
  )
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => true,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, null)
  // Where the body ENDED is what it dies in — the wet arm is decided when
  // the dying starts, not at the blow — and in the water that is its first
  // update with the feet down (exe: damage/dying-body.md, 0x46F5C7..0x46F614).
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DROWNING])
  expect(events.map((one) => one.kind)).toEqual(['dying'])
  expect(events[0]).toMatchObject({ wet: true })
  // The body does NOT go down while the clip plays: exe: damage/dying-body.md,
  // the state-7 arm 0x46F9ED..0x46FB88 writes no position, and the corpse is
  // out of the sweeps and at rest (0x46F6F4).
  for (let step = 0; step < 31; step++) {
    corpses.update(STEP_SECONDS)
    expect(pig.position).toEqual({ x: 0, y: 0, z: 0 })
  }
  // …and the clip ending is what sets it off, 1000 under the BED at
  // the body's x and z: exe: damage/remains.md, 0x4688E0..0x4688EF —
  // `SampleHeight(x, z) − 0x3E8` over the point's height (exe y is up).
  anim.busy = false
  corpses.update(STEP_SECONDS)
  expect(events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'remains'])
  const blasted = events[1] as Extract<BattleEvent, { kind: 'blasted' }>
  expect(blasted.at).toEqual({ x: 0, y: query.height(0, 0) + 0x3e8, z: 0 })
  // A drowned body's bang is the weaker, wider one (0x468927) and wears its
  // own effect id.
  expect(bang.charges).toEqual([
    {
      damage: WET_DEATH_DAMAGE,
      reach: blastReach(WET_DEATH_RANGE),
      effect: WET_DEATH_EFFECT,
      force: WET_DEATH_FORCE,
      quiet: true
    }
  ])
  expect(pig.gone).toBe(true)
})

test('the dying carries the gas bit, for the noise it dies on', { tag: '@nodata' }, () => {
  // exe: anim/faces.md, 0x46F881 — the dying arm tests the poison bit at the
  // dying clip's start, so the bit is the body's at THAT moment, not the blow's.
  const events: BattleEvent[] = []
  const sick = pigAt(0, 0, 0, 1)
  const well = pigAt(100, 0, 0, 2)
  const corpses = createCorpses(
    {
      anim: stubAnim(),
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: (pig) => pig === sick,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  for (const pig of [sick, well]) {
    corpses.claim(pig, null)
    corpses.mark(pig)
  }
  corpses.update(STEP_SECONDS)
  const dying = events.filter(
    (event): event is Extract<BattleEvent, { kind: 'dying' }> => event.kind === 'dying'
  )
  expect(dying).toHaveLength(2)
  expect(dying.find((event) => event.pig === sick.id)).toMatchObject({ poisoned: true })
  expect(dying.find((event) => event.pig === well.id)).toMatchObject({ poisoned: false })
})

/** A 2×2 texture: the palette's top bit is what makes a texel wet. */
const art = (colours: number[], texels: number[] = [0, 0, 0, 0]): TerrainArt => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4),
  palette: Uint16Array.from(colours),
  indices: Uint8Array.from(texels)
})
const WET = 0x8000 | 0x1234
const DRY = 0x1234

/**
 * One kind of water-flagged tile over the north of the map, the way
 * unit/swampWater.spec.ts lays it out: a row of SHORE art at z 512..1024 —
 * water on the low-x half, bank on the high — and all-wet art beyond it. The
 * south is plain ground.
 */
const watered = (type: number): TerrainQuery => {
  const blocks = terrainBlocks(
    () => 0,
    (_x, z) => (z > 512 ? { type, texture: 0 } : z > 0 ? { type, texture: 1 } : {})
  )
  return new TerrainQuery(blocks, buildWaterMask(blocks, [art([WET]), art([WET, DRY], [0, 1, 0, 1])]))
}
// 0x2b: type 11 + the water bit, what 1857 of the shipped maps' 1865 type-11
// tiles are; 0x24 is open water, type 4 + the bit (docs/facts/terrain.md).
const SWAMP = 0x2b
const OPEN_WATER = 0x24

test('the kind of a death by the tile it ends on: type 4 wet, type 11 wet, else land', { tag: '@nodata' }, () => {
  const swamp = watered(SWAMP)
  const water = watered(OPEN_WATER)
  const kindAt = (query: TerrainQuery, x: number, z: number): DeathKind =>
    deathKind(query, x, z, query.isWater(x, z))
  // exe: damage/remains.md, 0x46FB26 → 0x46FB80 — type 0x0B and IsInWater: kind 2.
  expect(kindAt(swamp, 256, 1500), 'the all-wet swamp').toBe(DeathKind.Swamp)
  expect(kindAt(swamp, 100, 768), 'the swamp tile’s wet half').toBe(DeathKind.Swamp)
  // exe: damage/remains.md, 0x46FB84 — IsInWater says no on the dry half: kind 0.
  expect(kindAt(swamp, 400, 768), 'the swamp tile’s dry half').toBe(DeathKind.Land)
  // exe: damage/remains.md, 0x46FAC3 → 0x46FB1C — type 4 and IsInWater: kind 1.
  expect(kindAt(water, 256, 1500), 'open water').toBe(DeathKind.Water)
  expect(kindAt(water, 400, 768), 'a shore’s dry half').toBe(DeathKind.Land)
  expect(kindAt(swamp, 256, -500), 'plain ground').toBe(DeathKind.Land)
})

/** A corpse set going on `query`, with every blast it asks for recorded.
 * `woken`: a blast has woken the body since it died (`wake`). */
const dieOn = (
  query: TerrainQuery,
  pig: Pig,
  woken = false
): {
  anim: ReturnType<typeof stubAnim>
  events: BattleEvent[]
  charges: Charge[]
  /** One step with the dying clip still playing. */
  step: (delta?: number) => void
  finish: (delta?: number) => void
} => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => true,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  corpses.claim(pig, null)
  if (woken) corpses.wake(pig)
  // Marked as the turn-end pass marks a corpse on land; in the water it marks
  // itself on the same update (exe: damage/dying-body.md, 0x46F5C7..0x46F614).
  corpses.mark(pig)
  corpses.update(STEP_SECONDS)
  return {
    anim,
    events,
    charges: bang.charges,
    step: (delta = STEP_SECONDS) => corpses.update(delta),
    finish: (delta = STEP_SECONDS) => {
      anim.busy = false
      corpses.update(delta)
    }
  }
}

/**
 * How far an awake pig body falls from rest in `frames` exe frames, exe y
 * (up). exe: damage/dying-body.md — the pig's force `(−320 − v)/32` a frame,
 * the generator at [world+0x14] (movement/physics.md, 0x414F50), in the
 * integrator 0x410DE0's order: `v −= v/128`, then `p += v`, then `v += a`.
 */
const fallen = (frames: number): number => {
  let v = 0
  let p = 0
  for (let frame = 0; frame < frames; frame++) {
    v -= v / 128
    const pull = (-320 - v) / 32
    p += v
    v += pull
  }
  return p
}

test('a pig that dies in the wet of the swamp BURNS: its own blast, not the splash', { tag: '@nodata' }, () => {
  const pig = pigAt(256, 0, 1500)
  const death = dieOn(watered(SWAMP), pig)
  // Its dying is the water's, as before: the swamp is one of the swim's two
  // types (exe: water/mask.md, 0x46ad90), so the drown clip and its sink.
  expect(death.anim.played).toEqual([ANIM.DROWNING])
  expect(death.events[0]).toMatchObject({ kind: 'dying', wet: true })
  // The body lies where it came to rest while the drown clip plays: exe:
  // damage/dying-body.md, the state-7 arm 0x46F9ED..0x46FB88 writes no position.
  for (let step = 0; step < 30; step++) death.step()
  expect(pig.position).toEqual({ x: 256, y: 0, z: 1500 })
  death.finish()
  expect(death.events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'streamersThrown', 'remains'])
  // exe: damage/remains.md, 0x468967 (table 0x468B78), the blast at 0x4689A3 —
  // id 0x42, range 0x800, force 0xFA0, damage 0x500.
  expect(death.charges).toEqual([{ damage: 0x500, reach: blastReach(0x800), effect: 0x42, force: 0xfa0, quiet: true }])
  expect(death.events[1]).toMatchObject({ kind: 'blasted', effect: SWAMP_DEATH_EFFECT })
  // exe: damage/remains.md, 0x4689DD — then effect 0x03, the streamers, at the
  // same point P (effects/streamers.md).
  const [blasted, streamers] = [death.events[1], death.events[2]]
  if (blasted.kind !== 'blasted' || streamers.kind !== 'streamersThrown') throw new Error('not the swamp’s two')
  expect(streamers.at).toEqual(blasted.at)
  // …and P is the body where it came to rest, not a point under it: the
  // dispatcher takes the body's own point (exe: damage/remains.md, 0x46824B),
  // which nothing moved (damage/dying-body.md). Centred on the body, as every
  // corpse blast here is (lib/game/corpses.ts, `finish`).
  expect(streamers.at).toEqual({ x: 256, y: originY(0, pig.body), z: 1500 })
  expect(pig.gone).toBe(true)
})

test('R4 a LOST TURN’s corpse a blast threw into the wet of the swamp FALLS through the bed while its clip plays', { tag: '@nodata' }, () => {
  const pig = pigAt(256, 0, 1500)
  // `woken`: the corpse lay in state 6 and a blast's sweep woke it there
  // (exe: turns/lost-turn-corpse.md; damage/dying-body.md § The one awake
  // corpse found, 0x40A309), so it is awake, not flying, and nothing settles it.
  const death = dieOn(watered(SWAMP), pig, true)
  expect(death.anim.played).toEqual([ANIM.DROWNING])
  // Clip 74 is 69 keyframes, one a frame (exe: damage/dying-body.md,
  // damage/dying-body.py): 69 frames of the clip, each one of the physics'.
  for (let frame = 0; frame < 69; frame++) death.step(FRAME_SECONDS)
  expect(pig.position.y).toBeCloseTo(-fallen(69), 6)
  // Straight down: the velocity was zeroed (0x46F614) and the force has no
  // sideways part.
  expect(pig.position.x).toBe(256)
  expect(pig.position.z).toBe(1500)
  // …and the 70th frame's physics runs before the dispatcher reads `P`
  // (exe: damage/dying-body.md, the world update 0x4A8930): about 11,719
  // exe units down.
  death.finish(FRAME_SECONDS)
  expect(pig.position.y).toBeCloseTo(11719.4, 0)
  expect(death.events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'streamersThrown', 'remains'])
  const streamers = death.events[2]
  if (streamers.kind !== 'streamersThrown') throw new Error('not the streamers')
  // The blast and the streamers go off down there, at the body's own point
  // (exe: damage/remains.md, 0x46824B).
  expect(streamers.at).toEqual({ x: 256, y: originY(pig.position.y, pig.body), z: 1500 })
})

test('R4 …and in open water it falls too, and its bang stays under the bed', { tag: '@nodata' }, () => {
  const pig = pigAt(256, 0, 1500)
  const query = watered(OPEN_WATER)
  const death = dieOn(query, pig, true)
  for (let frame = 0; frame < 69; frame++) death.step(FRAME_SECONDS)
  death.finish(FRAME_SECONDS)
  // exe: damage/dying-body.md § The one awake corpse found — the same fall in
  // any wet water.
  expect(pig.position.y).toBeCloseTo(-fallen(70), 6)
  // exe: damage/remains.md, 0x4688E0..0x4688EF — the wet arm's point is the
  // bed's, `SampleHeight − 0x3E8`, wherever the body went.
  const blasted = death.events.find((one) => one.kind === 'blasted')
  if (blasted === undefined || blasted.kind !== 'blasted') throw new Error('no bang')
  expect(blasted.at).toEqual({ x: 256, y: query.height(256, 1500) + 0x3e8, z: 1500 })
})

/** A corpse list over `query` that nothing marks, with the flights it was told to stop recorded and `flying` the bodies still thrown. */
const unsettled = (
  query: TerrainQuery,
  flying: Set<Pig>
): { corpses: ReturnType<typeof createCorpses>; anim: ReturnType<typeof stubAnim>; events: BattleEvent[]; stilled: Pig[] } => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const stilled: Pig[] = []
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: (pig) => flying.has(pig),
      still: (pig) => {
        stilled.push(pig)
        flying.delete(pig)
      },
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  return { corpses, anim, events, stilled }
}

test('R4 a woken corpse in wet water starts its dying at once, and falls from there', { tag: '@nodata' }, () => {
  // A lost turn's corpse (exe: turns/lost-turn-corpse.md) a blast has woken and
  // thrown, its feet on the bed of open water and still in that throw.
  const pig = pigAt(256, 0, 1500)
  const flying = new Set([pig])
  const { corpses, anim, events, stilled } = unsettled(watered(OPEN_WATER), flying)
  corpses.claim(pig, null)
  corpses.wake(pig)
  corpses.update(STEP_SECONDS)
  // exe: damage/dying-body.md, 0x46F5C7..0x46F614 — the state-6 arm, finding the
  // feet down on a wet tile, marks the corpse itself (`[pig+0x233] = 1`,
  // 0x46F60D): the dying starts on this update, whatever the field is doing.
  expect(anim.played).toEqual([ANIM.DROWNING])
  expect(events).toEqual([expect.objectContaining({ kind: 'dying', pig: pig.id, wet: true })])
  expect(corpses.playingOut(pig)).toBe(true)
  // …with the velocity zeroed: 0x4A9EE0 hands the body zero vectors (0x46F614).
  expect(stilled).toEqual([pig])
  // …and its fall starts from that point, from rest (exe: damage/dying-body.md,
  // the step 0x4167DD..0x4167F5, the integrator 0x410DE0).
  for (let frame = 0; frame < 69; frame++) corpses.update(FRAME_SECONDS)
  expect(pig.position.y).toBeCloseTo(-fallen(69), 6)
  expect(pig.position.x).toBe(256)
  expect(pig.position.z).toBe(1500)
})

test('R1 the water waits for the feet to come down, and no longer', { tag: '@nodata' }, () => {
  // Thrown up over the water by the blast that woke it: the feet are 0x40
  // over the bed, past the 0x20 that counts as down (exe: 0x479B30,
  // movement/walls.md; `FEET_DOWN`).
  const pig = pigAt(256, -0x40, 1500)
  const flying = new Set([pig])
  const { corpses, anim, stilled } = unsettled(watered(OPEN_WATER), flying)
  corpses.claim(pig, null)
  corpses.wake(pig)
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([])
  expect(stilled).toEqual([])
  // Down to the bed: the next update starts it (exe: damage/dying-body.md,
  // 0x46F5C7..0x46F614, the first update that finds the feet down).
  pig.position.y = 0
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DROWNING])
  expect(stilled).toEqual([pig])
})

test('R1 any corpse in wet water: the water’s test asks nothing of the blast', { tag: '@nodata' }, () => {
  // exe: damage/dying-body.md, 0x46F5C7..0x46F614 — the water branch reads the
  // feet and the tile and nothing else, so a body no blast woke (the poison's,
  // the water's tick) starts at once too, and lies where it is.
  const lying = pigAt(256, 0, 1500, 1)
  // …but a FLYING one is the flight's first: the arm returns while
  // `[pig+0x21C]` is up (0x46F4EF..0x46F4F7), and only a landing takes it down.
  const thrown = pigAt(300, 0, 1500, 2)
  const flying = new Set([thrown])
  const { corpses, anim, stilled } = unsettled(watered(OPEN_WATER), flying)
  corpses.claim(lying, null)
  corpses.claim(thrown, null)
  corpses.update(STEP_SECONDS)
  expect(corpses.playingOut(lying)).toBe(true)
  expect(corpses.playingOut(thrown)).toBe(false)
  expect(stilled).toEqual([lying])
  // It landed: the next update, the field still moving.
  flying.delete(thrown)
  corpses.update(STEP_SECONDS)
  expect(corpses.playingOut(thrown)).toBe(true)
  expect(anim.played).toEqual([ANIM.DROWNING, ANIM.DROWNING])
  // Neither was woken, so neither falls (exe: damage/dying-body.md § Whose
  // body is awake).
  for (let step = 0; step < 30; step++) corpses.update(STEP_SECONDS)
  expect(lying.position.y).toBe(0)
  expect(thrown.position.y).toBe(0)
})

test('R1 on land the dying waits for the pass’s mark, woken or not', { tag: '@nodata' }, () => {
  // exe: damage/dying-body.md, 0x46F62B, 0x49778A — the land edge waits for
  // 0x497760's mark.
  const pig = pigAt(256, 0, -500)
  const { corpses, anim } = unsettled(watered(OPEN_WATER), new Set())
  corpses.claim(pig, null)
  corpses.wake(pig)
  for (let step = 0; step < A_WHILE; step++) corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([])
  corpses.mark(pig)
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DEATHS[0]])
})

test('R2 a blast WAKES a corpse still lying, throws it, and hurts it no more', { tag: '@nodata' }, () => {
  const query = watered(OPEN_WATER)
  const flying = new Set<Pig>()
  const { corpses, anim, stilled } = unsettled(query, flying)
  // On plain ground and unmarked, as a lost turn leaves it: state 6.
  const lying = pigAt(256, 0, -100, 1)
  // In the water: its dying starts at once, the state-7 edge.
  const playing = pigAt(256, 0, 1100, 2)
  // Out of the blast's reach.
  const far = pigAt(256, 0, -6000, 3)
  for (const pig of [lying, playing, far]) {
    die(pig)
    corpses.claim(pig, null)
  }
  corpses.update(STEP_SECONDS)
  expect(corpses.playingOut(playing)).toBe(true)
  expect(corpses.playingOut(lying)).toBe(false)
  const thrown: Pig[] = []
  const events: BattleEvent[] = []
  burst(
    { x: 256, y: 0, z: 400 },
    DEATH_CHARGES[DeathKind.Water],
    {
      pigs: () => [lying, playing, far],
      targets: [],
      present: () => true,
      training: false,
      fling: (pig) => {
        thrown.push(pig)
        flying.add(pig)
      },
      wake: (pig) => corpses.wake(pig)
    },
    (event) => events.push(event)
  )
  // exe: weapons/fire/phantom-sweep.md, damage/dying-body.md — the sweep wakes
  // (0x40A309) and pushes every body without bit 0 of `[body+0x44]`, which only
  // the 6 → 7 edge sets (0x46F6F4): the corpse lying is thrown, the one whose
  // dying is on is not, and nothing past the reach is.
  expect(thrown).toEqual([lying])
  // `TakeDamage` returns at once for states 6, 7 and 8 (exe: 0x467ac9): no
  // damage, no second death.
  expect(events.map((one) => one.kind)).toEqual(['blasted'])
  expect(lying.health).toBe(0)
  // …and what follows from the wake (exe: damage/dying-body.md): thrown into
  // the water, it is not flying but carried, so its feet on the bed start the
  // dying there and then, still in its throw, and it falls through the bed.
  lying.position = { x: 256, y: 0, z: 1500 }
  corpses.update(STEP_SECONDS)
  expect(corpses.playingOut(lying)).toBe(true)
  expect(stilled).toEqual([playing, lying])
  expect(anim.played).toEqual([ANIM.DROWNING, ANIM.DROWNING])
  for (let frame = 0; frame < 69; frame++) corpses.update(FRAME_SECONDS)
  expect(lying.position.y).toBeCloseTo(-fallen(69), 6)
  // The one that was not woken lies where it is.
  expect(playing.position.y).toBe(0)
})

test('a pig that dies on the dry half of a swamp tile takes the land death', { tag: '@nodata' }, () => {
  const death = dieOn(watered(SWAMP), pigAt(400, 0, 768))
  expect(death.anim.played).toEqual([ANIM.DEATHS[0]])
  expect(death.events[0]).toMatchObject({ kind: 'dying', wet: false })
  death.finish()
  // exe: damage/remains.md, 0x46FB84 → kind 0, the arm at 0x4688AD: id 0x56,
  // range 0x400, force 0xCB2, damage 0xA00.
  expect(death.charges).toEqual([{ damage: 0xa00, reach: blastReach(0x400), effect: 0x56, force: 0xcb2, quiet: true }])
  // …and no streamers: effect 0x03 is kind 2's alone (exe: damage/remains.md, 0x4689DD).
  expect(death.events.map((one) => one.kind)).not.toContain('streamersThrown')
})

test('a pig that dies in open water still takes the wet death', { tag: '@nodata' }, () => {
  const death = dieOn(watered(OPEN_WATER), pigAt(256, 0, 1500))
  death.finish()
  // exe: damage/remains.md, 0x46FB1C → kind 1, the arm at 0x468927: id 0x5B,
  // range 0x800, force 0xA28, damage 0x500.
  expect(death.charges).toEqual([{ damage: 0x500, reach: blastReach(0x800), effect: 0x5b, force: 0xa28, quiet: true }])
  expect(death.events.map((one) => one.kind)).not.toContain('streamersThrown')
})

test('R3 every death’s blast is QUIET, and its `remains` carries the kind that makes the noise', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § The boots — each arm of 0x4680E0 plays its
  // own sounds (0x4688B2, 0x46894B, 0x468A01, 0x468A86, the shared 0x468AA3)
  // and the effect it raises plays none; unit/momentSounds.spec.ts hears them.
  for (const kind of [DeathKind.Land, DeathKind.Water, DeathKind.Swamp, DeathKind.Gibbed]) {
    expect(DEATH_CHARGES[kind].quiet, `kind ${kind}`).toBe(true)
  }
  const land = dieOn(watered(SWAMP), pigAt(256, 0, -500))
  land.finish()
  expect(remainsOf(land.events).death).toBe(DeathKind.Land)
  expect(land.events.find((one) => one.kind === 'blasted')).toMatchObject({ quiet: true })
  const water = dieOn(watered(OPEN_WATER), pigAt(256, 0, 1500))
  water.finish()
  expect(remainsOf(water.events).death).toBe(DeathKind.Water)
  const swamp = dieOn(watered(SWAMP), pigAt(256, 0, 1500))
  swamp.finish()
  expect(remainsOf(swamp.events).death).toBe(DeathKind.Swamp)
})

/** The `remains` a death ended with. */
const remainsOf = (events: BattleEvent[]): Extract<BattleEvent, { kind: 'remains' }> => {
  const remains = events.find((one) => one.kind === 'remains')
  if (remains === undefined || remains.kind !== 'remains') throw new Error('the death left no remains')
  return remains
}

test('the boots are a land death’s alone', { tag: '@nodata' }, () => {
  // exe: damage/remains.md, 0x468335 — every kind but 0 jumps over the block
  // that makes the boots (and the crates) to 0x468837.
  const land = dieOn(watered(SWAMP), pigAt(256, 0, -500))
  land.finish()
  expect(remainsOf(land.events).boots, 'a land death').not.toBeNull()
  const water = dieOn(watered(OPEN_WATER), pigAt(256, 0, 1500))
  water.finish()
  expect(remainsOf(water.events).boots, 'a wet death, kind 1').toBeNull()
  const swamp = dieOn(watered(SWAMP), pigAt(256, 0, 1500))
  swamp.finish()
  expect(remainsOf(swamp.events).boots, 'the swamp’s, kind 2').toBeNull()
  const events: BattleEvent[] = []
  const corpses = createCorpses(
    {
      anim: stubAnim(),
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  corpses.claim(pigAt(0, 0, 0), DeathKind.Gibbed)
  expect(remainsOf(events).boots, 'an overkill, kind 3').toBeNull()
})

/** A land death of `pig` over `query`, played out, with the crates it hands
 * out recorded beside its events. */
const landDeath = (query: TerrainQuery, pig: Pig): { events: BattleEvent[]; crates: Point[] } => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const crates: Point[] = []
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: (_skill, _amount, at) => crates.push(at),
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  corpses.claim(pig, null)
  corpses.mark(pig)
  corpses.update(STEP_SECONDS)
  anim.busy = false
  corpses.update(STEP_SECONDS)
  return { events, crates }
}

/** A pig carrying one slot it took in the battle, which a land death spills. */
const carrierAt = (x: number, y: number, z: number): Pig => {
  const pig = pigAt(x, y, z)
  pig.carrying = [{ skill: 19, amount: 3, gained: true }]
  return pig
}

test('R1 a land death on or past ±0x3000 leaves no boots and no crates; just inside, both', { tag: '@nodata' }, () => {
  // exe: damage/remains.md, 0x468362..0x4683DD — the body's whole x and z must
  // lie strictly inside ±0x3000, or the whole kind-0 block, the crates and the
  // boots, is jumped over to 0x468837.
  const flat = terrain(() => 0)
  const onLine = landDeath(flat, carrierAt(0x3000, 0, 0))
  expect(remainsOf(onLine.events).death, 'still a land death').toBe(DeathKind.Land)
  expect(remainsOf(onLine.events).boots, 'x = 0x3000').toBeNull()
  expect(onLine.crates, 'x = 0x3000').toEqual([])
  const zLine = landDeath(flat, carrierAt(0, 0, -0x3000))
  expect(remainsOf(zLine.events).boots, 'z = −0x3000').toBeNull()
  expect(zLine.crates, 'z = −0x3000').toEqual([])
  const inside = landDeath(flat, carrierAt(0x2fff, 0, 0))
  expect(remainsOf(inside.events).boots, 'x = 0x2FFF').toMatchObject({ x: 0x2fff, z: 0 })
  expect(inside.crates, 'x = 0x2FFF').toHaveLength(1)
  // The cut toward zero comes first (0x4AE390): 0x2FFF.9 is 0x2FFF, inside.
  expect(remainsOf(landDeath(flat, carrierAt(0x2fff + 0.9, 0, 0)).events).boots, 'x = 0x2FFF.9').not.toBeNull()
})

test('R2 the boots stand on the collision ground under the body, raised by twice their half-height', { tag: '@nodata' }, () => {
  // Ground 100 up (game space is Y-down, so its height is −100), and the body
  // dying 200 above it.
  const ground = terrain(() => 100)
  expect(ground.height(1000.7, -500.2), 'the fixture’s ground').toBe(-100)
  const { events } = landDeath(ground, pigAt(1000.7, -300, -500.2))
  // exe: damage/remains.md, 0x46861D — `Map::SampleHeight` at the body's whole
  // x and z (0x4AE390 at 0x4685FD, 0x468611), not the body's y; then
  // 0x46864E..0x4686AA — the new body's y += 2 × [shape+0x24], the half-height
  // 32 of MakeCollider(0, 0x80, 0x40, 0x40) (0x48D2F6, 0x4AA942..0x4AA990):
  // 64 exe units over the ground.
  expect(remainsOf(events).boots).toMatchObject({ x: 1000, y: -100 - 64, z: -500 })
  // …and the body's own point is still where it was, for the bang (0x46824B).
  expect(remainsOf(events).at).toEqual({ x: 1000.7, y: -300, z: -500.2 })
})

test('R1 a crushed pig dies the swamp’s death at once, on any ground, and leaves no boots', { tag: '@nodata' }, () => {
  // exe: damage/remains.md § Who calls it; movement/walls.md — the crush arm
  // pushes kind 2 (0x46D88A / 0x46D89C), the ground never asked.
  expect(dispatchedAtOnce(false, true, undefined)).toBe(DeathKind.Swamp)
  // exe: 0x467D10 — the overkill's own call, kind 3; and a death that plays out
  // takes its kind at the state-7 arm (0x46FAC3..0x46FB84).
  expect(dispatchedAtOnce(true, false, undefined)).toBe(DeathKind.Gibbed)
  expect(dispatchedAtOnce(false, false, undefined)).toBeNull()

  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      // Plain dry ground: a land death's tile, had it played out.
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, dispatchedAtOnce(false, true, undefined))
  // exe: movement/walls.md, 0x46D892 / 0x46D8A4 — `jmp` straight to the
  // dispatcher's call at 0x46FB86: no state 6 and no state 7, so no riding pose
  // and no dying clip, and the body is gone on the spot.
  expect(anim.worn).toEqual([])
  expect(anim.played).toEqual([])
  expect(events.map((one) => one.kind)).toEqual(['blasted', 'streamersThrown', 'remains'])
  // exe: damage/remains.md, 0x4689A3 — kind 2's blast: id 0x42, range 0x800,
  // force 0xFA0, damage 0x500.
  expect(bang.charges).toEqual([{ damage: 0x500, reach: blastReach(0x800), effect: 0x42, force: 0xfa0, quiet: true }])
  // exe: damage/remains.md, 0x4689DD — effect 0x03, the streamers, at the same
  // point, the body's own (0x46824B).
  const [blasted, streamers] = [events[0], events[1]]
  if (blasted.kind !== 'blasted' || streamers.kind !== 'streamersThrown') throw new Error('not the swamp’s two')
  expect(streamers.at).toEqual(blasted.at)
  expect(streamers.at).toEqual({ x: 0, y: originY(0, pig.body), z: 0 })
  // exe: damage/remains.md, 0x468335 — kind 2 jumps over the boots and the crates.
  expect(remainsOf(events).boots).toBeNull()
  expect(pig.gone).toBe(true)
  expect(corpses.live()).toBe(0)
})

/** A corpse list on dry ground, its bang recorded. */
const onDryGround = (): {
  anim: ReturnType<typeof stubAnim>
  events: BattleEvent[]
  bang: ReturnType<typeof blaster>
  corpses: ReturnType<typeof createCorpses>
} => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const bang = blaster(events)
  const corpses = createCorpses(
    {
      anim,
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: bang.blast,
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    (event) => events.push(event)
  )
  return { anim, events, bang, corpses }
}

test('R1 a corpse still lying, killed past the bound, comes apart at once', { tag: '@nodata' }, () => {
  const { events, bang, corpses } = onDryGround()
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, null)
  expect(corpses.live()).toBe(1)
  // exe: terrain/boundary.md, 0x46CEB6 — a corpse in state 6 is not let out of the
  // bound's arm, which calls the dispatcher with kind 3 (0x46D076): the gib's bang.
  corpses.claim(pig, DeathKind.Gibbed)
  expect(events.map((one) => one.kind)).toEqual(['blasted', 'remains'])
  // exe: damage/remains.md, 0x468A5F — the gib's own charge, half a whole body's
  // damage over twice its reach.
  expect(bang.charges).toEqual([DEATH_CHARGES[DeathKind.Gibbed]])
  expect(remainsOf(events)).toMatchObject({ pig: pig.id, death: DeathKind.Gibbed, boots: null })
  expect(pig.gone).toBe(true)
  expect(corpses.live()).toBe(0)
  // …and nothing of it plays later.
  for (let step = 0; step < A_WHILE; step++) corpses.update(STEP_SECONDS)
  expect(events.map((one) => one.kind)).toEqual(['blasted', 'remains'])
})

test('R1 a corpse whose dying clip is on, killed past the bound, comes apart too', { tag: '@nodata' }, () => {
  const { anim, events, corpses } = onDryGround()
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, null)
  corpses.mark(pig)
  corpses.update(STEP_SECONDS)
  expect(corpses.playingOut(pig)).toBe(true)
  // exe: terrain/boundary.md, 0x46CEB6 — state 7 is not let out either; 0x46D076.
  corpses.claim(pig, DeathKind.Gibbed)
  expect(events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'remains'])
  expect(remainsOf(events).death).toBe(DeathKind.Gibbed)
  expect(corpses.live()).toBe(0)
  expect(corpses.watching()).toBeNull()
  anim.busy = false
  corpses.update(STEP_SECONDS)
  expect(events.map((one) => one.kind)).toEqual(['dying', 'blasted', 'remains'])
})

test('a body already dying is not claimed again by a death that plays out', { tag: '@nodata' }, () => {
  const { anim, events, corpses } = onDryGround()
  const pig = pigAt(0, 0, 0)
  corpses.claim(pig, null)
  corpses.claim(pig, null)
  expect(corpses.live()).toBe(1)
  expect(anim.worn).toEqual([ANIM.WOUNDED])
  expect(events).toEqual([])
})
