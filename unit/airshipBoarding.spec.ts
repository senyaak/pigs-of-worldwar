// PHASE 002 (domain) — A PIG BOARDS THE SKILLS' AIRSHIP (#819): the door scan
// offers an airship in the air as it offers a tank, the pig that climbs to one
// hangs where it was and drops when it leaves, and the battle's own is out of
// reach (lib/game/flyingMounts.ts, lib/game/indoors.ts).
//
// `[exe]`, the disasm repo: `objects/airship-boarding.md` (the scan
// 0x46C680..0x46C8EB, the IN arm 0x469F21, the finish 0x49A190), and
// `objects/door-scan.md`. The scan's own rules on an airship, pure; then a whole
// headless engine, the key pressed the way the input layer presses it.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { Cargo, GONE_PAST, STRIKE_HEIGHT } from '../src/lib/game/airship'
import type { AirshipView } from '../src/lib/game/airships'
import { sendAmbient } from '../src/lib/game/ambientAirship'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { SCAN_RANGE } from '../src/lib/game/doorScan'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { createFlyingMounts } from '../src/lib/game/flyingMounts'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig, isDead, kill } from '../src/lib/game/health'
import { createIndoors } from '../src/lib/game/indoors'
import type { Indoors } from '../src/lib/game/indoors'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const DEGREE = Math.PI / 180
/** This engine's forward is (sin h, cos h): facing −x is −π/2, +x is π/2. */
const FACING_MINUS_X = -Math.PI / 2
const FACING_PLUS_X = Math.PI / 2

/** One pig at (x, −up, z) and one airship at the origin, named `ship`. */
const sky = (
  { x, z = 0, up = 0, heading }: { x: number; z?: number; up?: number; heading: number },
  objects: MapObject[] = []
): { indoors: Indoors; pig: Pig; friend: Pig; ship: AirshipView } => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['boarder', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: Array.from({ length: 3 }, () => ({ x, y: -up, z, heading, body: NO_BODY }))
  })
  const ship: AirshipView = { id: 0, x: 0, y: 0, z: 0, heading: 0 }
  let next = 100
  const flying = createFlyingMounts(() => [ship], () => next++)
  const [pig, friend] = game.players[0].pigs
  return { indoors: createIndoors(objects, () => {}, () => 0, flying.all), pig, friend, ship }
}

const named = ({ indoors, pig }: { indoors: Indoors; pig: Pig }): boolean => indoors.doorScan(pig).vehicle !== null

