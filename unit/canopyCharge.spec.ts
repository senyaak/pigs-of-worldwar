// A pig under a canopy meets a PROJECTILE and a HIDE decoy like any other body —
// senyaak/pigs-of-worldwar#1319.
//
// `[exe]` `parachute/object-landing.md` § The gate, 0x479AD0: a still body's top
// is a landing (0x4717D0), its side or anything on the awake list takes the
// canopy (0x47788A..0x477893). Which projectiles are off that list:
// `weapons/laid-charge-rest.md` (0x4A9E50 at 0x437FAE); that the pairing asks
// nothing of a body's type: `movement/pairing.md`. Where a decoy stands:
// `weapons/espionage.md`, 0x47D31B..0x47D3A6.
//
// The bodies by themselves first, then a headless engine on flat ground at 0,
// for what it lists under the canopies of the opening drop.

import { test, expect } from '@playwright/test'

import { fromExeSpeed } from '../src/lib/game/ballistics'
import { CanopyBodyKind, CanopyTouch, topOf, touchOf } from '../src/lib/game/canopyContact'
import type { CanopyBody } from '../src/lib/game/canopyContact'
import { BUILT_SIDES } from '../src/lib/game/breakableBox'
import { decoyBox } from '../src/lib/game/decoyBox'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET } from '../src/lib/game/grenade'
import type { Decoy } from '../src/lib/game/hide'
import { ANIM } from '../src/lib/game/locomotion'
import { DropLift } from '../src/lib/game/parachute'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf, boxBodyOf } from '../src/lib/game/projectileBody'
import { SKILL } from '../src/lib/game/skills'
import { TrippedBy } from '../src/lib/game/trippedMine'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import { bodiesOf } from './canopyFixture'
import { terrain, terrainBlocks } from './fixture'
import { restMine } from './mineWorld'

const AT = { x: 1000, z: 1000 }
/** The guns' own ids that lib/game/skills.ts names nowhere. */
const PISTOL = 6
const FLAME = 14
const ROCKET = 15
/** Half a pig's box across (exe: movement/collision-box.md, 0x466F19). */
const PIG_SIDE = 80

/** The one body of the list, as the engine makes it. */
const listed = (on: Parameters<typeof bodiesOf>[0]): CanopyBody => {
  const [body, ...rest] = bodiesOf(on)({} as Pig, AT.x, AT.z)
  expect(rest).toEqual([])
  if (body === undefined) throw new Error('the canopy is offered no body')
  return body
}

/** The pig straight down onto the middle of it, 20 into its top. */
const downOnto = (body: CanopyBody): CanopyTouch | null => {
  const top = topOf(body, { ...AT, y: 0 })
  return touchOf(body, { ...AT, y: top + 20 })
}

/** The pig drifted in from its −x side with its feet at 0, 5 into it. */
const against = (body: CanopyBody, halfX: number): CanopyTouch | null => {
  const x = AT.x - halfX - PIG_SIDE
  return touchOf(body, { x: x + 5, y: 0, z: AT.z })
}

/** The kinds that are stilled where they lie, and their boxes' sides across and
 * up (exe: weapons/fire/collider-by-kind.md; the mines 0x432226). */
const CHARGES = [
  { what: 'a mine', kind: 38, across: 64, tall: 64 },
  { what: 'an anti-personnel mine', kind: 39, across: 64, tall: 64 },
  { what: 'SUPER TNT', kind: 52, across: 64, tall: 192 },
  { what: 'TNT', kind: 53, across: 64, tall: 128 }
] as const

for (const { what, kind, across, tall } of CHARGES) {
  test(`R1 R2 ${what} at rest: its top is a landing, its side loses the canopy`, { tag: '@nodata' }, () => {
    const body = boxBodyOf(kind, { ...AT, y: -tall / 2 }, UNTURNED)
    const still = listed({ projectiles: [{ moving: false, body }] })
    expect(topOf(still, { ...AT, y: 0 })).toBe(-tall)
    // exe: 0x479AD0 passes it, 0x4717D0.
    expect(downOnto(still)).toBe(CanopyTouch.Landed)
    // exe: 0x479B04..0x479B1D — a side does not look up; 0x47788A..0x477893.
    expect(against(still, across / 2)).toBe(CanopyTouch.Lost)
    // exe: 0x479AD4..0x479B01 — the same one thrown by a blast is awake.
    expect(downOnto(listed({ projectiles: [{ moving: true, body }] }))).toBe(CanopyTouch.Lost)
  })
}

