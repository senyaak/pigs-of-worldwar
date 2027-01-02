// PHASE 002 (domain) — WHO MEETS A CRATE, WHERE, AND WHAT A FULL KIT MAKES OF IT (#814):
// a pig walking, one thrown (#1799), one standing under a crate that comes down, and a
// parked vehicle. Pure, over the headless engine.
//
// `[exe]` `objects/vehicle-touch.md` § The crate, `skills/full-kit-crate.md`,
// `movement/pairing.md` (the disasm repo). lib/game/scenery.ts, lib/game/fallingCrates.ts,
// lib/game/battle/hullCrates.ts, lib/game/battle/crateMeeting.ts, lib/game/wokenCrates.ts. A hull that DRIVES onto a crate
// is unit/hullTouches.spec.ts's, a pig under a canopy unit/canopyTouch.spec.ts's.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { fromExeSpeed } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { footingAt } from '../src/lib/game/battle/handover'
import { NO_BODY } from '../src/lib/game/body'
import { crateWorldOf } from '../src/lib/game/crateWorld'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent, Emit } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { MAX_SLOTS, UNLIMITED, amountOf } from '../src/lib/game/inventory'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { skillFromCrate } from '../src/lib/game/skills'
import { flingVelocity } from '../src/lib/game/tumble'
import { terrain, terrainBlocks } from './fixture'
import { record } from './looseField'

const flat = (): number => 0
/** Placed, and in games of one to four players. */
const PLACED = 0x3f
const TANK = 2
const CRATE = 40
/** A crate's half-height (0x4643AF) and a pig's height (0x466F19). */
const HALF = 96
const PIG_TALL = 320
/** What a crate byte of 1 holds. */
const HELD = skillFromCrate(1) ?? 0
const ROUNDS = 2

const tank = record(TANK, 0, 96, 0, { name: 'TANK', flags: PLACED, box: { x: 640, y: 384, z: 384 } }, 255)
const pickup = (name: string, type: number, contents: MapObject['contents'], x = 0): MapObject =>
  record(CRATE, x, HALF, 0, { name, type, contents, flags: PLACED, box: { x: 192, y: 192, z: 192 } })
const weaponCrate = (x = 0): MapObject => pickup('CRATE1', 67, { weapon: 1, amount: ROUNDS }, x)

interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  other: Pig
  heard: BattleEvent[]
  emit: Emit
  step(count?: number): void
}

const field = (objects: MapObject[], computer: boolean | ((side: number) => boolean) = false): Scene => {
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
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => (typeof computer === 'boolean' ? computer : computer(side))
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(30)
  heard.length = 0
  return { game, engine, acting: game.players[0].pigs[0], other: game.players[1].pigs[0], heard, emit: bus.emit, step }
}

const count = ({ heard }: Scene, kind: BattleEvent['kind']): number => heard.filter((event) => event.kind === kind).length
const until = (one: Scene, done: () => boolean, most = 600): void => {
  for (let k = 0; !done(); k++) {
    if (k > most) throw new Error(`it never came: ${one.heard.map(({ kind }) => kind).join(' ')}`)
    one.step()
  }
}
const lies = ({ engine }: Scene): boolean => engine.scenery.remaining().some(({ id }) => id === CRATE)
const hullOf = ({ engine }: Scene) => {
  const hull = engine.indoors.all().find((each) => each.id === TANK)
  if (hull === undefined) throw new Error('no TANK')
  return hull
}
const seat = (one: Scene, pig: Pig): void =>
  one.engine.indoors.seat(pig, hullOf(one), createLocomotion(one.engine.query, 0, 0, 0))

/** Fifteen skills, the crate's own among them with `held` rounds, or not at all. */
const fill = (pig: Pig, held: number | null = null, slots = MAX_SLOTS): void => {
  pig.carrying.length = 0
  for (let skill = 100; pig.carrying.length < slots; skill++) pig.carrying.push({ skill, amount: 1 })
  if (held !== null) pig.carrying[3] = { skill: HELD, amount: held }
}