test.describe('R1 the scan offers the airship as it offers a tank', () => {
  test('WHEN it is 1024 away or more, height included, THEN it is not named', { tag: '@nodata' }, () => {
    // exe: 0x46C69B — the best so far starts at 0x400, and 0x46C7D7..0x46C7E0 —
    // a distance not under it is skipped; 0x44E850 is through all three axes.
    expect(SCAN_RANGE).toBe(1024)
    expect(named(sky({ x: 0, up: -1023, heading: 0 })), '1023 under it').toBe(true)
    expect(named(sky({ x: 0, up: -1024, heading: 0 })), '1024 under it').toBe(false)
    // 800 along and 700 under is 1063 through the air.
    expect(named(sky({ x: 800, up: -700, heading: FACING_MINUS_X }))).toBe(false)
  })

  test('WHEN the pig stands in the 256 square THEN it needs no facing', { tag: '@nodata' }, () => {
    // exe: 0x46C81C..0x46C84A — |dx| and |dz| both under 0x100.
    expect(named(sky({ x: 255, z: 255, up: -700, heading: FACING_PLUS_X }))).toBe(true)
    expect(named(sky({ x: 256, up: -700, heading: FACING_PLUS_X }))).toBe(false)
  })

  test('WHEN it is outside the square THEN it must face the airship within 45°', { tag: '@nodata' }, () => {
    // exe: 0x46C84C..0x46C8AB — under 0x200 of 4096 off the bearing.
    expect(named(sky({ x: 600, up: -700, heading: FACING_MINUS_X + 44 * DEGREE }))).toBe(true)
    expect(named(sky({ x: 600, up: -700, heading: FACING_MINUS_X + 46 * DEGREE }))).toBe(false)
  })

  test('WHEN it has flown on and the pig has not moved THEN the door is still that airship', { tag: '@nodata' }, () => {
    const one = sky({ x: 0, up: -700, heading: 0 })
    expect(named(one)).toBe(true)
    one.ship.x = 9000
    // exe: 0x46D906..0x46D965 — no scan while the pig stands still, and the press
    // takes `[pig+0x310]` as it is (0x492F3D, 0x469F7F..0x469FB4).
    expect(named(one)).toBe(true)
    const door = one.indoors.reachable(one.pig)
    expect(door?.box.x, 'where the airship is now').toBe(9000)
    // …and the pig that turns scans again (0x46AF86), and finds nothing.
    one.pig.heading += 0.1
    expect(named(one)).toBe(false)
    expect(one.indoors.reachable(one.pig)).toBeNull()
  })

  test('WHEN a tank is nearer THEN the door is the tank, and the airship when it is the nearer', { tag: '@nodata' }, () => {
    const tank = (x: number): MapObject =>
      ({ id: 7, name: 'TANK', x, y: 700, z: 0, yaw: 0, box: { x: 512, y: 192, z: 512 }, contents: null }) as unknown as MapObject
    const kindOf = (one: { indoors: Indoors; pig: Pig }): number | undefined => {
      one.indoors.doorScan(one.pig)
      return one.indoors.reachable(one.pig)?.kind
    }
    // exe: 0x46C7E0 — one walk of one list, a nearer vehicle lowering the bar for
    // the rest: kind 3 a TANK, 5 an AIRSHIP1 (vehicle-kinds.md).
    expect(kindOf(sky({ x: 0, up: 600, heading: FACING_PLUS_X }, [tank(200)]))).toBe(3)
    expect(kindOf(sky({ x: 0, up: 300, heading: FACING_PLUS_X }, [tank(200)]))).toBe(5)
  })

  test('WHEN a pig is aboard THEN there is no room for another', { tag: '@nodata' }, () => {
    const one = sky({ x: 0, up: -700, heading: 0 })
    one.indoors.doorScan(one.pig)
    const door = one.indoors.reachable(one.pig)
    if (door === null) throw new Error('no airship offered')
    one.indoors.list(one.pig, door)
    // exe: 0x46C7ED..0x46C802 — the capacity of kind 5 is 1 (vehicle-kinds.md).
    expect(one.indoors.doorScan(one.friend).vehicle).toBeNull()
  })
})

test('R3 WHEN a pig stands under the battle\'s own airship THEN it is out of the 1024, and by nothing but its height', { tag: '@nodata' }, () => {
  const ceiling = -500
  const own = sendAmbient(ceiling, () => 0)
  // exe: 0x4706C5..0x4706CF — the ceiling + 0x1200 (Y-down).
  expect(own.y).toBe(ceiling - 0x1200)
  // The highest a pig stands on a shipped map is 1752 over the ceiling
  // (`objects/airship-boarding.md` § Standing, TWIN's TREEP).
  const under = (over: number): boolean => {
    const one = sky({ x: own.x, z: own.z, up: over - ceiling, heading: 0 })
    Object.assign(one.ship, { id: -1, x: own.x, y: own.y, z: own.z })
    return named(one)
  }
  expect(under(0), 'on the highest ground').toBe(false)
  expect(under(1752), 'on the highest top').toBe(false)
  // 0x1200 less the 1024 is where it would begin: no rule about the airship keeps
  // it shut (0x46C742 skips kind 6 alone).
  expect(under(0x1200 - 1024), 'exactly 1024 under').toBe(false)
  expect(under(0x1200 - 1023), '1023 under').toBe(true)
})

/** Every clip this long, and not a frame of it moving a bone. */
const CLIP_FRAMES = 20
/** …or this long, so that a climb outlasts the 25 frames a wall throws a pig
 * out after (0x46D8A9). */
const LONG_CLIP = 60
const clipsOf = (frames: number): ClipFrames[] =>
  Array.from({ length: 100 }, () => ({ frameCount: frames, rotations: new Float32Array(frames * 15 * 3) }))

/** How high the perch's top is over the map's highest ground, 0: the airship
 * passes STRIKE_HEIGHT over it, so 848 over the pig on it. */
const TOP = 1200
const PERCH = {
  id: 1,
  name: 'PERCH',
  x: 0,
  y: TOP / 2,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 1024, y: TOP, z: 1024 },
  contents: null,
  fields: []
} as unknown as MapObject

interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean, limit?: number) => void
}

/** @param tile the ground's tiles, open ground by default.
 * @param clipFrames how long every clip is. */
