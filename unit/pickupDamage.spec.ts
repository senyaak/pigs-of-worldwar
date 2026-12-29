// PHASE 002 (domain) — THE CRATES AND THE DRUMS TAKE DAMAGE (#754): a crate under a
// point goes up, a drum burns and then does, and one sets off the next. Pure, no
// Electron, no installation: lib/game/pickupDamage.ts alone on whole exe frames, and the
// headless engine round it.
//
// `[exe]` `objects/pickup-damage.md`, `objects/pickup-bounds.md`, `effects/lit-drum.md`
// (the disasm repo). The two blasts themselves are unit/hullTouches.spec.ts's; what a
// blast's push does, unit/thrownCrate.spec.ts's.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { settling } from '../src/lib/game/battle/waits'
import { NO_BODY } from '../src/lib/game/body'
import { createEffectField } from '../src/lib/game/effectField'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { FLASH_MOTE, SPARK_MOTE } from '../src/lib/game/litDrum'
import type { Spark } from '../src/lib/game/litDrum'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { createPickupDamage } from '../src/lib/game/pickupDamage'
import type { PickupDamage } from '../src/lib/game/pickupDamage'
import { propBoxAt } from '../src/lib/game/propBody'
import type { Point } from '../src/lib/game/pose'
import { PickupModel } from '../src/lib/game/pickupModel'
import { SKILL } from '../src/lib/game/skills'
import { createStrikes } from '../src/lib/game/strikes'
import type { HurtfulBlast } from '../src/lib/game/sweptPickups'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { earsThat, noted } from './listening'
import { record } from './looseField'
import { stillCore } from './stillCore'

const NO_TURN = { x: 0, y: 0, z: 0, w: 1 }
/** 128ths of a point (0x4641EC). */
const POINT = 128

// ── the module alone ────────────────────────────────────────────────────────

interface Alone {
  damage: PickupDamage
  heard: BattleEvent[]
  thrown: Spark[]
  /** Those gone up, and the frame each did. */
  gone: { id: number; frame: number }[]
  /** …and those of them nothing had hurt. */
  unhurt: number[]
  woken: number[]
  places: Map<number, Point>
  sinking: Set<number>
  frames: (n: number) => void
}

/** Pickups of these models by their ids, 400 apart along x; `rolls` is what `rand()`
 * says in turn, and 1 after. Each that goes up strikes those in its radius with `blast`;
 * with `slots` false the effect pool has none to give. */
const alone = (
  models: Record<number, PickupModel>,
  rolls: number[] = [],
  blast?: Omit<HurtfulBlast, 'at'>,
  slots = true
): Alone => {
  const heard: BattleEvent[] = []
  const gone: Alone['gone'] = []
  const unhurt: Alone['unhurt'] = []
  const woken: number[] = []
  const sinking = new Set<number>()
  const live = new Map(Object.entries(models).map(([id, model]) => [Number(id), model]))
  const places = new Map([...live.keys()].map((id): [number, Point] => [id, { x: id * 400, y: -96, z: 0 }]))
  const placeOf = (id: number): Point => {
    const at = places.get(id)
    if (at === undefined) throw new Error(`no pickup ${id}`)
    return at
  }
  const thrown: Spark[] = []
  let frame = 0
  const blow = (id: number): void => {
    live.delete(id)
    gone.push({ id, frame })
    if (blast !== undefined) for (const other of live.keys()) if (Math.abs(other - id) * 400 <= blast.radius) damage.struck(other, { ...blast, at: placeOf(id) })
  }
  const damage: PickupDamage = createPickupDamage(
    {
      model: (id) => live.get(id) ?? null,
      box: (id) => propBoxAt({ ...placeOf(id), turn: NO_TURN }, [96, 96, 96]),
      asleep: () => [...live.keys()],
      touched: () => {},
      sinking: (id) => sinking.has(id),
      waiting: () => false,
      shift: (id, to) => void places.set(id, to),
      wake: (id) => void woken.push(id),
      blow,
      burnOut(id) {
        unhurt.push(id)
        blow(id)
      },
      spark(roll) {
        if (slots) thrown.push(roll())
      },
      rand: () => rolls.shift() ?? 1
    },
    (event) => void heard.push(event)
  )
  const frames = (n: number): void => {
    for (let i = 0; i < n; i++) {
      frame++
      damage.update(FRAME_SECONDS)
    }
  }
  return { damage, heard, thrown, gone, unhurt, woken, places, sinking, frames }
}