test('R2 a projectile on the awake list loses the canopy whatever its shape, and from above too', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — the null point of a gun's round
  // (0x432243), the GRENADE's sphere of 64 (kind 24, 0x4322AE), the guided
  // missile's box of 64 (0x43225C), the SUPER AIRBURST's of 64 × 256 × 64
  // (kind 1, 0x43228A).
  for (const [kind, shape] of [[12, 'point'], [24, 'sphere'], [34, 'box'], [1, 'box']] as const) {
    const collider = bodyOf(kind, { ...AT, y: -100 }, UNTURNED)
    expect(collider).toHaveProperty(shape)
    const body = listed({ projectiles: [{ moving: true, body: collider }] })
    expect(downOnto(body), `kind ${kind}`).toBe(CanopyTouch.Lost)
    // …and one it does not reach is no touch.
    expect(touchOf(body, { ...AT, y: -550 }), `kind ${kind}`).toBeNull()
  }
})

const decoyOf = (model: string, heading = 0, y = 0): Decoy => ({
  id: 9,
  pig: 3,
  model,
  ...AT,
  y,
  yaw: heading,
  health: 20,
  healBack: false
})

test('R3 a decoy: its top is landed on, its side loses the canopy, whatever it passes for', { tag: '@nodata' }, () => {
  // exe: weapons/espionage.md § Where the decoy stands — twice the half-height
  // over the pig's soles, 96 for a CRATE4, 160 for BUSH1, 352 for TREEG.
  for (const [model, half] of [['CRATE4', 96], ['BUSH1', 160], ['TREEG', 352]] as const) {
    const body = listed({ decoys: [decoyOf(model, 0, -40)] })
    // A prop like any other (0x48D063), not a pickup: its side takes the canopy.
    expect(body).toMatchObject({ kind: CanopyBodyKind.Object, moving: false, pickup: false })
    expect(topOf(body, { ...AT, y: 0 })).toBe(-40 - 2 * half)
    expect(downOnto(body)).toBe(CanopyTouch.Landed)
    const sides = BUILT_SIDES.get(model)
    if (sides === undefined) throw new Error(model)
    expect(against(body, sides[0] / 2)).toBe(CanopyTouch.Lost)
  }
})

test('R3 its box is turned with the pig: a CRATE4 lies its long side along the way the pig faced', { tag: '@nodata' }, () => {
  // exe: 0x47D2CC, 0x47D2D8 hands the constructor the pig's yaw, which turns the
  // body by it less 0x400 (0x48D51F..0x48D54C). Facing +z, this engine's heading
  // 0, is the exe's yaw 0x400: no turn, the 0xC0 side along x (0x48D307;
  // objects/breakable-box.md: the x is pushed first), 96 out, and at 128 there is nothing.
  expect(decoyBox(decoyOf('CRATE4')).turn).toBeCloseTo(0, 6)
  const straight = listed({ decoys: [decoyOf('CRATE4', 0)] })
  expect(against(straight, 128)).toBeNull()
  expect(against(straight, 96)).toBe(CanopyTouch.Lost)
  // Facing +x: the 0x100 side along x.
  const turned = listed({ decoys: [decoyOf('CRATE4', Math.PI / 2)] })
  expect(against(turned, 128)).toBe(CanopyTouch.Lost)
  // An eighth the other way: the exe's yaw goes against this engine's heading.
  expect(decoyBox(decoyOf('CRATE4', -Math.PI / 4)).turn).toBeCloseTo(Math.PI / 4, 6)
})

interface Rig {
  engine: Engine
  /** The pig that drops. */
  pig: Pig
  /** …and one of the other side, standing well off. */
  other: Pig
  heard: BattleEvent[]
  /** Where a muzzle is, for a missile let go of. */
  hand: Point
}

/** A headless battle, its opening drop about to start: one pig over `at`, every
 * tile of the ground of `type`. */