const scene = (tile?: Parameters<typeof terrain>[1], clipFrames = CLIP_FRAMES): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 0, y: -TOP, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY },
      { x: -9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const acting = game.currentPig
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
      terrainArt: [],
      objects: [PERCH],
      clips: clipsOf(clipFrames),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tile),
    computer: () => false,
    // No ambient airship in a network game (0x4916A3): the strike's alone.
    networkGame: true
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = 4000): void => {
    for (let k = 0; k < limit && !done(); k++) step()
    expect(done(), what).toBe(true)
  }
  // Stood on the perch: a level opens with every pig on the ground under it.
  acting.position = { x: 0, y: -TOP, z: 0 }
  engine.battle.focus(acting)
  step(2)
  expect(acting.position.y, 'on its perch').toBe(-TOP)
  return { game, engine, acting, heard, emit: bus.emit, step, until }
}

/** A CLUSTER AIR STRIKE called on the perch. */
const bomber = ({ engine }: Scene): void => engine.airships.launch({ x: 0, y: 0, z: 0 }, 0, Cargo.FireBombs)

/** How far past the perch the airlift lets its pig go. */
const LET_GO = 7000
/** A SPECIAL OPS airship with the friend aboard, on the same line: no blast of
 * its own, so no beat after a blow holds the acting pig's step. */
const airlift = ({ game, engine }: Scene): void =>
  engine.airships.airlift({ x: 0, y: 0, z: LET_GO }, 0, game.players[0].pigs[1])

/** The airship in the air, sent over the perch along +z, up to where it is this
 * far past it. */
const passing = (one: Scene, past: number, send: (one: Scene) => void = bomber): AirshipView => {
  send(one)
  one.until('it passes over', () => {
    const [ship] = one.engine.airships.all()
    return Math.max(Math.abs(ship.x), Math.abs(ship.z)) <= 256
  })
  // The pig turns under it, which is what runs its scan (0x46AF86).
  one.engine.battle.setIntent(0, 1, false)
  one.step(2)
  one.engine.battle.setIntent(0, 0, false)
  one.step()
  one.until('…and on', () => {
    const [ship] = one.engine.airships.all()
    return Math.max(Math.abs(ship.x), Math.abs(ship.z)) >= past
  })
  return one.engine.airships.all()[0]
}

const press = ({ engine }: Scene): void => engine.battle.action(ActionPress.DoorOrPutAway)

/** Boarded and hanging, the airship pressed at when it was `past` the perch. */
const hanging = (one: Scene, past = 3000, send: (one: Scene) => void = bomber): AirshipView => {
  const at = passing(one, past, send)
  press(one)
  one.until('in', () => one.engine.indoors.inside(one.acting) !== null, 400)
  return at
}

const sheltered = ({ engine, acting }: Scene): boolean =>
  engine.snapshot().pigs.some((shot) => shot.id === acting.id && shot.sheltered)

test('R1, R2 WHEN the door is pressed with the airship 3000 past THEN the pig climbs to where it was at the press and is not taken on', { tag: '@nodata' }, () => {
  const one = scene()
  const at = hanging(one)
  const { engine, acting } = one
  // exe: 0x469FDE..0x46A0E3 — each axis a seventeenth of the way to the hull's
  // body at the press, added eighteen times (`objects/getting-inside.md`).
  const past = 18 / 17
  expect(acting.position.x).toBeCloseTo(at.x * past, 0)
  expect(acting.position.z).toBeCloseTo(at.z * past, 0)
  expect(acting.position.y).toBeCloseTo(-TOP + (-STRIKE_HEIGHT + TOP) * past, 0)
  // exe: 0x47CAB0 — not drawn, and 0x47CABC — out of the physics.
  expect(sheltered(one)).toBe(true)
  const hung = { ...acting.position }
  one.step(60)
  const [ship] = engine.airships.all()
  expect(Math.max(Math.abs(ship.x), Math.abs(ship.z)), 'the airship flew on').toBeGreaterThan(5000)
  // exe: 0x49A490 seats a vehicle's pigs, and its one caller is the ground drive
  // (0x49DF50): a flying airship seats nobody.
  expect(acting.position).toEqual(hung)
  expect(engine.indoors.seatedAt(acting)).toEqual(hung)
})