test.describe('R1: a full kit on the ground', () => {
  test('WHEN a pig with fifteen skills walks onto a weapon crate THEN nothing happens, even of a skill it holds', { tag: '@nodata' }, () => {
    for (const [name, type] of [['CRATE1', 67], ['CRATE4', 388]] as const) {
      for (const held of [null, 3]) {
        const one = field([pickup(name, type, { weapon: 1, amount: ROUNDS })])
        fill(one.acting, held)
        one.engine.battle.warp(0, 300, Math.PI)
        one.engine.battle.setIntent(1, 0, true)
        until(one, () => one.acting.position.z < 0)
        one.step(10)
        // exe: 0x466851..0x466880 — the count of the slots alone, before the hand-over;
        // skills/full-kit-crate.md § What the player sees: no line and no sound.
        expect(lies(one), name).toBe(true)
        expect(amountOf(one.acting.carrying, HELD)).toBe(held ?? 0)
        expect(count(one, 'collected') + count(one, 'refused')).toBe(0)
      }
    }
  })

  test('…one skill fewer and it is taken', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    fill(one.acting, 3, MAX_SLOTS - 1)
    one.engine.battle.warp(0, 0, 0)
    one.step(5)
    expect(lies(one)).toBe(false)
    expect(amountOf(one.acting.carrying, HELD)).toBe(3 + ROUNDS)
    // exe: 0x465851 — under fifteen slots a stack has no line about toys.
    expect(count(one, 'refused')).toBe(0)
  })

  test('R1a: a health crate is taken by a full kit, and a promotion point by all but the computer\'s', { tag: '@nodata' }, () => {
    const health = field([pickup('CRATE2', 68, { weapon: null, amount: 20 })])
    fill(health.acting)
    const before = health.acting.health
    health.engine.battle.warp(0, 0, 0)
    health.step(5)
    // exe: 0x466860 — the kit is not asked of a CRATE2.
    expect(health.acting.health).toBe(before + 20)

    for (const computer of [false, true]) {
      const one = field([pickup('PROPOINT', PROPOINT_TYPE, { weapon: 1, amount: 1 })], computer)
      fill(one.acting)
      const { medals } = one.acting
      one.engine.battle.warp(0, 0, 0)
      one.step(5)
      // exe: 0x466865..0x466878 — the side's kind 2, the computer.
      expect(one.acting.medals - medals, `computer: ${computer}`).toBe(computer ? 0 : 1)
      expect(lies(one)).toBe(computer)
    }
  })
})