const rig = ({ other = { x: 9000, z: 9000 }, at = AT, type = 0 } = {}): Rig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }],
    spawns: [{ ...at, drop: DropLift.Pass }, other]
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const hand: Point = { x: 0, y: 0, z: 0 }
  const flat = (): number => 0
  const tile = (): { type: number } => ({ type })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: true
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(flat, tile),
    pose: { boneToWorld: () => ({ ...hand }) }
  })
  const [a, b] = game.players.flatMap((player) => player.pigs)
  return { engine, pig: a, other: b, heard, hand }
}

const stepUntil = ({ engine }: Rig, done: () => boolean): void => {
  for (let step = 0; step < 60 * 60 && !done(); step++) engine.update(STEP_SECONDS)
  expect(done()).toBe(true)
}

/** Down to where the pig's feet are at most `up` over the ground. */
const downTo = (one: Rig, up: number): void => stepUntil(one, () => one.pig.position.y >= -up)

const cut = ({ heard, pig }: Rig): boolean => heard.some((event) => event.kind === 'dropCut' && event.pig === pig.id)
/** What its canopy ended in: a landing, or the throw (0x470C70). */
const ending = (one: Rig): { landed: boolean; thrown: boolean } => {
  stepUntil(one, () => cut(one))
  return {
    landed: one.heard.some((event) => event.kind === 'dropLanded' && event.pig === one.pig.id),
    thrown: one.heard.some((event) => event.kind === 'flung' && event.pig === one.pig.id)
  }
}

test('R1 WHEN it comes down on a laid mine THEN it stands on it, and the mine neither goes off nor hurts it', { tag: '@nodata' }, () => {
  const one = rig()
  const health = one.pig.health
  restMine(one.engine.mines, { ...AT, y: 0 })
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: 0x432226 — a box of 64 on the ground; the lift has nothing to clear.
  expect(one.pig.position).toEqual({ ...AT, y: -64 })
  // exe: 0x4384DF — the mine is only stilled again; 0x478735..0x478756 — the
  // pig's side turns a mine away.
  expect(one.engine.mines.laid()).toHaveLength(1)
  expect(one.engine.mines.live()).toBe(0)
  expect(one.pig.health).toBe(health)
})

test('R1 WHEN it comes down on TNT that lies with its fuse running THEN it stands on it', { tag: '@nodata' }, () => {
  const one = rig()
  downTo(one, 600)
  expect(one.engine.grenades.drop(SKILL.TNT, { ...AT, y: 0 }, 0, 0, 0)).not.toBeNull()
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: weapons/laid-charge-rest.md — kind 53's box is 128 tall.
  expect(one.pig.position).toEqual({ ...AT, y: -128 })
  expect(one.engine.grenades.all()).toHaveLength(1)
})

test('R1 WHEN it comes down on a mine that lies set off THEN it stands on it until it bursts', { tag: '@nodata' }, () => {
  const one = rig()
  restMine(one.engine.mines, { ...AT, y: 0 })
  downTo(one, 300)
  // The pig is over it, so it is refused its tile and runs its fuse there
  // (exe: weapons/tripped-mine.md, off the awake list since it was laid).
  one.engine.mines.bedAll()
  expect(one.engine.mines.live()).toBe(1)
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  expect(one.pig.position).toEqual({ ...AT, y: -64 })
  expect(one.engine.mines.live()).toBe(1)
})

test('R2 WHEN it comes down on a grenade lying on the ground THEN the canopy is lost: a grenade never sleeps', { tag: '@nodata' }, () => {
  const one = rig()
  downTo(one, 400)
  // exe: 0x4322BF — on the awake list from its birth.
  expect(one.engine.grenades.drop(SKILL.GRENADE, { ...AT, y: -10 }, 0, 0, 0)).not.toBeNull()
  expect(ending(one)).toEqual({ landed: false, thrown: true })
  // Let go of over the ground, at the grenade's top at the lowest: its sphere
  // is 64 (exe: weapons/fire/collider-by-kind.md).
  const thrown = one.heard.find((event) => event.kind === 'landed' && event.pig === one.pig.id)
  if (thrown === undefined || thrown.kind !== 'landed') throw new Error('no loss heard')
  expect(thrown.at.y).toBeLessThan(-64)
})