const { Crate, Health, Crate4, Medal, Drum, Drum2 } = PickupModel

test.describe('R1: a crate has thirty points', () => {
  test('left with one it stays; under one it goes up at once', { tag: '@nodata' }, () => {
    for (const model of [Crate, Health, Crate4]) {
      const { damage, gone, heard } = alone({ 1: model })
      // exe: 0x4641EC — 0xF00 of health; 0x4647E5 — over 0x7F left, nothing else.
      damage.hit(1, 29 * POINT)
      expect(gone, model).toEqual([])
      // exe: 0x464801 — the blast in the very call, no frame waited.
      damage.hit(1, 1)
      expect(gone, model).toEqual([{ id: 1, frame: 0 }])
      // exe: 0x4647B0..0x464897 — no number, no noise of its own.
      expect(heard, model).toEqual([])
    }
  })

  test('a blast\'s hurt comes on the next frame, by the pickup\'s own size, uncut', { tag: '@nodata' }, () => {
    const { damage, gone, frames } = alone({ 1: Crate })
    /** 900 off: a pickup's corner radius is 96·√3 = 166.27, so the divisor is
     * trunc(1024 + 166.27 − 512) = 678 (0x48CC49), and of 0xF00 is left
     * 3840 − trunc(3·388·3840 / (4·678)) = 2192 (0x48CC5D..0x48CC6F): 17.125 points. */
    const blast = { at: { x: 1300, y: -96, z: 0 }, radius: 1024, damage: 0xf00 }
    damage.struck(1, blast)
    expect(gone).toEqual([])
    frames(1)
    // 3840 − 2192 = 1648; to under a point it takes 1521 more.
    damage.hit(1, 1520)
    expect(gone).toEqual([])
    damage.hit(1, 1)
    expect(gone).toEqual([{ id: 1, frame: 1 }])
  })
})