test('R2 WHEN it hangs THEN the walk and turn keys move neither it nor the airship, and it has no rounds', { tag: '@nodata' }, () => {
  const one = scene()
  hanging(one)
  const { engine, acting } = one
  // The strike was sent in this very turn, and its bombs hold the keys.
  one.until('the bombs are over', () => engine.grenades.thrown() === 0)
  expect(engine.airships.all(), 'the airship is still up').toHaveLength(1)
  const still = { ...acting.position, heading: acting.heading }
  engine.battle.setIntent(1, 1, true)
  one.step(30)
  // exe: 0x49A81E..0x49A826 — a flyer's update is its flight, which reads no
  // request of its pig's; 0x499AF9..0x499C27 — kind 5 has no magazine.
  expect({ ...acting.position, heading: acting.heading }).toEqual(still)
  expect(engine.airships.all()[0].x).toBeCloseTo(0, 0)
  expect(engine.indoors.inside(acting)?.magazine).toEqual([])
  // …and no drive is asked of it: the hull's motion register stays down.
  expect(engine.indoors.inside(acting)?.motorKeys.size).toBe(0)
})

/** Where the scene draws the acting pig, and what the camera looks at. */
const drawnAt = ({ engine }: Scene): { x: number; y: number; z: number } => {
  const { x, y, z } = engine.battle.view().loco
  return { x, y, z }
}

test('R2 WHEN it hangs and no beat after a blow runs THEN what the camera follows hangs with it, over rock too', { tag: '@nodata' }, () => {
  // Rock under the place it hangs at, and nowhere a pig stands.
  const one = scene((x, z) => (Math.abs(x) < 1500 && Math.abs(z) > 1500 && Math.abs(z) < 5000 ? { type: 0x80, slip: 0 } : {}))
  hanging(one, 3000, airlift)
  const { game, engine, acting } = one
  const hung = { ...acting.position }
  expect(hung.y, 'high over the ground').toBeLessThan(-TOP)
  engine.battle.setIntent(1, 1, true)
  for (let k = 0; k < 120; k++) {
    one.step()
    expect(game.currentPig, 'still its turn').toBe(acting)
    expect(engine.battle.view().aftermath, 'no blow').toBeNull()
    // exe: 0x4A2311..0x4A236B — the camera reads its subject's own body, which
    // hangs where the climb ended (0x47CABC).
    expect(drawnAt(one), `step ${k}`).toEqual(hung)
    // exe: 0x46D755..0x46D758 — a pig in state 3 skips its ground update, the
    // wedge count's one home: no throw off the rock below.
    expect(engine.battle.aloft(acting), `step ${k}`).toBe(false)
  }
  expect(engine.battle.view().loco.wedgedFrames).toBe(0)
  engine.battle.setIntent(0, 0, false)
  // …and it goes on from there when the airship is finished: 127 at the most
  // (0x46A66F..0x46A783).
  one.until('put out', () => engine.battle.aloft(acting))
  expect(Math.abs(drawnAt(one).y - hung.y), 'from where it hung').toBeLessThanOrEqual(200)
  // Coming down is not asked here: it falls to the rock, whose wall throw tosses it
  // on for as many hops as the battle's rolls say (0x46D8A9).
})

for (const [name, under] of [
  ['water', { type: TILE_WATER | 4 }],
  ['rock', { type: 0x80, slip: 0 }]
] as const) {
  test(`R1, R2 WHEN it climbs over ${name} THEN the climb takes it all the way to where the airship was`, { tag: '@nodata' }, () => {
    const one = scene((x, z) => (Math.abs(x) < 1500 && Math.abs(z) > 1500 && Math.abs(z) < 5000 ? under : {}), LONG_CLIP)
    const at = passing(one, 3000, airlift)
    const { engine, acting } = one
    press(one)
    one.step()
    expect(engine.battle.climbingIn(acting)).toBe(true)
    let steps = 0
    for (; engine.battle.climbingIn(acting) && steps < 400; steps++) {
      // exe: 0x46A0ED — out of the physics from the press, and 0x46FE18 — its
      // wedge count is not run while the climb is: nothing under it reaches it.
      expect(engine.battle.view().loco.swimming, `step ${steps}`).toBe(false)
      expect(engine.battle.view().loco.wedgedFrames, `step ${steps}`).toBe(0)
      expect(engine.battle.aloft(acting), `step ${steps}`).toBe(false)
      one.step()
    }
    // The clip played out, every frame of it, and was not cut by a stroke or a
    // tumble (0x47CAA7, the clip's end).
    expect(steps * STEP_SECONDS).toBeGreaterThan((LONG_CLIP - 2) * FRAME_SECONDS)
    expect(engine.indoors.inside(acting)?.kind).toBe(5)
    // exe: 0x469FDE..0x46A0E3 — eighteen seventeenths of the way.
    expect(acting.position.z).toBeCloseTo((at.z * 18) / 17, 0)
  })
}