test('R2 WHEN a missile in flight is under it THEN the canopy is lost', { tag: '@nodata' }, () => {
  for (const which of ['guided', 'homing'] as const) {
    const one = rig()
    downTo(one, 1000)
    // Right under its feet, so the next step brings it down into the box of 64
    // (exe: 0x43225C) before the missile's own flight.
    const under = { ...AT, y: one.pig.position.y + 34 }
    Object.assign(one.hand, under)
    const up =
      which === 'guided'
        ? one.engine.guided.launch(one.other, 0)
        : one.engine.homing.launch(one.other, under, 0, 4096, { x: 9000, y: 0, z: 0 })
    expect(up, which).toBe(true)
    one.engine.update(STEP_SECONDS)
    // exe: 0x47788A..0x477893, a loss of its own, before any blast.
    expect(one.heard.findIndex((event) => event.kind === 'dropCut'), which).toBeGreaterThan(-1)
    expect(one.heard.some((event) => event.kind === 'landed' && event.pig === one.pig.id), which).toBe(true)
  }
})

/** What the pig has gone through since the canopy went: `flung` is the throw of
 * the loss first, then the projectile's own. */
const since = ({ heard, pig }: Rig): BattleEvent[] => {
  const from = heard.findIndex((event) => event.kind === 'dropCut' && event.pig === pig.id)
  expect(from).toBeGreaterThan(-1)
  return heard.slice(from)
}
const kinds = (events: BattleEvent[]): string[] => events.map((event) => event.kind)
const cuts = ({ heard }: Rig): number => heard.filter((event) => event.kind === 'dropCut').length

/** The pig 1000 up, and the middle of its box. */
const aloft = (): { one: Rig; middle: Point } => {
  const one = rig()
  downTo(one, 1000)
  return { one, middle: { ...one.pig.position, y: one.pig.position.y - 160 } }
}

test("R2 WHEN a gun's round hits it THEN the canopy goes to the touch, before the hit, and it falls on as a thrown pig", { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md, kinds 12..19, 23, 36 and 54 — the
  // PISTOL, the RIFLE, the MACHINE GUN, the SHOTGUN's pellet, a FLAME, the MEDIC
  // DART and the TRANQUILLISER DART: the canopy's arm asks for no kind.
  for (const skill of [PISTOL, SKILL.RIFLE, 9, 12, FLAME, SKILL.MEDIC_DART, 18]) {
    const { one, middle } = aloft()
    const health = one.pig.health
    // Level along +z.
    expect(one.engine.shots.release(skill, { ...middle, z: middle.z - 300 }, 0, 0, one.other.id)).toBe(true)
    stepUntil(one, () => cut(one))
    const after = since(one)
    const order = kinds(after)
    // exe: 0x47788C, 0x477893 (0x471A10, 0x470C70), then the switch 0x477898 and
    // `HitByProjectile` 0x478052: the loss whole, then the round's own arm.
    expect(order.slice(0, 4), `skill ${skill}`).toEqual(['dropCut', 'landed', 'clip', 'flung'])
    expect(order, `skill ${skill}`).toContain('hit')
    expect(kinds(one.heard), `skill ${skill}`).not.toContain('dropLanded')
    // exe: 0x4787F8 — the medic dart takes nothing.
    if (skill === SKILL.MEDIC_DART) expect(one.pig.health).toBe(health)
    else expect(one.pig.health, `skill ${skill}`).toBeLessThan(health)
    // exe: 0x471A10 and 0x470C70 write no velocity; 0x478AA1 ADDS the round's
    // knock along its line to the fall the pig has.
    const [loss, knock, ...more] = after.flatMap((event) => (event.kind === 'flung' ? [event] : []))
    expect(more).toEqual([])
    expect(loss).toMatchObject({ vx: 0, vz: 0 })
    expect(loss.vy).toBeGreaterThan(0)
    // (A flame's ball takes the canopy a step ahead of its hit, which waits for the
    // place its frame's sweep leaves it at, lib/game/roundSweep.ts.)
    if (skill === FLAME) expect(knock.vy).toBeGreaterThan(loss.vy)
    else expect(knock.vy).toBeCloseTo(loss.vy, 6)
    // exe: 0x478A99, 0x478A9D — 6 a frame for the shotgun's pellet, 48 for the rest.
    expect(knock.vz).toBeCloseTo(fromExeSpeed(skill === 12 ? 6 : 48), 6)
    // exe: 0x478AA6..0x478AAE — FLYING already, so clip 38 stays (0x470CF5) and
    // the knockdown's 39 is not put on.
    for (let step = 0; step < 12; step++) one.engine.update(STEP_SECONDS)
    expect(one.engine.anim.wornBy(one.pig).index, `skill ${skill}`).toBe(ANIM.EJECTED)
    expect(cuts(one)).toBe(1)
  }
})