test.describe('a pig in the air and a crate that lies (#1799)', () => {
  /** This pig thrown from 500 short of the crate, across it and past it. */
  const across = (one: Scene, pig: Pig): void => {
    if (pig === one.acting) one.engine.battle.warp(-500, 0, 0)
    else Object.assign(pig.position, { x: -500, y: 0, z: 0 })
    one.engine.battle.fling(pig, flingVelocity(fromExeSpeed(100), Math.PI / 2))
  }

  test('WHEN a thrown pig flies into it THEN that pig has it, whoever\'s turn it is', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    across(one, one.other)
    until(one, () => !lies(one))
    // exe: 0x466788..0x466825 — any pig, in any state, its own turn not asked; 0x4668AD.
    expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'collected', pig: one.other.id }))
    expect(one.engine.battle.aloft(one.other), 'on its way').toBe(true)
    expect(amountOf(one.other.carrying, HELD)).toBe(ROUNDS)
  })

  test('…the acting one too, thrown once its turn is over', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    one.engine.battle.warp(-500, 0, 0)
    one.game.hurryTurn(STEP_SECONDS)
    one.step(3)
    expect(one.engine.battle.situation().locked, 'nobody drives').toBe(true)
    across(one, one.acting)
    until(one, () => !one.engine.battle.aloft(one.acting))
    expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'collected', pig: one.acting.id }))
  })

  test('…and with fifteen skills it does not, a promotion point only if the computer has that pig', { tag: '@nodata' }, () => {
    const full = field([weaponCrate()])
    fill(full.other, 3)
    across(full, full.other)
    until(full, () => !full.engine.battle.aloft(full.other))
    // exe: 0x466851..0x466880.
    expect(lies(full)).toBe(true)
    expect(amountOf(full.other.carrying, HELD)).toBe(3)

    for (const side of [0, 1]) {
      const one = field([pickup('PROPOINT', PROPOINT_TYPE, { weapon: 1, amount: 1 })], (each) => each === side)
      fill(one.other)
      across(one, one.other)
      until(one, () => !one.engine.battle.aloft(one.other))
      // exe: 0x466865..0x466878 — the collector's own side, not the side whose turn it is.
      expect(lies(one), `the computer has side ${side}`).toBe(side === 1)
    }
  })

  test('a full kit on its way through the top of one, faster than 25 a frame, is not stopped by it', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    fill(one.other)
    Object.assign(one.other.position, { x: 0, y: 0, z: 0 })
    one.engine.battle.fling(one.other, { vx: 0, vy: -fromExeSpeed(80), vz: 0 })
    let highest = 0
    until(one, () => {
      highest = Math.max(highest, -one.other.position.y)
      return !one.engine.battle.aloft(one.other)
    })
    // exe: 0x4711D8, 0x471247 — 25 or more is no settle. 80 up carries it 300,
    // where a settle at the second step's end would leave it at 211.
    expect(highest).toBeGreaterThan(280)
  })

  test('one that comes down on its top slower than that rests there with a full kit, and with room takes it and falls on', { tag: '@nodata' }, () => {
    for (const isFull of [true, false]) {
      const one = field([weaponCrate()])
      if (isFull) fill(one.other)
      // 8 over the top, let go: it is 1.9 into it after the second step, at 19.6 a frame.
      Object.assign(one.other.position, { x: 0, y: -(2 * HALF + 8), z: 0 })
      one.engine.battle.fling(one.other, { vx: 0, vy: 0, vz: 0 })
      until(one, () => !one.engine.battle.aloft(one.other))
      // exe: 0x4711D8, 0x4798B0 — one step of the lift clears it; 0x4777A1 — taken, no landing.
      expect(-one.other.position.y).toBeCloseTo(isFull ? 2 * HALF + 8 - 9.9 + 32 : 0, 1)
      expect(lies(one)).toBe(isFull)
      const down = one.heard.filter((event) => event.kind === 'clip' && event.pig === one.other.id && event.index === ANIM.LAND)
      // exe: 0x4714E7..0x47150C — clip 10, once.
      expect(down).toEqual([expect.objectContaining({ once: true })])
    }
  })

  test('…and where it rests is its footing at its own card, while the crate is there', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    const { query, scenery, airDrops, indoors } = one.engine
    const core = { query, scenery, airDrops, indoors } as unknown as BattleCore
    // exe: 0x47D9CD — held up while its box 32 lower meets something: 30 over the top is, 40 is not.
    for (const [over, held] of [[30, true], [40, false]] as const) {
      const y = -(2 * HALF + over)
      Object.assign(one.other.position, { x: 0, y, z: 0 })
      expect(footingAt(core, one.other).y, `${over} over it`).toBeCloseTo(held ? y : 0, 6)
    }
    Object.assign(one.other.position, { x: 0, y: 20, z: 0 })
    expect(footingAt(core, one.other).y, 'the ground, never under it').toBeCloseTo(0, 6)
    Object.assign(one.other.position, { x: 0, y: -(2 * HALF + 30), z: 0 })
    scenery.lose(CRATE)
    expect(footingAt(core, one.other).y, 'the crate gone').toBeCloseTo(0, 6)
  })

  test('…and its flight ends where the pig is put, for a beat that goes on from the flight', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    fill(one.other)
    Object.assign(one.other.position, { x: 0, y: -(2 * HALF + 8), z: 0 })
    one.engine.battle.fling(one.other, { vx: 0, vy: 0, vz: 0 })
    const flight = one.engine.tumbles.flight(one.other)
    until(one, () => !one.engine.battle.aloft(one.other))
    // exe: 0x4715C2 — the lift moves the body itself.
    expect(flight).toMatchObject({ airborne: null, ...one.other.position })
  })

  test('…nor one slower, touching its side', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    fill(one.other)
    // 26 into the crate's side: the least way out is along x.
    Object.assign(one.other.position, { x: HALF + 80 - 26, y: 0, z: 0 })
    one.engine.battle.fling(one.other, { vx: 0, vy: -fromExeSpeed(32), vz: 0 })
    until(one, () => !one.engine.battle.aloft(one.other))
    // exe: 0x479B08..0x479B18 — a face that does not look up is not come down on.
    expect(one.other.position.y).toBeCloseTo(0, 6)
  })

  test('…nor a computer\'s on a promotion point', { tag: '@nodata' }, () => {
    const one = field([pickup('PROPOINT', PROPOINT_TYPE, { weapon: 1, amount: 1 })], () => true)
    fill(one.other)
    const [{ body }] = one.engine.scenery.remaining()
    // Just in its top, so that the face met looks up.
    Object.assign(one.other.position, { x: 0, y: body.top + 70, z: 0 })
    one.engine.battle.fling(one.other, { vx: 0, vy: -fromExeSpeed(32), vz: 0 })
    until(one, () => !one.engine.battle.aloft(one.other))
    // exe: 0x4777A1..0x4777BF — a pickup of kind 3 is left before the handler, taken or not.
    expect(one.other.position.y).toBeCloseTo(0, 6)
  })

  test('a pig blown to pieces takes none, though its body is flung', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    hurtPig(one.other, one.other.health + 61, false, one.emit)
    one.emit({ kind: 'killed', pig: one.other.id, gibbed: true })
    across(one, one.other)
    expect(one.other.gone).toBe(true)
    until(one, () => !one.engine.battle.aloft(one.other))
    // exe: 0x4682D5, 0x416867 — its body is out of the physics, so it is not swept.
    expect(one.heard.filter(({ kind }) => kind === 'collected')).toEqual([])
  })

  test('…and one still coming down is not taken from its place on the ground', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    one.engine.airDrops.send(CRATE, -HALF, 2560)
    across(one, one.other)
    until(one, () => !one.engine.battle.aloft(one.other))
    // exe: 0x4078AF..0x407A6C — paired by where the boxes are.
    expect(one.engine.airDrops.falling(), 'it is not down yet').toBe(1)
    expect(lies(one)).toBe(true)
  })

  test('…nor one it flies over, nor one that is there when it is down and getting up', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    const { battle, scenery } = one.engine
    Object.assign(one.other.position, { x: -500, y: -900, z: 0 })
    battle.fling(one.other, { vx: fromExeSpeed(100), vy: 0, vz: 0 })
    until(one, () => Math.hypot(...Object.values(battle.motion(one.other))) === 0)
    expect(one.other.position.x, 'past it').toBeGreaterThan(HALF + 80)
    // exe: 0x402610 — the two boxes, up and down as well.
    expect(lies(one)).toBe(true)

    const [crate] = scenery.lying()
    scenery.place({ ...crate, at: { ...crate.at, x: one.other.position.x, z: one.other.position.z } })
    expect(battle.aloft(one.other), 'still getting up').toBe(true)
    until(one, () => !battle.aloft(one.other))
    // exe: 0x416867 — only a body awake is swept, and the settle puts it to sleep.
    expect(lies(one)).toBe(true)
  })
})