test('R2 WHEN its own turn starts while it hangs THEN what the camera follows is still where it hangs', { tag: '@nodata' }, () => {
  const one = scene()
  hanging(one, 3000, airlift)
  const { engine, acting } = one
  const hung = { ...acting.position }
  // exe: 0x4A2311..0x4A236B — the body again, whoever's turn begins.
  engine.battle.focus(acting)
  expect(drawnAt(one), 'as the turn starts').toEqual(hung)
  one.step(30)
  expect(drawnAt(one)).toEqual(hung)
  expect(acting.position).toEqual(hung)
})

test('R2 WHEN the airship leaves the map THEN the pig is put out beside where it hangs, and falls', { tag: '@nodata' }, () => {
  const one = scene()
  hanging(one)
  const { engine, acting, heard } = one
  const hung = { ...acting.position }
  const health = acting.health
  const before = heard.length
  one.until('put out', () => heard.some((event) => event.kind === 'flung' && event.pig === acting.id))
  // Nothing met it while it hung: out of the physics, it neither falls nor lands.
  const met = heard.slice(before).filter((event) => 'pig' in event && event.pig === acting.id).map((event) => event.kind)
  expect(met).toEqual(['flung'])
  expect(acting.health).toBe(health)
  // exe: 0x49CC9E..0x49CD2B — finished past ±31230, whose finish 0x49A190 puts
  // out every pig on its list (0x49A1CE).
  expect(GONE_PAST).toBe(31230)
  expect(engine.airships.all()).toHaveLength(0)
  expect(engine.indoors.inside(acting)).toBeNull()
  expect(sheltered(one), 'drawn again').toBe(false)
  // exe: 0x46A5B0 — 64..127 toward the map's middle, within 45° of it, and
  // 64..127 up (0x46A66F..0x46A783), from where the pig hangs.
  const moved = Math.hypot(acting.position.x - hung.x, acting.position.z - hung.z)
  expect(moved).toBeGreaterThanOrEqual(63)
  expect(moved).toBeLessThanOrEqual(128)
  expect(Math.hypot(acting.position.x, acting.position.z)).toBeLessThan(Math.hypot(hung.x, hung.z))
  expect(hung.y - acting.position.y).toBeGreaterThan(30)
  expect(hung.y - acting.position.y).toBeLessThanOrEqual(127)
  // exe: 0x46A7A3, 0x46A7AF — woken and back in the physics: it falls.
  expect(engine.battle.aloft(acting)).toBe(true)
  one.until('down', () => !engine.battle.aloft(acting))
  expect(acting.position.y, 'on the ground').toBeCloseTo(0, 0)
  // …and its scan names nothing (0x49A1A0..0x49A1A8).
  expect(engine.indoors.reachable(acting)).toBeNull()
})

test('R2 WHEN the turn is passed while it hangs THEN it hangs through the handover, and drops on the next pig\'s turn', { tag: '@nodata' }, () => {
  const one = scene()
  hanging(one, 1500)
  const { game, engine, acting, heard } = one
  const hung = { ...acting.position }
  // exe: 0x468CA0 with no cells — its menu is SKIP TURN and its own 57..59
  // (skills/menu.md), and the turn's end asks nothing of a mount.
  acting.holding = SKILL.SKIP_TURN
  one.step()
  engine.battle.setFiring(true, true)
  one.step(2)
  engine.battle.setFiring(false, false)
  // The beat at the turn's end is not this spec's: cut, as a spec may.
  one.step(5)
  engine.battle.cutTurnBeat()
  one.until('the next pig is in hand', () => game.currentPig !== acting)
  expect(engine.airships.all(), 'the airship is still over the map').toHaveLength(1)
  expect(acting.position).toEqual(hung)
  expect(sheltered(one)).toBe(true)
  // exe: 0x49A1BF..0x49A1D7 — the finish walks its own list, whoever's turn it is.
  one.until('put out', () => heard.some((event) => event.kind === 'flung' && event.pig === acting.id))
  expect(sheltered(one)).toBe(false)
  one.until('down', () => !engine.battle.aloft(acting))
  expect(acting.position.y).toBeCloseTo(0, 0)
})