test('R2 a second round finds no canopy, and one that kills takes it all the same', { tag: '@nodata' }, () => {
  const { one, middle } = aloft()
  one.pig.health = 1
  const from = { ...middle, z: middle.z - 100 }
  for (let round = 0; round < 2; round++) expect(one.engine.shots.release(PISTOL, from, 0, 0, one.other.id)).toBe(true)
  stepUntil(one, () => one.pig.health <= 0)
  // exe: 0x47788A comes before 0x478052, and asks nothing of the pig's points.
  expect(kinds(one.heard).indexOf('dropCut')).toBeLessThan(kinds(one.heard).indexOf('hurt'))
  for (let step = 0; step < 30; step++) one.engine.update(STEP_SECONDS)
  expect(cuts(one)).toBe(1)
})

test('R2 WHEN a rocket or a missile goes off on it THEN the canopy goes to the touch, before the blast', { tag: '@nodata' }, () => {
  /** Off beside it, flying level along +z into its side. */
  const launches: [string, (one: Rig, from: Point) => unknown][] = [
    // exe: kind 46's box of 64 (0x43225C), flown with the guns' rounds.
    ['15 ROCKET', ({ engine, other }, from) => engine.shots.release(ROCKET, from, 0, 0, other.id)],
    ['29 BAZOOKA', ({ engine }, from) => engine.grenades.drop(SKILL.BAZOOKA, from, 0, 0, 4095)],
    ['16 GUIDED', ({ engine, other, hand }, from) => {
      Object.assign(hand, from)
      other.heading = 0
      return engine.guided.launch(other, 0)
    }],
    ['34 HOMING', ({ engine, other, hand }, from) => {
      Object.assign(hand, from)
      other.heading = 0
      return engine.homing.launch(other, from, 0, 4096, { ...from, z: from.z + 3000 })
    }]
  ]
  for (const [what, launch] of launches) {
    const { one, middle } = aloft()
    expect(launch(one, { ...middle, z: middle.z - 700 }), what).toBeTruthy()
    stepUntil(one, () => cut(one))
    // exe: 0x47788A..0x477893 in the pump; the destructor's blast after it
    // (0x4A8985..0x4A899F).
    expect(kinds(since(one)).slice(0, 4), what).toEqual(['dropCut', 'landed', 'clip', 'flung'])
    stepUntil(one, () => one.heard.some((event) => event.kind === 'blasted'))
    expect(kinds(one.heard).indexOf('dropCut'), what).toBeLessThan(kinds(one.heard).indexOf('blasted'))
    expect(kinds(one.heard), what).not.toContain('dropLanded')
    expect(cuts(one), what).toBe(1)
  }
})

test('R2 WHEN a fire-rain droplet touches it THEN the canopy is lost, it burns, and it is not tossed: it is in the air', { tag: '@nodata' }, () => {
  const { one, middle } = aloft()
  const health = one.pig.health
  expect(one.engine.grenades.drop(DROPLET, { ...middle, z: middle.z - 400 }, 0, 0, 4095)).not.toBeNull()
  stepUntil(one, () => cut(one))
  // exe: 0x477DD6 — the row's 25 points; 0x477E1A..0x477E23 — state 5, which
  // 0x470C70 has just written (0x470C88), leaves the arm ahead of the toss.
  expect(one.pig.health).toBe(health - 25)
  expect(kinds(since(one))).toContain('scorched')
  expect(since(one).filter((event) => event.kind === 'flung')).toHaveLength(1)
})