test.describe('R2: a drum has twenty points, and burns', () => {
  test('under a point it catches, and goes up 25 to 40 frames later', { tag: '@nodata' }, () => {
    for (const [roll, burns] of [
      [0, 25],
      [15, 40],
      [16, 25]
    ]) {
      const { damage, gone, heard, frames } = alone({ 1: Drum2 }, [roll])
      // exe: 0x4641F5 — 0xA00 of health.
      damage.hit(1, 19 * POINT)
      expect(heard).toEqual([])
      damage.hit(1, 1)
      // exe: 0x464887 — effect 0x13 at the drum's own point.
      expect(heard).toEqual([{ kind: 'drumLit', id: 1, at: { x: 400, y: -96, z: 0 } }])
      expect(damage.counting()).toBe(true)
      // exe: 0x46488C..0x464895 — 25 + (rand & 15); 0x465123..0x465173.
      frames(burns - 1)
      expect(gone).toEqual([])
      frames(1)
      expect(gone).toEqual([{ id: 1, frame: burns }])
      expect(damage.counting()).toBe(false)
    }
  })

  test('hit again while it burns, its count goes on as it was', { tag: '@nodata' }, () => {
    const { damage, gone, heard, frames } = alone({ 1: Drum2 }, [0])
    damage.hit(1, 20 * POINT)
    frames(20)
    damage.hit(1, 20 * POINT)
    // exe: 0x46484A — a count running, nothing: no second flash, no new count.
    expect(heard.filter(({ kind }) => kind === 'drumLit')).toHaveLength(1)
    frames(5)
    expect(gone).toEqual([{ id: 1, frame: 25 }])
  })

  test('a DRUM shakes on every frame and a DRUM2 stands still; either throws its sparks', { tag: '@nodata' }, () => {
    // exe: 0x464F53, 0x464F9D, 0x464FE7 — x, y, z, each (rand & 31) − 16; 0x465017 —
    // rand & 7, 0 is a spark: its heading, its height, its pitch (0x4650C6, 0x4650D4,
    // 0x465107).
    const drum = alone({ 1: Drum }, [0, 31, 16, 0, 8, 0x1400, 200, 7])
    drum.damage.hit(1, 20 * POINT)
    drum.frames(1)
    const at = { x: 400 + 15, y: -96, z: -16 }
    expect(drum.places.get(1)).toEqual(at)
    expect(drum.thrown).toEqual([{ at: { ...at, y: -96 + 200 - 128 }, yaw: 0x400 }])
    // exe: 0x4650F3..0x46511B — the noise is at the drum's own point.
    expect(drum.heard.slice(1)).toEqual([{ kind: 'drumSparked', at, pitch: 95 + 7 }])
    // A roll that is no 0 of 8, and no spark: its three axes at 1 − 16.
    drum.frames(1)
    expect(drum.places.get(1)).toEqual({ x: at.x - 15, y: at.y - 15, z: at.z - 15 })
    expect(drum.heard).toHaveLength(2)

    const still = alone({ 1: Drum2 }, [0, 8, 0, 128, 0])
    still.damage.hit(1, 20 * POINT)
    still.frames(1)
    expect(still.places.get(1)).toEqual({ x: 400, y: -96, z: 0 })
    expect(still.thrown).toEqual([{ at: { x: 400, y: -96, z: 0 }, yaw: 0 }])
    expect(still.heard.slice(1)).toEqual([{ kind: 'drumSparked', at: { x: 400, y: -96, z: 0 }, pitch: 95 }])
  })

  test('#807 R2: a spark with no slot to have rolls its pitch alone, and is heard', { tag: '@nodata' }, () => {
    // The count, the 0 of 8, and then what the pitch takes.
    const drum = alone({ 1: Drum2 }, [0, 0, 7, 200], undefined, false)
    drum.damage.hit(1, 20 * POINT)
    drum.frames(1)
    // exe: 0x465099, 0x4650AF — no slot, and the two rolls of 0x4650C6 and 0x4650D4 are
    // stepped over with the constructor; 0x465107 — the pitch's is not.
    expect(drum.thrown).toEqual([])
    expect(drum.heard.slice(1)).toEqual([{ kind: 'drumSparked', at: { x: 400, y: -96, z: 0 }, pitch: 95 + 7 }])
  })

  test('one that sinks alight never goes up, and holds nothing by its count', { tag: '@nodata' }, () => {
    const { damage, gone, sinking, frames } = alone({ 1: Drum2 }, [0])
    damage.hit(1, 20 * POINT)
    frames(10)
    // exe: 0x4648E5, 0x4648F2..0x464956 — the sinking arm returns ahead of the count.
    sinking.add(1)
    frames(25)
    expect(gone).toEqual([])
    expect(damage.counting()).toBe(false)
  })

  test('every wait for the world to be still waits for the count', { tag: '@nodata' }, () => {
    // exe: 0x464F0C — `[0x537FC0]`, on every frame of it.
    expect(settling(stillCore({}))).toBe(false)
    expect(settling(stillCore({ pickupDamage: { counting: () => true } }))).toBe(true)
  })
})

test.describe('R3: knocked from below', () => {
  const under = { bridge: false, anyPiece: true, box: propBoxAt({ x: 400, y: 32, z: 0, turn: NO_TURN }, [96, 32, 96]) }

  test('a drum goes up 2 to 9 frames later, unhurt, still and with no spark', { tag: '@nodata' }, () => {
    for (const [roll, count] of [
      [0, 2],
      [7, 9]
    ]) {
      const { damage, gone, heard, places, unhurt, frames } = alone({ 1: Drum, 3: Drum }, [roll])
      damage.nudged(under)
      // exe: 0x4A9DF3..0x4A9DF9 — 2 + (rand & 7), and only what stands over the mover.
      frames(count - 1)
      expect(gone).toEqual([])
      expect(damage.counting()).toBe(true)
      frames(1)
      expect(gone).toEqual([{ id: 1, frame: count }])
      expect(unhurt).toEqual([1])
      // exe: 0x464F3B — the shake and the sparks ask for a drum with nothing left.
      expect(places.get(1)).toEqual({ x: 400, y: -96, z: 0 })
      expect(heard).toEqual([])
    }
  })

  test('anything else is only woken', { tag: '@nodata' }, () => {
    for (const model of [Crate, Health, Medal]) {
      const { damage, gone, woken, frames } = alone({ 1: model }, [0])
      damage.nudged(under)
      frames(2)
      // exe: 0x465140 → 0x4A9720.
      expect(woken, model).toEqual([1])
      expect(gone, model).toEqual([])
    }
  })
})