test.describe('R1b: a crate in the air', () => {
  test('WHEN it comes down on a pig THEN that pig has it where the two boxes touch, whoever\'s turn it is', { tag: '@nodata' }, () => {
    for (const whose of ['acting', 'other'] as const) {
      const one = field([weaponCrate()])
      const pig = one[whose]
      if (whose === 'acting') one.engine.battle.warp(0, 0, 0)
      else Object.assign(pig.position, { x: 0, y: 0, z: 0 })
      one.engine.airDrops.send(CRATE, -HALF, 2560)
      let bottom = -Infinity
      until(one, () => {
        const [descent] = one.engine.airDrops.live()
        if (descent === undefined) return true
        bottom = descent.drop.y + HALF
        return false
      })
      // exe: 0x4665B1, 0x466690 — at the touch, whose boxes meet up and down as well
      // (0x402610): not from the ground under it, and not once it is down.
      expect(bottom, whose).toBeLessThan(-PIG_TALL)
      expect(bottom, whose).toBeGreaterThan(-PIG_TALL - 200)
      expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'collected', pig: pig.id }))
      // exe: 0x4665CA..0x466649 — the touch puffs and thuds as any first touch does.
      expect(count(one, 'crateThud')).toBe(1)
      expect(count(one, 'crateLanded')).toBe(0)
      expect(lies(one)).toBe(false)
    }
  })

  test('WHEN something has touched it on its way THEN a full kit is asked as on the ground', { tag: '@nodata' }, () => {
    const one = field([weaponCrate()])
    fill(one.other, 3)
    Object.assign(one.other.position, { x: 0, y: 0, z: 0 })
    one.engine.airDrops.send(CRATE, -HALF, 900)
    one.engine.airDrops.touched(CRATE)
    until(one, () => one.engine.airDrops.falling() === 0)
    // exe: 0x4665D6 lowers the flag, so 0x4665B8 goes to the ground arm.
    expect(lies(one)).toBe(true)
    expect(amountOf(one.other.carrying, HELD)).toBe(3)
  })
})