test('R2 WHEN the airship leaves in the middle of the climb THEN the climb is cut and the pig drops', { tag: '@nodata' }, () => {
  const one = scene()
  passing(one, 28000)
  one.until('about to leave', () => {
    const [ship] = one.engine.airships.all()
    return Math.max(Math.abs(ship.x), Math.abs(ship.z)) > GONE_PAST - 1200
  })
  const { engine, acting } = one
  // Another pig may have the turn by now; the press is the acting pig's.
  if (one.game.currentPig !== acting) throw new Error('the turn moved on')
  press(one)
  one.step(3)
  expect(engine.battle.climbingIn(acting), 'climbing').toBe(true)
  one.until('gone', () => engine.airships.all().length === 0, 60)
  // exe: 0x46A5B0 clears `[pig+0x2FC]`, the climb's own byte, and `[pig+0x170]`.
  expect(engine.battle.climbingIn(acting)).toBe(false)
  one.until('down', () => !engine.battle.aloft(acting))
  one.step(120)
  expect(engine.indoors.inside(acting)).toBeNull()
})

test('#845 R1 WHEN the airship leaves with a dead pig still on its list THEN that pig gets up', { tag: '@nodata' }, () => {
  const one = scene()
  passing(one, 3000, airlift)
  const { engine, acting, emit, heard } = one
  press(one)
  one.step(3)
  // exe: objects/climb-hit.md — the hurt cuts the climb and calls no remover
  // (0x467BAA..0x467BD1): it drops where it is, still on the airship's list.
  hurtPig(acting, 1, false, emit)
  expect(engine.battle.climbingIn(acting)).toBe(false)
  expect(engine.indoors.inside(acting)).toBeNull()
  one.until('down', () => !engine.battle.aloft(acting))
  kill(acting, emit)
  engine.corpses.mark(acting)
  one.until('gone', () => acting.gone)
  expect(engine.airships.all(), 'the airship is still up').toHaveLength(1)
  const lay = { ...acting.position }
  one.until('the airship has left', () => engine.airships.all().length === 0)
  // exe: 0x49CC9E..0x49CD2B → 0x49A190 → 0x49A1CE — an airship's finish is any
  // vehicle's, and 0x46A5B0 reads no state (objects/dead-pig-put-out.md).
  expect(isDead(acting)).toBe(false)
  expect(acting.gone).toBe(false)
  expect(acting.health).toBe(0)
  expect(heard.some((event) => event.kind === 'stoodUp' && event.pig === acting.id)).toBe(true)
  // From where it lay (0x46A6F7..0x46A783).
  const moved = Math.hypot(acting.position.x - lay.x, acting.position.z - lay.z)
  expect(moved).toBeGreaterThanOrEqual(63)
  expect(moved).toBeLessThanOrEqual(128)
})

test('WHEN the door is pressed again THEN the pig comes out over where it hangs, at the airship\'s height now, and can board again', { tag: '@nodata' }, () => {
  const one = scene()
  hanging(one)
  const { engine, acting } = one
  const hung = { ...acting.position }
  const [ship] = engine.airships.all()
  one.step(5)
  press(one)
  one.step(2)
  // exe: 0x469C7B — the arm writes the body's height from the hull's and no
  // more, so x and z are still where it hangs.
  expect(engine.indoors.inside(acting)).toBeNull()
  expect(Math.hypot(acting.position.x - hung.x, acting.position.z - hung.z)).toBeLessThan(200)
  expect(Math.hypot(ship.x - acting.position.x, ship.z - acting.position.z)).toBeGreaterThan(200)
  one.until('down', () => engine.battle.situation().locked === false, 400)
  // exe: 0x469C87..0x469CA0 — 1024 off along the hull's own angle NEGATED and
  // less a quarter, (−0x400 − yaw) & 0xFFF, glided a seventeenth past, and
  // 0x47C94D — stood on the ground.
  const off = Math.hypot(acting.position.x - hung.x, acting.position.z - hung.z)
  expect(off).toBeCloseTo((1024 * 18) / 17, 0)
  expect(acting.position.y).toBeCloseTo(0, 6)
  // exe: 0x46D906..0x46D965 — the glide runs no scan, so `[pig+0x310]` is still
  // the airship's and the door still works on it.
  expect(engine.indoors.reachable(acting)?.kind).toBe(5)
})