test('R4: a crate sets off the next a frame later, all within its reach at once; a drum burns first', { tag: '@nodata' }, () => {
  // Three crates 400 apart and a drum 800 past the last: the crate's own row, 30 points
  // whole within 512 and 1024 far (0x4653A0..0x4653B7).
  const { damage, gone, heard, frames } = alone({ 1: Crate, 2: Crate, 3: Crate, 5: Drum2 }, [0], { radius: 1024, damage: 0xf00 })
  damage.hit(1, 30 * POINT)
  frames(1)
  // exe: `effects/child-first-update.md`, 0x4A8955 — swept in the walk, handed over in
  // the next frame's pump. The third, 800 off, has some of its thirty points left.
  expect(gone).toEqual([
    { id: 1, frame: 0 },
    { id: 2, frame: 1 }
  ])
  frames(1)
  expect(gone[2]).toEqual({ id: 3, frame: 2 })
  expect(heard).toEqual([])
  frames(1)
  expect(heard.map(({ kind }) => kind)).toEqual(['drumLit'])
  frames(24)
  // Lit in the pump of frame 3, whose own walk is the first of the 25.
  expect(gone[3]).toEqual({ id: 5, frame: 27 })
})

test('R5: a promotion point cannot be hurt', { tag: '@nodata' }, () => {
  const { damage, gone, heard, frames } = alone({ 1: Medal })
  // exe: 0x4647CE.
  damage.hit(1, 1000 * POINT)
  damage.struck(1, { at: { x: 400, y: -96, z: 0 }, radius: 2048, damage: 0x2580 })
  frames(60)
  expect(gone).toEqual([])
  expect(heard).toEqual([])
})

// ── the engine round it ─────────────────────────────────────────────────────

/** Placed, and in games of one to four players. */
const PLACED = 0x3f
const flat = (): number => 0
const MET = 40

const pickup = (name: string, type: number, contents: MapObject['contents'], x = 0, id = MET, up = 96): MapObject =>
  record(id, x, up, 0, { name, type, contents, flags: PLACED, box: { x: 192, y: 192, z: 192 } })
const CRATE_IN = { weapon: 1, amount: 2 }
const weaponCrate = (x = 0, id = MET): MapObject => pickup('CRATE1', 67, CRATE_IN, x, id)
const drum = (x = 0, id = MET, up = 96): MapObject => pickup('DRUM', 393, null, x, id, up)
const drum2 = (x = 0, id = MET): MapObject => pickup('DRUM2', 435, null, x, id)

interface Scene {
  engine: Engine
  game: Game
  heard: BattleEvent[]
  /** Each event of the battle's with the step it came on. */
  steps: number[]
  step: (count?: number) => void
}

const field = (objects: MapObject[]): Scene => {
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
  const steps: number[] = []
  let now = 0
  bus.on((event) => {
    heard.push(event)
    steps.push(now)
  })
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) {
      now++
      engine.update(STEP_SECONDS)
    }
  }
  step(30)
  heard.length = 0
  steps.length = 0
  return { engine, game, heard, steps, step }
}

const of = <K extends BattleEvent['kind']>({ heard }: Scene, kind: K) =>
  heard.filter((event): event is Extract<BattleEvent, { kind: K }> => event.kind === kind)
const until = (one: Scene, done: () => boolean, most = 600): void => {
  for (let k = 0; !done(); k++) {
    if (k > most) throw new Error(`it never came: ${one.heard.map(({ kind }) => kind).join(' ')}`)
    one.step()
  }
}
const untilBurst = (one: Scene, count = 1): void => until(one, () => of(one, 'crateBurst').length >= count)

/** Just before a pickup, whose box is 96 to a side: a round from here is in it in its
 * first step. One let go inside would fly out unmet (exe: weapons/fire/muzzle-in-box.md). */
const BEFORE = -100

/** A 7 RIFLE's round, 20 points (its row, 0xA00), into the pickup at `x`. */
const shoot = ({ engine, step }: Scene, x = 0): void => {
  expect(engine.shots.release(SKILL.RIFLE, { x, y: -96, z: BEFORE }, 0, 0, undefined)).toBe(true)
  step()
}