test.describe('R3: too many toys', () => {
  const landOn = (held: number | null, slots = MAX_SLOTS): Scene => {
    const one = field([weaponCrate()])
    fill(one.acting, held, slots)
    one.engine.battle.warp(0, 0, 0)
    one.engine.airDrops.send(CRATE, -HALF, 900)
    until(one, () => !lies(one))
    return one
  }
  const said = ({ heard }: Scene): string[] =>
    heard.flatMap(({ kind }) => (kind === 'collected' || kind === 'refused' ? [kind] : []))

  test('WHEN a full pig stacks a crate out of the air THEN it has the rounds, and is told all the same', { tag: '@nodata' }, () => {
    const one = landOn(3)
    // exe: 0x465649..0x465675 the amount added; 0x46577B → 0x46584A — a found slot goes
    // to the test of the count, which a stack does not change: gtext 171 (0x465892) and
    // P_OWW (0x465927), after the weapon's own line.
    expect(amountOf(one.acting.carrying, HELD)).toBe(3 + ROUNDS)
    expect(said(one)).toEqual(['collected', 'refused'])

    const unlimited = landOn(UNLIMITED)
    expect(amountOf(unlimited.acting.carrying, HELD)).toBe(UNLIMITED)
    expect(said(unlimited)).toEqual(['collected', 'refused'])
  })

  test('WHEN no slot takes it THEN it is told that alone, and the crate is gone', { tag: '@nodata' }, () => {
    const one = landOn(null)
    // exe: 0x465787 → 0x46584A.
    expect(said(one)).toEqual(['refused'])
    expect(one.acting.carrying).toHaveLength(MAX_SLOTS)
  })

  test('WHEN the crate fills the fifteenth slot THEN nothing is said of toys', { tag: '@nodata' }, () => {
    const one = landOn(null, MAX_SLOTS - 1)
    // exe: 0x465845 → 0x4659D9 — a new slot leaves past the test.
    expect(one.acting.carrying).toHaveLength(MAX_SLOTS)
    expect(said(one)).toEqual(['collected'])
  })
})