test("R2 WHEN a round hits a let-go jetpack's pilot THEN its canopy is lost the same", { tag: '@nodata' }, () => {
  const one = rig()
  stepUntil(one, () => !one.engine.dropIn.running())
  expect(one.engine.jetpack.begin(one.pig, 512)).toBe(true)
  // At the top of the climb the pack is far enough off to leave it alone.
  stepUntil(one, () => one.pig.position.y < -1500)
  expect(one.engine.jetpack.bail()).toBe(true)
  one.heard.length = 0
  for (let step = 0; step < 30; step++) one.engine.update(STEP_SECONDS)
  expect(cuts(one)).toBe(0)
  const { x, y, z } = one.pig.position
  expect(one.engine.shots.release(PISTOL, { x, y: y - 160, z: z - 200 }, 0, 0, one.other.id)).toBe(true)
  stepUntil(one, () => cut(one))
  expect(one.heard).toContainEqual({ kind: 'pilotFallen', pig: one.pig.id })
  expect(one.engine.jetpack.state().pilot).toBeNull()
  // exe: 0x470C70 — FLYING, on the battle's own flight, and no way to steer it.
  one.engine.update(STEP_SECONDS)
  expect(one.engine.battle.aloft(one.pig)).toBe(true)
  expect(one.engine.jetpack.steerable()).toBe(false)
})

test('R3 WHEN it comes down on a decoy THEN it stands on it, and the hidden pig stays hidden and whole', { tag: '@nodata' }, () => {
  const one = rig({ other: AT })
  const health = one.other.health
  expect(one.engine.hides.concealNow(one.other)).toBe(true)
  // No prop near: the crate (exe: weapons/espionage.md, 0x47D450).
  expect(one.engine.hides.decoys()).toMatchObject([{ model: 'CRATE4' }])
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: 0x47D31B..0x47D3A6 — its floor on the pig's, 192 tall.
  expect(one.pig.position).toEqual({ ...AT, y: -192 })
  expect(one.other.hidden).toBe(true)
  expect(one.engine.hides.decoys()).toHaveLength(1)
  expect(one.other.health).toBe(health)
})

test('R1 R2 a buried mine a pig has set off: a landing once it is seated, awake the frame before', { tag: '@nodata' }, () => {
  /** The middle of a tile, where its mine is born (exe: 0x437AA8). */
  const middle = { x: 768, z: 768 }
  /** Set off with the pig's feet at most `up` over it. */
  const setOff = (up: number): Rig => {
    const one = rig({ at: middle, type: TILE_MINE })
    downTo(one, up)
    expect(one.engine.mines.tread(middle.x, middle.z, TrippedBy.Pig)).toBe(true)
    return one
  }
  // exe: weapons/tripped-mine.md, 0x437F82..0x438048 — its first step meets the
  // ground, which stills it and seats it there.
  const seated = setOff(300)
  expect(ending(seated)).toEqual({ landed: true, thrown: false })
  expect(seated.pig.position).toEqual({ ...middle, y: -64 })
  // exe: 0x4322BF — until that step it is on the awake list.
  expect(ending(setOff(75))).toEqual({ landed: false, thrown: true })
})

test('R1 R2 a mine the water has put out is no body: the canopy comes down through it as it sinks', { tag: '@nodata' }, () => {
  const middle = { x: 768, z: 768 }
  // Beside the mine and clear of its box while that is awake, its feet a little
  // over the water…
  const one = rig({ at: { x: middle.x + 128, z: middle.z }, type: TILE_MINE | TILE_WATER | 4 })
  downTo(one, 30)
  expect(one.engine.mines.tread(middle.x, middle.z, TrippedBy.Pig)).toBe(true)
  const sinking = (): boolean => one.engine.mines.at().some(({ sink }) => sink !== null)
  stepUntil(one, sinking)
  expect(cut(one)).toBe(false)
  // …then over it, its feet in the water and under the top of the mine, which
  // has sunk to the surface.
  one.pig.position = { ...one.pig.position, ...middle }
  const [mine] = one.engine.mines.at()
  expect(one.pig.position.y).toBeGreaterThan(mine.y - 64)
  // exe: 0x437CCE, 0x437D57..0x437D60 — out of the physics while it sinks.
  one.engine.update(STEP_SECONDS)
  expect(sinking()).toBe(true)
  expect(cut(one)).toBe(false)
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', wet: true }))
})