test('R1: two rifle rounds blow a weapon crate up where it lies, in the crate\'s own fireball', { tag: '@nodata' }, () => {
  const one = field([weaponCrate()])
  shoot(one)
  one.step(6)
  expect(of(one, 'crateBurst')).toEqual([])
  expect(one.engine.scenery.pickupModel(MET)).toBe(Crate)
  shoot(one)
  // exe: 0x43832D → 0x4647B0 → 0x465200, 0x464816.
  expect(of(one, 'crateBurst')).toEqual([{ kind: 'crateBurst', at: { x: 0, y: -96, z: 0 }, drum: false }])
  expect(of(one, 'blasted')).toMatchObject([{ effect: 0x57, radius: 1024 }])
  expect(of(one, 'taken')).toEqual([{ kind: 'taken', id: MET }])
  expect(one.engine.scenery.pickupModel(MET)).toBeNull()
  expect(one.engine.scenery.remaining()).toEqual([])
  // …and nobody was handed anything.
  expect(of(one, 'collected')).toEqual([])
})

test('R1: a grenade beside a crate blows it up; one farther off throws it and leaves it whole enough', { tag: '@nodata' }, () => {
  for (const [away, bursts] of [
    [300, 1],
    [900, 0]
  ]) {
    const one = field([weaponCrate()])
    one.engine.grenades.drop(SKILL.GRENADE, { x: -away, y: -40, z: 0 }, 0, 0, 0)
    until(one, () => of(one, 'blasted').length > 0)
    one.step(120)
    // exe: 0x4667A0..0x4667CE — the grenade's 30 points, whole within 512.
    expect(of(one, 'crateBurst'), `${away} off`).toHaveLength(bursts)
    // exe: 0x4647B0..0x464897 — no number over it.
    expect(of(one, 'damaged'), `${away} off`).toEqual([])
  }
})

test('R1: one still under its canopy is hurt as well, and goes up where it hangs', { tag: '@nodata' }, () => {
  const one = field([weaponCrate()])
  one.engine.airDrops.send(MET, 0, 3000)
  one.step(6)
  const hangs = (): number => one.engine.airDrops.live()[0].drop.y
  const above = hangs()
  one.step()
  const y = hangs()
  one.engine.shots.release(SKILL.SNIPER_RIFLE, { x: 0, y, z: BEFORE }, 0, 0, undefined)
  one.step()
  // exe: 0x43832D — the damage slot asks nothing of the canopy; 40 points (0x1400).
  expect(of(one, 'crateBurst')).toHaveLength(1)
  // Where it hung, or where the step it was hit in has let it down to.
  expect(of(one, 'crateBurst')[0].at.y).toBeGreaterThanOrEqual(y)
  expect(of(one, 'crateBurst')[0].at.y).toBeLessThanOrEqual(y + 2 * (y - above))
  expect(one.engine.airDrops.live()).toEqual([])
})

test('R2: a drum shot burns where it stands, holds the turn, then goes up as TNT; a DRUM2 as a cloud', { tag: '@nodata' }, () => {
  for (const [made, model] of [
    [drum(), Drum],
    [drum2(), Drum2]
  ] as const) {
    const one = field([made])
    shoot(one)
    expect(of(one, 'drumLit'), model).toHaveLength(1)
    expect(of(one, 'crateBurst'), model).toEqual([])
    untilBurst(one)
    const at = (kind: BattleEvent['kind']): number => one.steps[one.heard.findIndex((event) => event.kind === kind)]
    const burned = ((at('crateBurst') - at('drumLit')) * STEP_SECONDS) / FRAME_SECONDS
    // exe: 0x46488C..0x464895 — 25 to 40 frames, and the part of a frame it was lit in.
    expect(burned, model).toBeGreaterThanOrEqual(24.5)
    expect(burned, model).toBeLessThanOrEqual(40.5)
    expect(of(one, 'drumSparked').length, model).toBeGreaterThan(0)
    // exe: 0x4652E2, 0x465322 — 0x59 for a DRUM, the poison canister's cloud for a DRUM2.
    if (model === Drum) expect(of(one, 'blasted')).toMatchObject([{ effect: 0x59, radius: 2048 }])
    else expect(of(one, 'gasPuffed')).toMatchObject([{ radius: 512 }])
  }
})

test('R2: a DRUM alight is drawn where it shakes to', { tag: '@nodata' }, () => {
  const one = field([drum()])
  shoot(one)
  one.step(20)
  const moved = of(one, 'crateStopped')
  expect(moved.length).toBeGreaterThan(5)
  const last = moved[moved.length - 1].at
  expect(one.engine.scenery.at(MET)).toEqual({ x: last.x, y: last.y, z: last.z })
  // …and a blast finds it there.
  expect(one.engine.wokenCrates.swept()[0].box.centre).toEqual({ x: last.x, y: last.y, z: last.z })
})