test.describe('R2: a crate on the move against a parked vehicle', () => {
  /** How each comes at the TANK in the middle of the map. */
  const WAYS = {
    'under its canopy': (one: Scene): void => one.engine.airDrops.send(CRATE, -HALF, 1500),
    'thrown by a blast': (one: Scene): void => one.engine.wokenCrates.push(CRATE, { vx: 60, vy: -60, vz: 0 }),
    'let fall by a downed airship': (one: Scene): void => {
      one.engine.scenery.lose(CRATE)
      one.engine.wokenCrates.drop(one.engine.scenery.fallFrom(HELD, 1, { x: 0, y: -2000, z: 0 }))
    }
  }
  const meets = (way: keyof typeof WAYS, aboard: (one: Scene) => void): Scene => {
    const one = field([tank, weaponCrate(way === 'thrown by a blast' ? -900 : 0)])
    aboard(one)
    WAYS[way](one)
    until(one, () => one.engine.scenery.remaining().length === 0 && one.engine.wokenCrates.awake() === 0)
    return one
  }

  for (const way of ['under its canopy', 'thrown by a blast', 'let fall by a downed airship'] as const) {
    test(`WHEN one ${way} touches it and the acting pig is not aboard THEN the crate blows up`, { tag: '@nodata' }, () => {
      for (const aboard of [() => {}, (one: Scene) => seat(one, one.other)]) {
        const one = meets(way, aboard)
        // exe: 0x4666C7 under its parachute, 0x466821 → 0x46682F after it; 0x57, range
        // 0x400, force 0x640 (0x4653A0..0x4653B7).
        expect(count(one, 'crateBurst')).toBe(1)
        expect(count(one, 'collected')).toBe(0)
        const blast = one.heard.find((event) => event.kind === 'blasted')
        if (blast?.kind !== 'blasted') throw new Error('no blast')
        expect(blast).toMatchObject({ effect: 0x57, radius: 0x400, force: 0x640 })
        // …against the hull, over the ground: its box is 384 high.
        expect(Math.abs(blast.at.x)).toBeLessThan(700)
        expect(blast.at.y).toBeLessThan(-HALF)
      }
    })

    test(`WHEN one ${way} touches it with the acting pig aboard THEN it is the pig's`, { tag: '@nodata' }, () => {
      const one = meets(way, (scene) => seat(scene, scene.acting))
      // exe: 0x4666BE, 0x4668AD → 0x465420, the acting pig.
      expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'collected', pig: one.acting.id }))
      expect(count(one, 'crateBurst')).toBe(0)
    })
  }

  test('WHEN that pig\'s kit is full THEN one under its canopy is handed over, and any other blows up', { tag: '@nodata' }, () => {
    const inside = (scene: Scene): void => {
      seat(scene, scene.acting)
      fill(scene.acting, 3)
    }
    // exe: 0x4666BE — no count of the slots before the hand-over.
    const hung = meets('under its canopy', inside)
    expect(amountOf(hung.acting.carrying, HELD)).toBe(3 + ROUNDS)
    expect(count(hung, 'crateBurst')).toBe(0)
    for (const way of ['thrown by a blast', 'let fall by a downed airship'] as const) {
      const one = meets(way, inside)
      // exe: 0x466851..0x466888 — the blast, one of a skill it holds included.
      expect(amountOf(one.acting.carrying, HELD), way).toBe(3)
      expect(count(one, 'crateBurst'), way).toBe(1)
      expect(count(one, 'refused'), way).toBe(0)
    }
  })

  test('a drum thrown against it goes up, whoever is aboard', { tag: '@nodata' }, () => {
    const one = field([tank, pickup('DRUM', 393, null, -900)])
    seat(one, one.acting)
    one.engine.wokenCrates.push(CRATE, { vx: 60, vy: -60, vz: 0 })
    until(one, () => count(one, 'crateBurst') > 0)
    // exe: 0x4667DB..0x4667ED → 0x46691B, the TNT's row (0x4652D1).
    expect(one.heard.find((event) => event.kind === 'blasted')).toMatchObject({ effect: 0x59 })
  })

  test('UNCHANGED: a building is no vehicle, and a crate thrown at it only comes off it', { tag: '@nodata' }, () => {
    const pillbox = record(TANK, 0, 256, 0, { name: 'PILLBOX', flags: PLACED, box: { x: 640, y: 512, z: 640 } }, 255)
    const one = field([pillbox, weaponCrate(-900)])
    expect(one.engine.indoors.all().map(({ mount }) => mount)).toEqual(['building'])
    one.engine.wokenCrates.push(CRATE, { vx: 60, vy: -60, vz: 0 })
    until(one, () => one.engine.wokenCrates.awake() === 0)
    // exe: 0x46679E — neither a pig nor a vehicle: nothing.
    expect(count(one, 'crateBurst')).toBe(0)
    expect(lies(one)).toBe(true)
  })

  test('the ambient airship in the air is a vehicle too, with nobody aboard', { tag: '@nodata' }, () => {
    const one = field([])
    const { scenery } = one.engine
    const AIRSHIP = -99
    scenery.obstacles.add({ id: AIRSHIP, x: 0, z: 0, top: -2000, bottom: -1800, halfX: 200, halfZ: 200, turn: 0, sloped: false })
    const world = (airship: number | null) =>
      crateWorldOf({
        scenery,
        airDrops: one.engine.airDrops,
        ground: { height: flat, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => 0 },
        isWater: () => false,
        pigs: () => [],
        everyone: () => [],
        mounts: () => one.engine.indoors.all(),
        airship: () => airship,
        metVehicle: () => true,
        loose: () => [],
        computer: () => false,
        blow: () => {},
        tossed: () => false,
        medals: () => ({ spin: () => {} }),
        rand: () => 0
      }).solids({ x: 0, y: -1900, z: 0 }, 300)
    // exe: 0x4667FC asks for the body type 0x1358 alone, which the vehicle constructor
    // gives an airship as well (objects/airship.md).
    expect(world(AIRSHIP).map(({ vehicle }) => vehicle)).toEqual([AIRSHIP])
    expect(world(null).map(({ vehicle }) => vehicle)).toEqual([null])
    // exe: 0x49A680 — nobody is on its list.
    expect(one.engine.indoors.aboard(AIRSHIP)).toEqual([])
  })
})