test('R3: a piece knocked loose under a drum sets it off, unhurt', { tag: '@nodata' }, () => {
  const wall = record(1, 0, 64, 0, { flags: PLACED })
  const one = field([wall, drum(0, MET, 128 + 96)])
  expect(one.engine.woken.wake(1)).not.toBeNull()
  one.step(30)
  // exe: 0x4A97DF → 0x4A9DF9 — within nine frames, twenty-two steps.
  expect(of(one, 'crateBurst')).toMatchObject([{ drum: true }])
  expect(of(one, 'drumLit')).toEqual([])
})

test('R4: a row of crates goes up one after another, a drum beside them a moment later', { tag: '@nodata' }, () => {
  const one = field([weaponCrate(0, 40), weaponCrate(450, 41), weaponCrate(900, 42), drum2(1350, 43)])
  shoot(one)
  shoot(one)
  untilBurst(one, 4)
  const at = one.steps.filter((_, i) => one.heard[i].kind === 'crateBurst')
  // exe: 0x4A8955 — a link a frame, 2.4 steps.
  expect(at[2] - at[0]).toBeGreaterThanOrEqual(2)
  expect(at[2] - at[0]).toBeLessThanOrEqual(8)
  expect(of(one, 'crateBurst').map((burst) => burst.drum)).toEqual([false, false, false, true])
  expect(at[3] - at[2]).toBeGreaterThanOrEqual((24 * FRAME_SECONDS) / STEP_SECONDS)
})

test('R4: a DRUM2\'s cloud sets nothing off', { tag: '@nodata' }, () => {
  const one = field([drum2(0, 40), weaponCrate(300, 41), drum(600, 42)])
  shoot(one)
  untilBurst(one)
  one.step(180)
  // exe: 0x4667A0..0x4667B9 — 0x5E is one of the ids 0x5C..0x61.
  expect(of(one, 'crateBurst')).toHaveLength(1)
  expect(of(one, 'drumLit')).toHaveLength(1)
})

test('R5: a blade that cuts a pig over a crate takes nothing off the crate', { tag: '@nodata' }, () => {
  const one = field([weaponCrate()])
  const [acting, other] = one.game.onField()
  acting.position = { x: 0, y: 0, z: -200 }
  acting.heading = 0
  acting.carrying = [{ skill: SKILL.BAYONET, amount: 99 }]
  acting.holding = SKILL.BAYONET
  other.position = { x: 0, y: 0, z: 0 }
  const { health } = other
  // The strike over this battle's own pigs and breakables, its blade on the crate.
  const strikes = createStrikes(
    {
      pigs: () => one.game.onField(),
      targets: one.engine.targets,
      present: () => true,
      training: true,
      pose: { boneToWorld: () => ({ x: 0, y: -96, z: 0 }) },
      clips: Array.from({ length: 128 }, () => ({ frameCount: 25 }))
    },
    (event) => void one.heard.push(event)
  )
  expect(strikes.begin(acting)).toBe(true)
  for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(STEP_SECONDS, acting)
  expect(health - other.health, 'the blade lands').toBeGreaterThanOrEqual(10)
  // exe: weapons/melee.md — its passes are over the pigs and the breakables; a crate that
  // had lost what the pig did would go up at twenty points more.
  shoot(one)
  expect(of(one, 'crateBurst')).toEqual([])
  expect(one.engine.scenery.pickupModel(MET)).toBe(Crate)
})

test('R5: a promotion point outlives anything shot or blown up at it', { tag: '@nodata' }, () => {
  const one = field([pickup('PROPOINT', PROPOINT_TYPE, { weapon: 1, amount: 1 })])
  for (let shots = 0; shots < 5; shots++) shoot(one)
  one.engine.grenades.drop(SKILL.GRENADE, { x: 0, y: -40, z: 200 }, 0, 0, 0)
  until(one, () => of(one, 'blasted').length > 0)
  one.step(60)
  // exe: 0x4647CE.
  expect(of(one, 'crateBurst')).toEqual([])
  expect(one.engine.scenery.pickupModel(MET)).toBe(Medal)
  expect(of(one, 'damaged')).toEqual([])
})

test.describe('R6: past the outer line', () => {
  /** ±0x3DFF (0x4649E6). */
  const LINE = 15871

  test('a pickup awake there goes up where it is; one on the line is put back at 12288', { tag: '@nodata' }, () => {
    for (const [x, z, bursts] of [
      [LINE + 1, 0, 1],
      [-LINE - 1, 0, 1],
      [0, -LINE - 1, 1],
      [0, LINE + 1, 1],
      [LINE, 0, 0]
    ]) {
      // A downed airship's crate, made awake where the wreck was (0x49AFE0).
      const one = field([])
      const id = one.engine.scenery.fallFrom(1, 1, { x, y: -3000, z })
      one.engine.wokenCrates.drop(id)
      one.step(6)
      expect(of(one, 'crateBurst'), `${x}, ${z}`).toHaveLength(bursts)
      // exe: 0x464ADC..0x464B23.
      if (bursts === 0) {
        expect(one.engine.scenery.at(id)?.x).toBe(12288)
        continue
      }
      const [{ at }] = of(one, 'crateBurst')
      expect([at.x, at.z]).toEqual([x, z])
      expect(one.engine.scenery.pickupModel(id)).toBeNull()
      expect(one.engine.wokenCrates.live()).toEqual([])
    }
  })
})

// ── what is seen and heard of a lit drum ────────────────────────────────────

test('R2: the flash and the spark are the setters\' own', { tag: '@nodata' }, () => {
  // exe: 0x486EC3..0x486ED7, 0x486DBF..0x486DD3 (`effects/lit-drum.md`).
  expect(FLASH_MOTE).toEqual({ type: 0x13, size: 24, growth: 36, ageStep: 7, jitter: 40, gravity: -20, colour: [16, 16, 16], brightness: 16 })
  expect(SPARK_MOTE).toEqual({ type: 0x0c, size: 1, growth: -1, ageStep: 10, jitter: 1, gravity: 6, colour: [20, 20, 20], brightness: 31 })
})

test('R2: a flash of two that lift, gone on the fifteenth update; a spark of three, off level at 128', { tag: '@nodata' }, () => {
  // No jitter at a draw of exactly half (0x48A6D6).
  const effects = createEffectField(() => 0.5)
  const at = { x: 100, y: -200, z: 50 }
  effects.lit(at)
  effects.spark(() => ({ at, yaw: 0x400 }))
  const [flash, spark] = effects.all()
  // exe: 0x488CC2 — two of them; 0x487DE8 — three.
  expect([flash.lit.length, spark.lit.length]).toEqual([2, 3])
  effects.update(FRAME_SECONDS)
  effects.update(FRAME_SECONDS)
  // exe: lit-drum.md § the two tables, update 2 — risen 60; out 256 along a quarter
  // turn, which is +z, and dropped 18.
  for (const one of flash.lit) expect([one.x, one.y, one.z]).toEqual([100, -260, 50])
  for (const one of spark.lit) expect([one.x, one.y, one.z]).toEqual([100, -182, 306])
  // The remake's own waits do not count them.
  expect(effects.busy()).toBe(false)
  for (let i = 0; i < 7; i++) effects.update(FRAME_SECONDS)
  expect(effects.all()).toHaveLength(2)
  effects.update(FRAME_SECONDS)
  // exe: 0x486DBF — retired on the 10th update; 0x486EC3 — on the 15th, and nothing more
  // of it laid (0x48A607).
  expect(effects.all()).toHaveLength(1)
  for (let i = 0; i < 4; i++) effects.update(FRAME_SECONDS)
  expect(effects.all()).toHaveLength(1)
  effects.update(FRAME_SECONDS)
  expect(effects.all()).toHaveLength(0)
})

test('R2: each spark sounds I_BUILD at 80, at the pitch it was drawn', { tag: '@nodata' }, () => {
  const played: ReturnType<typeof noted>[] = []
  const audio = createBattleAudio(earsThat((ask) => void played.push(noted(ask))))
  audio.listen({ kind: 'drumSparked', at: { x: 0, y: 0, z: 0 }, pitch: 102 })
  // exe: 0x46511B — Sound::Play(27, 80, 95 + (rand & 15)).
  expect(played).toEqual([{ name: 'I_BUILD', gain: 0.8, rate: 1.02 }])
})
